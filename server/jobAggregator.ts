import fs from 'fs';
import path from 'path';

export type GlobalSector =
  | 'Tech & Engineering'
  | 'Education'
  | 'Agriculture'
  | 'Healthcare'
  | 'Design'
  | 'Product'
  | 'Data & Analytics'
  | 'Finance & Legal'
  | 'Marketing & Sales'
  | 'Operations & HR';

export type GlobalWorkMode = 'remote' | 'hybrid' | 'onsite';

export interface GlobalJob {
  id: string;
  title: string;
  companyName: string;
  sector: GlobalSector;
  country: string;
  location: string;
  workMode: GlobalWorkMode;
  employmentType: string;
  salaryLabel: string;
  summary: string;
  description: string;
  tags: string[];
  sourceName: string;
  applyUrl: string;
  publishedAt: string;
  fetchedAt: string;
  isNew: boolean;
}

export interface AggregatorMeta {
  totalCount: number;
  lastSyncedAt: string | null;
  nextSyncAt: string | null;
  syncIntervalSeconds: number;
  isSyncing: boolean;
  activeSources: { name: string; count: number; ok: boolean }[];
  countries: { name: string; count: number }[];
  sectors: { name: GlobalSector; count: number }[];
  newInLastSync: number;
}

export const ALL_GLOBAL_SECTORS: GlobalSector[] = [
  'Tech & Engineering',
  'Education',
  'Agriculture',
  'Healthcare',
  'Data & Analytics',
  'Design',
  'Product',
  'Finance & Legal',
  'Marketing & Sales',
  'Operations & HR',
];

function stripHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function makeSummary(text: string, max = 240): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

function makeBoundedDescription(text: string, max = 1400): string {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

const COUNTRY_RULES: Array<[RegExp, string]> = [
  [/\b(united states|usa|u\.s\.|us only|san francisco|new york|austin|seattle|boston|chicago|los angeles|denver|atlanta|california|texas|florida|remote,\s*us)\b/i, 'United States'],
  [/\b(united kingdom|uk|england|scotland|london|manchester|edinburgh|bristol|birmingham)\b/i, 'United Kingdom'],
  [/\b(germany|deutschland|berlin|munich|münchen|hamburg|frankfurt|cologne|köln|stuttgart|gummersbach|düsseldorf|leipzig)\b/i, 'Germany'],
  [/\b(kenya|nairobi|kakamega|kisumu|mombasa|eldoret|bungoma)\b/i, 'Kenya'],
  [/\b(rwanda|kigali)\b/i, 'Rwanda'],
  [/\b(nigeria|lagos|abuja|ibadan)\b/i, 'Nigeria'],
  [/\b(uganda|kampala)\b/i, 'Uganda'],
  [/\b(tanzania|dar es salaam|arusha)\b/i, 'Tanzania'],
  [/\b(ethiopia|addis ababa)\b/i, 'Ethiopia'],
  [/\b(malawi|lilongwe)\b/i, 'Malawi'],
  [/\b(burundi|bujumbura)\b/i, 'Burundi'],
  [/\b(zambia|lusaka)\b/i, 'Zambia'],
  [/\b(south africa|cape town|johannesburg)\b/i, 'South Africa'],
  [/\b(canada|toronto|vancouver|montreal|ottawa|calgary)\b/i, 'Canada'],
  [/\b(india|bengaluru|bangalore|mumbai|delhi|hyderabad|pune|chennai)\b/i, 'India'],
  [/\b(netherlands|amsterdam|rotterdam|utrecht|eindhoven)\b/i, 'Netherlands'],
  [/\b(france|paris|lyon|marseille)\b/i, 'France'],
  [/\b(spain|madrid|barcelona|valencia)\b/i, 'Spain'],
  [/\b(italy|milan|rome|turin)\b/i, 'Italy'],
  [/\b(poland|warsaw|krakow|wroclaw)\b/i, 'Poland'],
  [/\b(portugal|lisbon|porto)\b/i, 'Portugal'],
  [/\b(switzerland|zurich|zürich|geneva|basel)\b/i, 'Switzerland'],
  [/\b(ireland|dublin|cork)\b/i, 'Ireland'],
  [/\b(sweden|stockholm|gothenburg)\b/i, 'Sweden'],
  [/\b(brazil|brasil|são paulo|sao paulo|rio de janeiro)\b/i, 'Brazil'],
  [/\b(mexico|ciudad de mexico|mexico city)\b/i, 'Mexico'],
  [/\b(colombia|bogota|medellin)\b/i, 'Colombia'],
  [/\b(argentina|buenos aires)\b/i, 'Argentina'],
  [/\b(australia|sydney|melbourne|brisbane)\b/i, 'Australia'],
  [/\b(singapore)\b/i, 'Singapore'],
  [/\b(japan|tokyo|osaka)\b/i, 'Japan'],
  [/\b(philippines|manila)\b/i, 'Philippines'],
  [/\b(malta)\b/i, 'Malta'],
  [/\b(austria|vienna)\b/i, 'Austria'],
  [/\b(belgium|brussels)\b/i, 'Belgium'],
  [/\b(israel|tel aviv)\b/i, 'Israel'],
  [/\b(uae|dubai|abu dhabi|united arab emirates)\b/i, 'United Arab Emirates'],
  [/\b(emea|europe|eu only)\b/i, 'Europe (Regional)'],
  [/\b(latam|latin america)\b/i, 'Latin America'],
  [/\b(apac|asia)\b/i, 'Asia-Pacific'],
  [/\b(africa|countries of operations)\b/i, 'Pan-Africa / Multi-Country'],
  [/\b(worldwide|global|anywhere|remote)\b/i, 'Global / Worldwide'],
];

export function extractCountry(rawLocation: string, fallbackCountry = 'Global / Worldwide'): string {
  const loc = (rawLocation || '').trim();
  if (!loc) return fallbackCountry;
  for (const [pattern, countryName] of COUNTRY_RULES) {
    if (pattern.test(loc)) {
      return countryName;
    }
  }
  const parts = loc.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length > 0) {
    const last = parts[parts.length - 1];
    if (last.length >= 2 && last.length <= 32 && !/^\d+$/.test(last)) {
      return last;
    }
  }
  return fallbackCountry;
}

