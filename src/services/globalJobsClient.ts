import { GlobalAggregatorMeta, GlobalJob } from '../types';

const CACHE_KEY = 'openhire_global_jobs_cache_v1';
const SAVED_GLOBAL_KEY = 'openhire_saved_global_jobs_v1';

export interface GlobalJobsResponse {
  jobs: GlobalJob[];
  total: number;
  meta: GlobalAggregatorMeta;
}

export function loadCachedGlobalJobs(): GlobalJobsResponse | null {
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (!cached) return null;
    const parsed = JSON.parse(cached) as GlobalJobsResponse;
    return Array.isArray(parsed?.jobs) ? parsed : null;
  } catch {
    return null;
  }
}

export async function fetchGlobalJobs(params?: {
  country?: string;
  sector?: string;
  workMode?: string;
  q?: string;
  limit?: number;
}): Promise<GlobalJobsResponse> {
  const qs = new URLSearchParams();
  if (params?.country && params.country !== 'all') qs.set('country', params.country);
  if (params?.sector && params.sector !== 'all') qs.set('sector', params.sector);
  if (params?.workMode && params.workMode !== 'all') qs.set('workMode', params.workMode);
  if (params?.q) qs.set('q', params.q);
  qs.set('limit', String(params?.limit || 120));

  try {
    const res = await fetch(`/api/jobs?${qs.toString()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as GlobalJobsResponse;
    if (!params?.country && !params?.sector && !params?.q && data.jobs.length > 0) {
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(data));
      } catch {
        // Ignore storage quota issues
      }
    }
    return data;
  } catch (err) {
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        return JSON.parse(cached) as GlobalJobsResponse;
      }
    } catch {
      // Ignore invalid cache
    }
    throw err;
  }
}

export async function triggerGlobalSync(): Promise<{ added: number; total: number; meta: GlobalAggregatorMeta }> {
  const res = await fetch('/api/jobs/sync', { method: 'POST' });
  if (!res.ok) throw new Error(`Sync failed: HTTP ${res.status}`);
  return (await res.json()) as { added: number; total: number; meta: GlobalAggregatorMeta };
}

export function loadSavedGlobalJobs(): GlobalJob[] {
  try {
    const raw = localStorage.getItem(SAVED_GLOBAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GlobalJob[]) : [];
  } catch {
    return [];
  }
}

export function toggleSavedGlobalJob(job: GlobalJob): GlobalJob[] {
  const current = loadSavedGlobalJobs();
  const exists = current.some((j) => j.id === job.id);
  const next = exists ? current.filter((j) => j.id !== job.id) : [job, ...current];
  try {
    localStorage.setItem(SAVED_GLOBAL_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
}
