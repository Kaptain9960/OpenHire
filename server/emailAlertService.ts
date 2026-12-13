import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import nodemailer from 'nodemailer';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import type { GlobalJob } from './jobAggregator.ts';

export interface SubscriberRecord {
  uid: string;
  email: string;
  displayName: string;
  enabled: boolean;
  sectors: string[];
  countries: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AlertDispatchLog {
  id: string;
  uid: string;
  jobCount: number;
  subject: string;
  status: 'sent' | 'queued_unconfigured' | 'failed';
  detail: string;
  createdAt: string;
}

interface PersistedAlertState {
  subscribers: Record<string, SubscriberRecord>;
  dispatches: AlertDispatchLog[];
  sentPairs: Record<string, string>; // `${uid}:${jobId}` -> isoTimestamp
}

const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'openhire-data')
  : path.resolve(process.cwd(), '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'alert_subscribers.json');

const SIGNING_SECRET =
  process.env.ALERT_SIGNING_SECRET && process.env.ALERT_SIGNING_SECRET.length >= 16
    ? process.env.ALERT_SIGNING_SECRET
    : crypto.randomBytes(32).toString('hex');

function getFirebaseProjectId(): string {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(path.dirname(new URL(import.meta.url).pathname), '../firebase-applet-config.json'),
  ];
  for (const configPath of candidates) {
    try {
      if (!fs.existsSync(configPath)) continue;
      const raw = fs.readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw) as { projectId?: string };
      if (parsed.projectId) return parsed.projectId;
    } catch {
      // try next candidate
    }
  }
  return process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0355086441';
}

function getAdminAuth() {
  const projectId = getFirebaseProjectId();
  const app = getApps().length
    ? getApp()
    : initializeApp(projectId ? { projectId } : undefined);
  return getAuth(app);
}

export async function verifyFirebaseBearerToken(authHeader?: string): Promise<DecodedIdToken | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  try {
    return await getAdminAuth().verifyIdToken(token);
  } catch {
    return null;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttpUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // fallback below
  }
  return getAppBaseUrl();
}

function getAppBaseUrl(): string {
  if (process.env.APP_URL?.trim()) {
    return process.env.APP_URL.trim().replace(/\/+$/, '');
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`;
  }
  if (process.env.VERCEL_URL?.trim()) {
    return `https://${process.env.VERCEL_URL.trim()}`;
  }
  return 'http://localhost:3000';
}

export function isEmailTransportConfigured(): boolean {
  const hasResend = Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim());
  const hasSmtp = Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS
  );
  return hasResend || hasSmtp;
}

export function getTransportModeLabel(): string {
  if (process.env.RESEND_API_KEY?.trim()) return 'Resend API';
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    return `SMTP (${process.env.SMTP_HOST})`;
  }
  return 'Not configured';
}

function createUnsubscribeSignature(uid: string): string {
  return crypto.createHmac('sha256', SIGNING_SECRET).update(uid).digest('hex');
}