function classifySector(
  title: string,
  category: string,
  tags: string[],
  description: string,
  sourceHint?: GlobalSector
): GlobalSector {
  const haystack = `${title} ${category} ${tags.join(' ')}`.toLowerCase();
  const bodySample = `${haystack} ${description.slice(0, 500).toLowerCase()}`;

  if (
    /\b(agricult|agronom|crop|farming|farmer|soil|seed|livestock|forestry|harvest|agtech|irrigation|horticult|rural livelihood|food security|one acre fund|maize|fertilizer)\b/i.test(
      bodySample
    )
  ) {
    return 'Agriculture';
  }
  if (
    /\b(teacher|tutor|professor|instructor|curriculum|education|edtech|school|university|academy|academic|learning|pedagog|student|faculty|coursera|khan academy|training specialist)\b/i.test(
      bodySample
    )
  ) {
    return 'Education';
  }
  if (
    /\b(nurse|doctor|physician|clinical|medical|healthcare|health care|hospital|pharma|therapist|patient|biotech|epidemiol|dental|psychologist|telehealth)\b/i.test(
      bodySample
    )
  ) {
    return 'Healthcare';
  }
  if (
    /\b(data scientist|data analyst|analytics|machine learning|deep learning|ai engineer|business intelligence|data engineer|nlp|llm)\b/i.test(
      haystack
    )
  ) {
    return 'Data & Analytics';
  }
  if (
    /\b(designer|ux|ui|product design|graphic|brand design|visual design|illustrator|motion design|figma)\b/i.test(
      haystack
    )
  ) {
    return 'Design';
  }
  if (/\b(product manager|product owner|product lead|head of product|vp product)\b/i.test(haystack)) {
    return 'Product';
  }
  if (
    /\b(finance|accounting|accountant|audit|tax|controller|payroll|bookkeeper|treasury|legal|counsel|compliance|risk|banking|fintech|underwrit|actuar)\b/i.test(
      haystack
    )
  ) {
    return 'Finance & Legal';
  }
  if (
    /\b(marketing|seo|growth|content|copywriter|social media|sales|account executive|business development|bdr|sdr|customer success|partnerships|pr |communications)\b/i.test(
      haystack
    )
  ) {
    return 'Marketing & Sales';
  }
  if (
    /\b(operations|supply chain|logistics|procurement|human resources|hr |recruiter|talent acquisition|people ops|office manager|executive assistant|customer support|support specialist|sachbearbeiter|kaufmann|kauffrau)\b/i.test(
      haystack
    )
  ) {
    return 'Operations & HR';
  }
  if (
    /\b(engineer|developer|software|frontend|backend|fullstack|full-stack|devops|sre|cloud|security|qa |test|ios|android|mobile|typescript|python|golang|rust|java|react|systems)\b/i.test(
      haystack
    )
  ) {
    return 'Tech & Engineering';
  }

  return sourceHint || 'Tech & Engineering';
}

