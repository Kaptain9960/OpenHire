import { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { GlobalSector } from '../types';

export interface AlertSubscription {
  enabled: boolean;
  sectors: string[];
  countries: string[];
  email: string;
  updatedAt: string;
}

export interface AlertDispatchItem {
  id: string;
  uid: string;
  jobCount: number;
  subject: string;
  status: 'sent' | 'queued_unconfigured' | 'failed';
  detail: string;
  createdAt: string;
}

export interface AlertStatusResponse {
  subscription: AlertSubscription;
  dispatches: AlertDispatchItem[];
  transportConfigured: boolean;
  transportLabel: string;
}

async function authFetch(user: User, url: string, options?: RequestInit): Promise<Response> {
  const token = await user.getIdToken();
  return fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options?.headers || {}),
    },
  });
}

async function syncAlertPreferencesToFirestore(
  uid: string,
  enabled: boolean,
  sectors: string[],
  countries: string[]
): Promise<void> {
  const path = `alertPreferences/${uid}`;
  const cleanSectors = sectors.slice(0, 12).map((s) => s.slice(0, 60));
  const cleanCountries = countries.slice(0, 12).map((c) => c.slice(0, 60));

  try {
    const ref = doc(db, 'alertPreferences', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        enabled,
        sectors: cleanSectors,
        countries: cleanCountries,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        enabled,
        sectors: cleanSectors,
        countries: cleanCountries,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function registerUserForAlerts(user: User, displayName?: string): Promise<void> {
  if (!user.email || !user.emailVerified) return;

  try {
    const ref = doc(db, 'alertPreferences', user.uid);
    const snap = await getDoc(ref);
    let enabled = true;
    let sectors: string[] = [];
    let countries: string[] = [];

    if (snap.exists()) {
      const data = snap.data() as { enabled?: boolean; sectors?: string[]; countries?: string[] };
      enabled = typeof data.enabled === 'boolean' ? data.enabled : true;
      sectors = Array.isArray(data.sectors) ? data.sectors : [];
      countries = Array.isArray(data.countries) ? data.countries : [];
    } else {
      await syncAlertPreferencesToFirestore(user.uid, true, [], []);
    }

    await authFetch(user, '/api/alerts/register', {
      method: 'POST',
      body: JSON.stringify({ displayName: displayName || user.displayName || '' }),
    });

    if (snap.exists()) {
      await authFetch(user, '/api/alerts/me', {
        method: 'PUT',
        body: JSON.stringify({ enabled, sectors, countries }),
      });
    }
  } catch (err) {
    console.warn('Alert registration deferred:', err);
  }
}

export async function fetchMyAlertStatus(user: User): Promise<AlertStatusResponse> {
  const res = await authFetch(user, '/api/alerts/me', { method: 'GET' });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to load alert settings (HTTP ${res.status})`);
  }
  return (await res.json()) as AlertStatusResponse;
}

export async function updateMyAlertPreferences(
  user: User,
  input: { enabled: boolean; sectors: string[]; countries: string[] }
): Promise<AlertStatusResponse> {
  await syncAlertPreferencesToFirestore(user.uid, input.enabled, input.sectors, input.countries);
  const res = await authFetch(user, '/api/alerts/me', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to save alert preferences (HTTP ${res.status})`);
  }
  const updated = (await res.json()) as Omit<AlertStatusResponse, 'dispatches'>;
  const full = await fetchMyAlertStatus(user);
  return {
    ...full,
    ...updated,
  };
}

export async function sendTestJobAlert(user: User): Promise<{
  dispatch: AlertDispatchItem;
  transportConfigured: boolean;
  transportLabel: string;
}> {
  const res = await authFetch(user, '/api/alerts/test', { method: 'POST' });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Could not send test email (HTTP ${res.status})`);
  }
  return (await res.json()) as {
    dispatch: AlertDispatchItem;
    transportConfigured: boolean;
    transportLabel: string;
  };
}

export async function notifyDirectJobPosted(
  user: User,
  payload: {
    id: string;
    title: string;
    companyName: string;
    sector: GlobalSector;
    country: string;
    location: string;
    summary: string;
    salaryLabel: string;
  }
): Promise<number> {
  try {
    const res = await authFetch(user, '/api/alerts/notify-direct-job', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) return 0;
    const data = (await res.json()) as { notifiedUsers?: number };
    return data.notifiedUsers || 0;
  } catch {
    return 0;
  }
}
