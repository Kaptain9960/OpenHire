import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import {
  emailAlertService,
  getTransportModeLabel,
  isEmailTransportConfigured,
  verifyFirebaseBearerToken,
  verifyUnsubscribeSignature,
} from './server/emailAlertService.ts';
import {
  ALL_GLOBAL_SECTORS,
  extractCountry,
  globalJobAggregator,
  type GlobalJob,
  type GlobalSector,
} from './server/jobAggregator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DIST_DIR = path.resolve(__dirname, 'dist');
const isProd =
  process.env.NODE_ENV === 'production' ||
  (process.env.npm_lifecycle_event === 'start' && fs.existsSync(path.join(DIST_DIR, 'index.html')));

const VALID_SECTORS = new Set<string>(ALL_GLOBAL_SECTORS);
const directNotifyWindow = new Map<string, number[]>();

function allowDirectNotify(uid: string): boolean {
  const now = Date.now();
  const oneHourAgo = now - 60 * 60 * 1000;
  const recent = (directNotifyWindow.get(uid) || []).filter((ts) => ts > oneHourAgo);
  if (recent.length >= 5) {
    directNotifyWindow.set(uid, recent);
    return false;
  }
  recent.push(now);
  directNotifyWindow.set(uid, recent);
  return true;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '256kb' }));

  // Automatically notify subscribed users whenever the background aggregator finds new jobs
  globalJobAggregator.subscribe((_meta, newJobs) => {
    if (newJobs.length > 0) {
      void emailAlertService.notifyForNewJobs(newJobs);
    }
  });

  // Start automatic background global job retrieval immediately
  globalJobAggregator.start();

  // Health & Job Feed Routes
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'openhire' });
  });

  app.get('/api/jobs/meta', (_req, res) => {
    res.json(globalJobAggregator.getMeta());
  });

  app.get('/api/jobs', (req, res) => {
    const country = typeof req.query.country === 'string' ? req.query.country : undefined;
    const sector = typeof req.query.sector === 'string' ? req.query.sector : undefined;
    const workMode = typeof req.query.workMode === 'string' ? req.query.workMode : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 100;
    const offset = typeof req.query.offset === 'string' ? Number(req.query.offset) : 0;

    const result = globalJobAggregator.queryJobs({
      country,
      sector,
      workMode,
      q,
      limit: Number.isFinite(limit) ? limit : 100,
      offset: Number.isFinite(offset) ? offset : 0,
    });

    const payload = JSON.stringify({
      ...result,
      meta: globalJobAggregator.getMeta(),
    });
    const acceptEncoding = req.headers['accept-encoding'] || '';
    if (typeof acceptEncoding === 'string' && acceptEncoding.includes('gzip')) {
      zlib.gzip(payload, (err, compressed) => {
        if (err) {
          res.type('application/json').send(payload);
          return;
        }
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.type('application/json').send(compressed);
      });
      return;
    }
    res.type('application/json').send(payload);
  });

  app.post('/api/jobs/sync', async (_req, res) => {
    const result = await globalJobAggregator.syncNow();
    res.json({
      ...result,
      meta: globalJobAggregator.getMeta(),
    });
  });

  // Real-time Server-Sent Events stream pushing new global job updates automatically
  app.get('/api/jobs/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const initialMeta = globalJobAggregator.getMeta();
    res.write(`event: meta\ndata: ${JSON.stringify(initialMeta)}\n\n`);

    const unsubscribe = globalJobAggregator.subscribe((meta, newJobs) => {
      res.write(
        `event: jobs-update\ndata: ${JSON.stringify({
          meta,
          addedCount: newJobs.length,
          newJobs: newJobs.slice(0, 25),
        })}\n\n`
      );
    });

    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
      res.end();
    });
  });

  // Authenticated Email Alert Routes (verified via Firebase ID Token)
  app.post('/api/alerts/register', async (req, res) => {
    const decoded = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!decoded || !decoded.email || !decoded.email_verified) {
      res.status(401).json({ error: 'Verified Firebase sign-in required.' });
      return;
    }
    const displayName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim().length >= 2
        ? req.body.displayName.trim().slice(0, 80)
        : decoded.name || decoded.email.split('@')[0];

    const existingSub = emailAlertService.getSubscriber(decoded.uid);
    const record = emailAlertService.upsertSubscriber({
      uid: decoded.uid,
      email: decoded.email,
      displayName,
    });

    if (!existingSub && record.enabled) {
      const latestJobs = globalJobAggregator.getAllJobs().slice(0, 4);
      if (latestJobs.length > 0) {
        void emailAlertService.sendAlertToSubscriber(record, latestJobs, { isTest: false });
      }
    }

    res.json({
      subscription: {
        enabled: record.enabled,
        sectors: record.sectors,
        countries: record.countries,
        email: record.email,
        updatedAt: record.updatedAt,
      },
      transportConfigured: isEmailTransportConfigured(),
      transportLabel: getTransportModeLabel(),
    });
  });

  app.get('/api/alerts/me', async (req, res) => {
    const decoded = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!decoded || !decoded.email || !decoded.email_verified) {
      res.status(401).json({ error: 'Verified Firebase sign-in required.' });
      return;
    }

    const record =
      emailAlertService.getSubscriber(decoded.uid) ||
      emailAlertService.upsertSubscriber({
        uid: decoded.uid,
        email: decoded.email,
        displayName: decoded.name || decoded.email.split('@')[0],
      });

    res.json({
      subscription: {
        enabled: record.enabled,
        sectors: record.sectors,
        countries: record.countries,
        email: record.email,
        updatedAt: record.updatedAt,
      },
      dispatches: emailAlertService.getDispatchesForUser(decoded.uid),
      transportConfigured: isEmailTransportConfigured(),
      transportLabel: getTransportModeLabel(),
    });
  });

  app.put('/api/alerts/me', async (req, res) => {
    const decoded = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!decoded || !decoded.email || !decoded.email_verified) {
      res.status(401).json({ error: 'Verified Firebase sign-in required.' });
      return;
    }

    const enabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : true;
    const rawSectors = Array.isArray(req.body?.sectors) ? (req.body.sectors as unknown[]) : [];
    const sectors = rawSectors
      .filter((s): s is string => typeof s === 'string' && VALID_SECTORS.has(s))
      .slice(0, 12);
    const rawCountries = Array.isArray(req.body?.countries) ? (req.body.countries as unknown[]) : [];
    const countries = rawCountries
      .filter((c): c is string => typeof c === 'string' && c.trim().length > 0 && c.trim().length <= 60)
      .map((c) => c.trim())
      .slice(0, 12);

    const record = emailAlertService.upsertSubscriber({
      uid: decoded.uid,
      email: decoded.email,
      displayName: decoded.name || decoded.email.split('@')[0],
      enabled,
      sectors,
      countries,
    });

    res.json({
      subscription: {
        enabled: record.enabled,
        sectors: record.sectors,
        countries: record.countries,
        email: record.email,
        updatedAt: record.updatedAt,
      },
      transportConfigured: isEmailTransportConfigured(),
      transportLabel: getTransportModeLabel(),
    });
  });

  app.post('/api/alerts/test', async (req, res) => {
    const decoded = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!decoded || !decoded.email || !decoded.email_verified) {
      res.status(401).json({ error: 'Verified Firebase sign-in required.' });
      return;
    }

    const sub =
      emailAlertService.getSubscriber(decoded.uid) ||
      emailAlertService.upsertSubscriber({
        uid: decoded.uid,
        email: decoded.email,
        displayName: decoded.name || decoded.email.split('@')[0],
      });

    const allJobs = globalJobAggregator.getAllJobs();
    const matching = allJobs.filter((j) => {
      const secOk = sub.sectors.length === 0 || sub.sectors.includes(j.sector);
      const countryOk = sub.countries.length === 0 || sub.countries.includes(j.country);
      return secOk && countryOk;
    });
    const sample = (matching.length > 0 ? matching : allJobs).slice(0, 4);

    if (sample.length === 0) {
      res.status(400).json({ error: 'No vacancies available yet to include in test alert.' });
      return;
    }

    const dispatch = await emailAlertService.sendAlertToSubscriber(sub, sample, { isTest: true });
    res.json({
      dispatch,
      transportConfigured: isEmailTransportConfigured(),
      transportLabel: getTransportModeLabel(),
    });
  });

  app.post('/api/alerts/notify-direct-job', async (req, res) => {
    const decoded = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!decoded || !decoded.email || !decoded.email_verified) {
      res.status(401).json({ error: 'Verified Firebase sign-in required.' });
      return;
    }

    if (!allowDirectNotify(decoded.uid)) {
      res.status(429).json({ error: 'Rate limit exceeded for direct job notifications.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const id = typeof body.id === 'string' ? body.id.trim().slice(0, 128) : '';
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const companyName = typeof body.companyName === 'string' ? body.companyName.trim().slice(0, 100) : '';
    const rawSector = typeof body.sector === 'string' ? body.sector.trim() : '';
    const sector: GlobalSector = VALID_SECTORS.has(rawSector)
      ? (rawSector as GlobalSector)
      : 'Tech & Engineering';
    const rawLocation = typeof body.location === 'string' ? body.location.trim().slice(0, 100) : '';
    const rawCountry = typeof body.country === 'string' ? body.country.trim().slice(0, 60) : '';
    const country = extractCountry(rawLocation || rawCountry, 'Global / Worldwide');
    const location = rawLocation || country;
    const summary = typeof body.summary === 'string' ? body.summary.trim().slice(0, 400) : '';
    const salaryLabel = typeof body.salaryLabel === 'string' ? body.salaryLabel.trim().slice(0, 80) : 'Competitive';

    if (!id || !title || !companyName) {
      res.status(400).json({ error: 'Invalid job notification payload.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const baseUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
    const jobItem: GlobalJob = {
      id: `direct_${id}`,
      title,
      companyName,
      sector,
      country,
      location,
      workMode: 'hybrid',
      employmentType: 'full-time',
      salaryLabel,
      summary: summary || `${title} at ${companyName}`,
      description: summary || `${title} at ${companyName}`,
      tags: [sector, country],
      sourceName: 'OpenHire Direct',
      applyUrl: baseUrl,
      publishedAt: nowIso,
      fetchedAt: nowIso,
      isNew: true,
    };

    const result = await emailAlertService.notifyForNewJobs([jobItem]);
    res.json({ ok: true, notifiedUsers: result.notifiedUsers });
  });

  app.get('/api/alerts/unsubscribe', (req, res) => {
    const uid = typeof req.query.uid === 'string' ? req.query.uid : '';
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';

    if (!verifyUnsubscribeSignature(uid, sig)) {
      res.status(403).send('Invalid or expired unsubscribe link.');
      return;
    }

    emailAlertService.disableSubscriber(uid);
    res
      .status(200)
      .send(
        '<!doctype html><html><body style="font-family:sans-serif;max-width:480px;margin:48px auto;padding:24px;color:#0f172a;"><h2>Unsubscribed from OpenHire Alerts</h2><p>You will no longer receive job vacancy emails from OpenHire. You can re-enable alerts anytime in your OpenHire account menu.</p></body></html>'
      );
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(DIST_DIR, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`OpenHire server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