function inferWorkMode(rawText: string, defaultMode: GlobalWorkMode = 'remote'): GlobalWorkMode {
  const lower = rawText.toLowerCase();
  if (lower.includes('hybrid')) return 'hybrid';
  if (lower.includes('remote') || lower.includes('anywhere') || lower.includes('worldwide')) {
    return 'remote';
  }
  if (lower.includes('onsite') || lower.includes('on-site') || lower.includes('in office')) {
    return 'onsite';
  }
  return defaultMode;
}

function formatSalary(min?: number | null, max?: number | null, currency?: string | null): string {
  if (!min && !max) return 'Competitive / Not specified';
  const cur = (currency || 'USD').toUpperCase();
  const sym = cur === 'EUR' ? '€' : cur === 'GBP' ? '£' : '$';
  const fmt = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : `${Math.round(n)}`);
  if (min && max && max >= min) return `${sym}${fmt(min)} – ${sym}${fmt(max)} ${cur}`;
  if (min) return `From ${sym}${fmt(min)} ${cur}`;
  if (max) return `Up to ${sym}${fmt(max)} ${cur}`;
  return 'Competitive / Not specified';
}

async function fetchJsonWithTimeout<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    headers: { 'User-Agent': 'OpenHire-Global-Aggregator/1.0' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return (await res.json()) as T;
}

async function fetchRemotive(nowIso: string): Promise<GlobalJob[]> {
  interface RemotiveResp {
    jobs?: Array<{
      id: number;
      url: string;
      title: string;
      company_name: string;
      category: string;
      tags?: string[];
      job_type?: string;
      publication_date?: string;
      candidate_required_location?: string;
      salary?: string;
      description?: string;
    }>;
  }
  const data = await fetchJsonWithTimeout<RemotiveResp>('https://remotive.com/api/remote-jobs?limit=60');
  return (data.jobs || []).map((j) => {
    const rawLoc = j.candidate_required_location || 'Worldwide';
    const desc = stripHtml(j.description || '');
    return {
      id: `remotive_${j.id}`,
      title: j.title,
      companyName: j.company_name,
      sector: classifySector(j.title, j.category || '', j.tags || [], desc),
      country: extractCountry(rawLoc, 'Global / Worldwide'),
      location: rawLoc,
      workMode: 'remote',
      employmentType: j.job_type || 'full-time',
      salaryLabel: j.salary?.trim() || 'Competitive / Not specified',
      summary: makeSummary(desc || `${j.title} at ${j.company_name}`),
      description: desc || `${j.title} at ${j.company_name}`,
      tags: (j.tags || []).slice(0, 5),
      sourceName: 'Remotive',
      applyUrl: j.url,
      publishedAt: j.publication_date || nowIso,
      fetchedAt: nowIso,
      isNew: false,
    };
  });
}

async function fetchArbeitnow(nowIso: string): Promise<GlobalJob[]> {
  interface ArbeitnowResp {
    data?: Array<{
      slug: string;
      company_name: string;
      title: string;
      description?: string;
      remote?: boolean;
      url: string;
      tags?: string[];
      job_types?: string[];
      location?: string;
      created_at?: number;
    }>;
  }
  const data = await fetchJsonWithTimeout<ArbeitnowResp>('https://www.arbeitnow.com/api/job-board-api');
  return (data.data || []).slice(0, 60).map((j) => {
    const rawLoc = j.location || 'Germany';
    const desc = stripHtml(j.description || '');
    return {
      id: `arbeitnow_${j.slug}`,
      title: j.title,
      companyName: j.company_name,
      sector: classifySector(j.title, '', j.tags || [], desc),
      country: extractCountry(rawLoc, 'Germany'),
      location: rawLoc,
      workMode: j.remote ? 'remote' : inferWorkMode(`${rawLoc} ${desc}`, 'onsite'),
      employmentType: j.job_types?.[0] || 'full-time',
      salaryLabel: 'Competitive / Not specified',
      summary: makeSummary(desc || `${j.title} at ${j.company_name}`),
      description: desc || `${j.title} at ${j.company_name}`,
      tags: (j.tags || []).slice(0, 5),
      sourceName: 'Arbeitnow',
      applyUrl: j.url,
      publishedAt: j.created_at ? new Date(j.created_at * 1000).toISOString() : nowIso,
      fetchedAt: nowIso,
      isNew: false,
    };
  });
}