export function verifyUnsubscribeSignature(uid: string, sig: string): boolean {
  if (!uid || !sig) return false;
  const expected = createUnsubscribeSignature(uid);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(sig, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

class EmailAlertService {
  private state: PersistedAlertState = {
    subscribers: {},
    dispatches: [],
    sentPairs: {},
  };

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      if (fs.existsSync(STORE_PATH)) {
        const raw = fs.readFileSync(STORE_PATH, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedAlertState>;
        this.state = {
          subscribers: parsed.subscribers || {},
          dispatches: Array.isArray(parsed.dispatches) ? parsed.dispatches : [],
          sentPairs: parsed.sentPairs || {},
        };
      }
    } catch {
      this.state = { subscribers: {}, dispatches: [], sentPairs: {} };
    }
  }

  private saveToDisk(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
      // Prune dispatch log and sentPairs to bounded sizes
      if (this.state.dispatches.length > 250) {
        this.state.dispatches = this.state.dispatches.slice(0, 250);
      }
      const pairKeys = Object.keys(this.state.sentPairs);
      if (pairKeys.length > 5000) {
        const keep = pairKeys.slice(-3000);
        const pruned: Record<string, string> = {};
        for (const k of keep) pruned[k] = this.state.sentPairs[k];
        this.state.sentPairs = pruned;
      }
      fs.writeFileSync(STORE_PATH, JSON.stringify(this.state, null, 2), { mode: 0o600 });
    } catch (err) {
      console.warn('[OpenHire Alerts] Failed to persist subscriber store:', err);
    }
  }

  upsertSubscriber(params: {
    uid: string;
    email: string;
    displayName: string;
    enabled?: boolean;
    sectors?: string[];
    countries?: string[];
  }): SubscriberRecord {
    const nowIso = new Date().toISOString();
    const existing = this.state.subscribers[params.uid];
    const cleanSectors = Array.isArray(params.sectors)
      ? params.sectors.filter((s) => typeof s === 'string' && s.trim().length > 0).slice(0, 12)
      : existing?.sectors || [];
    const cleanCountries = Array.isArray(params.countries)
      ? params.countries.filter((c) => typeof c === 'string' && c.trim().length > 0).slice(0, 12)
      : existing?.countries || [];

    const record: SubscriberRecord = {
      uid: params.uid,
      email: params.email,
      displayName: params.displayName || existing?.displayName || 'OpenHire Member',
      enabled: params.enabled !== undefined ? params.enabled : existing ? existing.enabled : true,
      sectors: cleanSectors,
      countries: cleanCountries,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    this.state.subscribers[params.uid] = record;
    this.saveToDisk();
    return record;
  }

  disableSubscriber(uid: string): boolean {
    const existing = this.state.subscribers[uid];
    if (!existing) return false;
    existing.enabled = false;
    existing.updatedAt = new Date().toISOString();
    this.saveToDisk();
    return true;
  }

  getSubscriber(uid: string): SubscriberRecord | null {
    return this.state.subscribers[uid] || null;
  }

  getDispatchesForUser(uid: string): AlertDispatchLog[] {
    return this.state.dispatches.filter((d) => d.uid === uid).slice(0, 15);
  }

  private matchesPreferences(sub: SubscriberRecord, job: GlobalJob): boolean {
    if (!sub.enabled) return false;
    if (sub.sectors.length > 0 && !sub.sectors.includes(job.sector)) {
      return false;
    }
    if (sub.countries.length > 0 && !sub.countries.includes(job.country)) {
      return false;
    }
    return true;
  }

  private buildEmailContent(sub: SubscriberRecord, jobs: GlobalJob[], isTest: boolean) {
    const baseUrl = getAppBaseUrl();
    const unsubSig = createUnsubscribeSignature(sub.uid);
    const unsubUrl = `${baseUrl}/api/alerts/unsubscribe?uid=${encodeURIComponent(sub.uid)}&sig=${encodeURIComponent(unsubSig)}`;
    const topJobs = jobs.slice(0, 8);

    const subject = isTest
      ? `OpenHire Alert Preview: ${topJobs.length} Live ${topJobs.length === 1 ? 'Vacancy' : 'Vacancies'}`
      : topJobs.length === 1
      ? `New Role on OpenHire: ${topJobs[0].title} (${topJobs[0].country})`
      : `${topJobs.length} New Job Vacancies on OpenHire`;

    const textRows = topJobs
      .map(
        (j) =>
          `- ${j.title} at ${j.companyName}\n  Sector: ${j.sector} | Country: ${j.country} (${j.workMode})\n  Compensation: ${j.salaryLabel}\n  Apply: ${safeHttpUrl(j.applyUrl)}`
      )
      .join('\n\n');

    const text = `Hello ${sub.displayName},\n\n${
      isTest
        ? 'Here is a preview of live vacancies matching your OpenHire alert preferences:'
        : 'New job opportunities matching your OpenHire profile were just posted:'
    }\n\n${textRows}\n\nBrowse all open roles: ${baseUrl}\nUnsubscribe from alerts: ${unsubUrl}\n`;

    const htmlCards = topJobs
      .map((j) => {
        const applyLink = escapeHtml(safeHttpUrl(j.applyUrl));
        return `
          <tr>
            <td style="padding:16px 0;border-bottom:1px solid #e2e8f0;">
              <div style="font-size:16px;font-weight:600;color:#0f172a;margin-bottom:4px;">${escapeHtml(j.title)}</div>
              <div style="font-size:13px;color:#334155;margin-bottom:6px;">${escapeHtml(j.companyName)} · ${escapeHtml(j.country)} · ${escapeHtml(j.sector)}</div>
              <div style="font-size:12px;color:#64748b;margin-bottom:10px;">${escapeHtml(j.summary)}</div>
              <div style="font-size:12px;color:#0f172a;margin-bottom:10px;"><strong>Compensation:</strong> ${escapeHtml(j.salaryLabel)}</div>
              <a href="${applyLink}" style="display:inline-block;padding:8px 14px;background:#1d4ed8;color:#ffffff;text-decoration:none;border-radius:6px;font-size:12px;font-weight:600;">View &amp; Apply</a>
            </td>
          </tr>
        `;
      })
      .join('');

    const html = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#0f172a;background:#ffffff;">
        <div style="font-size:20px;font-weight:700;letter-spacing:-0.02em;margin-bottom:8px;">OpenHire</div>
        <p style="font-size:14px;color:#475569;margin-top:0;">
          Hi ${escapeHtml(sub.displayName)}, ${
            isTest
              ? 'here is your test job alert featuring live vacancies currently indexed on OpenHire.'
              : 'new job opportunities matching your alert preferences were just retrieved.'
          }
        </p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
          ${htmlCards}
        </table>
        <p style="margin-top:24px;font-size:12px;color:#64748b;">
          <a href="${escapeHtml(baseUrl)}" style="color:#1d4ed8;">Open OpenHire Directory</a> ·
          <a href="${escapeHtml(unsubUrl)}" style="color:#64748b;">Unsubscribe</a>
        </p>
      </div>
    `;

    return { subject, text, html };
  }

  private async deliverEmail(to: string, subject: string, text: string, html: string): Promise<void> {
    const resendKey = process.env.RESEND_API_KEY?.trim();

    if (resendKey) {
      const resendFrom = process.env.SMTP_FROM?.trim() || 'OpenHire <onboarding@resend.dev>';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: resendFrom,
          to: [to],
          subject,
          text,
          html,
        }),
      });
      if (!res.ok) {
        const bodyText = await res.text();
        throw new Error(`Resend HTTP ${res.status}: ${bodyText.slice(0, 180)}`);
      }
      return;
    }

    const fromAddr = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim() || 'OpenHire <no-reply@openhire.app>';

    const host = process.env.SMTP_HOST?.trim();
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASS?.trim();
    const port = Number(process.env.SMTP_PORT || 587);

    if (!host || !user || !pass) {
      throw new Error('EMAIL_TRANSPORT_UNCONFIGURED');
    }

    const transporter = nodemailer.createTransport({
      host,
      port: Number.isFinite(port) ? port : 587,
      secure: port === 465,
      auth: { user, pass },
    });

    await transporter.sendMail({
      from: fromAddr,
      to,
      subject,
      text,
      html,
    });
  }

  async sendAlertToSubscriber(
    sub: SubscriberRecord,
    jobs: GlobalJob[],
    options?: { isTest?: boolean }
  ): Promise<AlertDispatchLog> {
    const isTest = Boolean(options?.isTest);
    const { subject, text, html } = this.buildEmailContent(sub, jobs, isTest);
    const nowIso = new Date().toISOString();

    let status: AlertDispatchLog['status'] = 'sent';
    let detail = `Delivered to ${sub.email}`;

    if (!isEmailTransportConfigured()) {
      status = 'queued_unconfigured';
      detail = 'Alert prepared; set SMTP_HOST/SMTP_USER/SMTP_PASS or RESEND_API_KEY in Secrets to send live emails.';
    } else {
      try {
        await this.deliverEmail(sub.email, subject, text, html);
      } catch (err) {
        status = 'failed';
        detail = err instanceof Error ? err.message : 'Email delivery error';
      }
    }

    const entry: AlertDispatchLog = {
      id: `alert_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      uid: sub.uid,
      jobCount: Math.min(8, jobs.length),
      subject,
      status,
      detail,
      createdAt: nowIso,
    };

    this.state.dispatches.unshift(entry);
    if (!isTest) {
      for (const j of jobs.slice(0, 8)) {
        this.state.sentPairs[`${sub.uid}:${j.id}`] = nowIso;
      }
    }
    this.saveToDisk();
    return entry;
  }

  async notifyForNewJobs(newJobs: GlobalJob[]): Promise<{ notifiedUsers: number }> {
    if (newJobs.length === 0) return { notifiedUsers: 0 };
    const subscribers = Object.values(this.state.subscribers).filter((s) => s.enabled);
    if (subscribers.length === 0) return { notifiedUsers: 0 };

    let notifiedUsers = 0;
    for (const sub of subscribers) {
      const matching = newJobs.filter(
        (job) =>
          this.matchesPreferences(sub, job) &&
          !this.state.sentPairs[`${sub.uid}:${job.id}`]
      );
      if (matching.length === 0) continue;
      await this.sendAlertToSubscriber(sub, matching, { isTest: false });
      notifiedUsers += 1;
    }

    return { notifiedUsers };
  }
}

export const emailAlertService = new EmailAlertService();