async function fetchJobicy(url: string, tag: string, nowIso: string, sectorHint?: GlobalSector): Promise<GlobalJob[]> {
  interface JobicyResp {
    jobs?: Array<{
      id: number;
      url: string;
      jobTitle: string;
      companyName: string;
      jobIndustry?: string[];
      jobType?: string[];
      jobGeo?: string;
      jobExcerpt?: string;
      jobDescription?: string;
      pubDate?: string;
      salaryMin?: number;
      salaryMax?: number;
      salaryCurrency?: string;
    }>;
  }
  const data = await fetchJsonWithTimeout<JobicyResp>(url);
  return (data.jobs || []).map((j) => {
    const rawLoc = j.jobGeo || 'Anywhere';
    const desc = stripHtml(j.jobDescription || j.jobExcerpt || '');
    const industryStr = (j.jobIndustry || []).join(' ');
    return {
      id: `jobicy_${j.id}`,
      title: j.jobTitle,
      companyName: j.companyName,
      sector: classifySector(j.jobTitle, industryStr, j.jobIndustry || [], desc, sectorHint),
      country: extractCountry(rawLoc, 'Global / Worldwide'),
      location: rawLoc,
      workMode: 'remote',
      employmentType: j.jobType?.[0] || 'full-time',
      salaryLabel: formatSalary(j.salaryMin, j.salaryMax, j.salaryCurrency),
      summary: makeSummary(stripHtml(j.jobExcerpt || '') || desc || `${j.jobTitle} at ${j.companyName}`),
      description: desc || `${j.jobTitle} at ${j.companyName}`,
      tags: (j.jobIndustry || [tag]).slice(0, 5),
      sourceName: 'Jobicy',
      applyUrl: j.url,
      publishedAt: j.pubDate ? new Date(j.pubDate).toISOString() : nowIso,
      fetchedAt: nowIso,
      isNew: false,
    };
  });
}

async function fetchHimalayas(nowIso: string): Promise<GlobalJob[]> {
  interface HimalayasResp {
    jobs?: Array<{
      guid?: string;
      title: string;
      excerpt?: string;
      description?: string;
      companyName: string;
      employmentType?: string;
      minSalary?: number | null;
      maxSalary?: number | null;
      currency?: string | null;
      locationRestrictions?: string[];
      categories?: string[];
      pubDate?: number;
      applicationLink: string;
    }>;
  }
  const data = await fetchJsonWithTimeout<HimalayasResp>('https://himalayas.app/jobs/api?limit=50');
  return (data.jobs || []).map((j, idx) => {
    const locs = j.locationRestrictions || [];
    const rawLoc = locs.length > 0 ? locs.join(', ') : 'Worldwide';
    const desc = stripHtml(j.description || j.excerpt || '');
    const cats = j.categories || [];
    const rawId = (j.guid || j.applicationLink || `${j.companyName}_${j.title}_${idx}`)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(-48);
    return {
      id: `himalayas_${rawId}`,
      title: j.title,
      companyName: j.companyName,
      sector: classifySector(j.title, cats.join(' '), cats, desc),
      country: extractCountry(locs[0] || rawLoc, 'Global / Worldwide'),
      location: rawLoc,
      workMode: 'remote',
      employmentType: j.employmentType || 'full-time',
      salaryLabel: formatSalary(j.minSalary, j.maxSalary, j.currency),
      summary: makeSummary(stripHtml(j.excerpt || '') || desc),
      description: desc || `${j.title} at ${j.companyName}`,
      tags: cats.slice(0, 5),
      sourceName: 'Himalayas',
      applyUrl: j.applicationLink,
      publishedAt: j.pubDate ? new Date(j.pubDate * 1000).toISOString() : nowIso,
      fetchedAt: nowIso,
      isNew: false,
    };
  });
}

async function fetchRemoteOK(nowIso: string): Promise<GlobalJob[]> {
  type RemoteOKItem = {
    id?: string;
    slug?: string;
    date?: string;
    company?: string;
    position?: string;
    tags?: string[];
    description?: string;
    location?: string;
    apply_url?: string;
    url?: string;
    salary_min?: number;
    salary_max?: number;
  };
  const data = await fetchJsonWithTimeout<RemoteOKItem[]>('https://remoteok.com/api');
  return (Array.isArray(data) ? data.slice(1, 45) : [])
    .filter((j) => j.position && j.company)
    .map((j) => {
      const rawLoc = j.location?.trim() || 'Worldwide';
      const desc = stripHtml(j.description || '');
      return {
        id: `remoteok_${j.id || j.slug}`,
        title: j.position!,
        companyName: j.company!,
        sector: classifySector(j.position!, '', j.tags || [], desc),
        country: extractCountry(rawLoc, 'Global / Worldwide'),
        location: rawLoc,
        workMode: 'remote',
        employmentType: 'full-time',
        salaryLabel: formatSalary(j.salary_min, j.salary_max, 'USD'),
        summary: makeSummary(desc || `${j.position} at ${j.company}`),
        description: desc || `${j.position} at ${j.company}`,
        tags: (j.tags || []).slice(0, 5),
        sourceName: 'RemoteOK',
        applyUrl: j.apply_url || j.url || 'https://remoteok.com',
        publishedAt: j.date || nowIso,
        fetchedAt: nowIso,
        isNew: false,
      };
    });
}

async function fetchGreenhouseBoard(
  boardToken: string,
  companyDisplay: string,
  sectorHint: GlobalSector,
  nowIso: string
): Promise<GlobalJob[]> {
  interface GreenhouseResp {
    jobs?: Array<{
      id: number;
      title: string;
      absolute_url: string;
      updated_at?: string;
      location?: { name?: string };
      content?: string;
    }>;
  }
  const data = await fetchJsonWithTimeout<GreenhouseResp>(
    `https://boards-api.greenhouse.io/v1/boards/${boardToken}/jobs?content=true`
  );
  return (data.jobs || []).slice(0, 40).map((j) => {
    const rawLoc = j.location?.name || 'Global';
    const desc = stripHtml(j.content || '');
    return {
      id: `gh_${boardToken}_${j.id}`,
      title: j.title,
      companyName: companyDisplay,
      sector: classifySector(j.title, '', [companyDisplay], desc, sectorHint),
      country: extractCountry(rawLoc, 'Global / Worldwide'),
      location: rawLoc,
      workMode: inferWorkMode(`${rawLoc} ${j.title}`, 'onsite'),
      employmentType: 'full-time',
      salaryLabel: 'Competitive / Not specified',
      summary: makeSummary(desc || `${j.title} at ${companyDisplay}`),
      description: desc || `${j.title} at ${companyDisplay}`,
      tags: [sectorHint, companyDisplay],
      sourceName: companyDisplay,
      applyUrl: j.absolute_url,
      publishedAt: j.updated_at || nowIso,
      fetchedAt: nowIso,
      isNew: false,
    };
  });
}

const SYNC_INTERVAL_MS = 3 * 60 * 1000; // Automatic sync every 3 minutes
const JOBS_CACHE_DIR = process.env.VERCEL
  ? path.join('/tmp', 'openhire-data')
  : path.resolve(process.cwd(), '.data');
const JOBS_CACHE_PATH = path.resolve(JOBS_CACHE_DIR, 'jobs_cache.json');

class GlobalJobAggregator {
  private jobsMap = new Map<string, GlobalJob>();
  private knownIds = new Set<string>();
  private lastSyncedAt: string | null = null;
  private nextSyncAt: string | null = null;
  private isSyncing = false;
  private activeSources: { name: string; count: number; ok: boolean }[] = [];
  private newInLastSync = 0;
  private listeners = new Set<(meta: AggregatorMeta, newJobs: GlobalJob[]) => void>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.loadCacheFromDisk();
  }

  private loadCacheFromDisk(): void {
    try {
      if (!fs.existsSync(JOBS_CACHE_PATH)) return;
      const raw = fs.readFileSync(JOBS_CACHE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as {
        lastSyncedAt?: string | null;
        activeSources?: { name: string; count: number; ok: boolean }[];
        jobs?: GlobalJob[];
      };
      if (Array.isArray(parsed.jobs)) {
        for (const job of parsed.jobs) {
          if (job?.id && job?.title) {
            this.jobsMap.set(job.id, {
              ...job,
              description: makeBoundedDescription(job.description || job.summary || ''),
              isNew: false,
            });
            this.knownIds.add(job.id);
          }
        }
        this.lastSyncedAt = parsed.lastSyncedAt || null;
        this.activeSources = Array.isArray(parsed.activeSources) ? parsed.activeSources : [];
      }
    } catch {
      // Ignore corrupt cache and repopulate on first sync
    }
  }

  private saveCacheToDisk(): void {
    try {
      fs.mkdirSync(JOBS_CACHE_DIR, { recursive: true, mode: 0o700 });
      const payload = {
        lastSyncedAt: this.lastSyncedAt,
        activeSources: this.activeSources,
        jobs: this.getAllJobs().slice(0, 400),
      };
      fs.writeFileSync(JOBS_CACHE_PATH, JSON.stringify(payload), { mode: 0o600 });
    } catch {
      // Non-fatal cache write error
    }
  }

  start(): void {
    if (this.timer) return;
    void this.syncNow();
    this.timer = setInterval(() => {
      void this.syncNow();
    }, SYNC_INTERVAL_MS);
  }

  async ensureReady(): Promise<void> {
    if (this.jobsMap.size === 0) {
      await this.syncNow();
      return;
    }
    if (this.lastSyncedAt) {
      const ageMs = Date.now() - new Date(this.lastSyncedAt).getTime();
      if (Number.isFinite(ageMs) && ageMs > SYNC_INTERVAL_MS) {
        void this.syncNow();
      }
    }
  }

  subscribe(listener: (meta: AggregatorMeta, newJobs: GlobalJob[]) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async syncNow(): Promise<{ added: number; total: number }> {
    if (this.isSyncing) {
      return { added: 0, total: this.jobsMap.size };
    }
    this.isSyncing = true;
    const now = new Date();
    const nowIso = now.toISOString();

    const feedFetchers: Array<{ name: string; run: () => Promise<GlobalJob[]> }> = [
      { name: 'Remotive', run: () => fetchRemotive(nowIso) },
      { name: 'Arbeitnow', run: () => fetchArbeitnow(nowIso) },
      {
        name: 'Jobicy Global',
        run: () => fetchJobicy('https://jobicy.com/api/v2/remote-jobs?count=40', 'Global', nowIso),
      },
      {
        name: 'Jobicy Education',
        run: () =>
          fetchJobicy(
            'https://jobicy.com/api/v2/remote-jobs?count=20&industry=education',
            'Education',
            nowIso,
            'Education'
          ),
      },
      {
        name: 'Jobicy Healthcare',
        run: () =>
          fetchJobicy(
            'https://jobicy.com/api/v2/remote-jobs?count=20&industry=healthcare',
            'Healthcare',
            nowIso,
            'Healthcare'
          ),
      },
      { name: 'Himalayas', run: () => fetchHimalayas(nowIso) },
      { name: 'RemoteOK', run: () => fetchRemoteOK(nowIso) },
      {
        name: 'One Acre Fund',
        run: () => fetchGreenhouseBoard('oneacrefund', 'One Acre Fund', 'Agriculture', nowIso),
      },
      {
        name: 'Coursera',
        run: () => fetchGreenhouseBoard('coursera', 'Coursera', 'Education', nowIso),
      },
      {
        name: 'Khan Academy',
        run: () => fetchGreenhouseBoard('khanacademy', 'Khan Academy', 'Education', nowIso),
      },
      {
        name: 'Planet Labs',
        run: () => fetchGreenhouseBoard('planetlabs', 'Planet Labs', 'Agriculture', nowIso),
      },
    ];

    try {
      const results = await Promise.allSettled(feedFetchers.map((f) => f.run()));
      const sourceStatuses: { name: string; count: number; ok: boolean }[] = [];
      const newlyDiscovered: GlobalJob[] = [];
      const hadExisting = this.knownIds.size > 0;

      // Reset previous isNew flags on new cycle
      for (const existing of this.jobsMap.values()) {
        if (existing.isNew) {
          existing.isNew = false;
        }
      }

      results.forEach((result, idx) => {
        const sourceName = feedFetchers[idx].name;
        if (result.status === 'fulfilled') {
          sourceStatuses.push({ name: sourceName, count: result.value.length, ok: true });
          for (const job of result.value) {
            const isBrandNew = hadExisting && !this.knownIds.has(job.id);
            const existingJob = this.jobsMap.get(job.id);
            const finalJob: GlobalJob = {
              ...job,
              description: makeBoundedDescription(job.description || job.summary || ''),
              fetchedAt: existingJob ? existingJob.fetchedAt : nowIso,
              isNew: isBrandNew,
            };
            this.jobsMap.set(job.id, finalJob);
            if (!this.knownIds.has(job.id)) {
              this.knownIds.add(job.id);
              if (hadExisting) {
                newlyDiscovered.push(finalJob);
              }
            }
          }
        } else {
          sourceStatuses.push({ name: sourceName, count: 0, ok: false });
          console.warn(`[OpenHire Aggregator] Source ${sourceName} failed:`, result.reason);
        }
      });

      this.activeSources = sourceStatuses;
      this.lastSyncedAt = nowIso;
      this.nextSyncAt = new Date(now.getTime() + SYNC_INTERVAL_MS).toISOString();
      this.newInLastSync = newlyDiscovered.length;
      this.saveCacheToDisk();

      const meta = this.getMeta();
      for (const listener of this.listeners) {
        listener(meta, newlyDiscovered);
      }

      return { added: newlyDiscovered.length, total: this.jobsMap.size };
    } finally {
      this.isSyncing = false;
    }
  }

  getAllJobs(): GlobalJob[] {
    return Array.from(this.jobsMap.values()).sort((a, b) => {
      if (a.isNew !== b.isNew) return a.isNew ? -1 : 1;
      return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    });
  }

  queryJobs(params: {
    country?: string;
    sector?: string;
    workMode?: string;
    q?: string;
    limit?: number;
    offset?: number;
  }): { jobs: GlobalJob[]; total: number } {
    const qLower = (params.q || '').trim().toLowerCase();
    const filtered = this.getAllJobs().filter((job) => {
      if (params.country && params.country !== 'all' && job.country !== params.country) {
        return false;
      }
      if (params.sector && params.sector !== 'all' && job.sector !== params.sector) {
        return false;
      }
      if (params.workMode && params.workMode !== 'all' && job.workMode !== params.workMode) {
        return false;
      }
      if (qLower) {
        const hay = `${job.title} ${job.companyName} ${job.country} ${job.location} ${job.sector} ${job.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });

    const offset = Math.max(0, params.offset || 0);
    const limit = Math.min(200, Math.max(1, params.limit || 80));
    return {
      jobs: filtered.slice(offset, offset + limit),
      total: filtered.length,
    };
  }

  getMeta(): AggregatorMeta {
    const countryCounts = new Map<string, number>();
    const sectorCounts = new Map<GlobalSector, number>();

    for (const sector of ALL_GLOBAL_SECTORS) {
      sectorCounts.set(sector, 0);
    }

    for (const job of this.jobsMap.values()) {
      countryCounts.set(job.country, (countryCounts.get(job.country) || 0) + 1);
      sectorCounts.set(job.sector, (sectorCounts.get(job.sector) || 0) + 1);
    }

    const countries = Array.from(countryCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const sectors = Array.from(sectorCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .filter((s) => s.count > 0)
      .sort((a, b) => b.count - a.count);

    return {
      totalCount: this.jobsMap.size,
      lastSyncedAt: this.lastSyncedAt,
      nextSyncAt: this.nextSyncAt,
      syncIntervalSeconds: Math.round(SYNC_INTERVAL_MS / 1000),
      isSyncing: this.isSyncing,
      activeSources: this.activeSources,
      countries,
      sectors,
      newInLastSync: this.newInLastSync,
    };
  }
}

export const globalJobAggregator = new GlobalJobAggregator();
