import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Bookmark,
  Briefcase,
  Check,
  ChevronLeft,
  ExternalLink,
  Globe,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatSalaryRange, WORK_MODES } from '../lib/validation';
import {
  Application,
  GlobalAggregatorMeta,
  GlobalJob,
  GlobalSector,
  Job,
  SavedJob,
  WorkMode,
} from '../types';
import { PWAInstallButton } from './PWAInstallControl';
import { StageIndicator } from './StageIndicator';

interface ExploreRolesViewProps {
  directJobs: Job[];
  globalJobs: GlobalJob[];
  globalMeta: GlobalAggregatorMeta | null;
  loading: boolean;
  syncingGlobal: boolean;
  applications: Application[];
  savedJobs: SavedJob[];
  savedGlobalIds: Set<string>;
  seeding: boolean;
  onSelectApply: (job: Job) => void;
  onToggleSaveDirect: (job: Job, currentlySaved: boolean) => Promise<void>;
  onToggleSaveGlobal: (job: GlobalJob) => void;
  onSyncGlobalNow: () => Promise<void>;
  onSeedSamples: () => Promise<void>;
  onNavigateHiring: () => void;
  onOpenAlerts: () => void;
}

type FeedScope = 'all' | 'global' | 'direct';

type UnifiedListing =
  | {
      kind: 'global';
      id: string;
      title: string;
      companyName: string;
      sector: string;
      country: string;
      location: string;
      workMode: WorkMode;
      employmentType: string;
      salaryLabel: string;
      summary: string;
      description: string;
      publishedAtMs: number;
      publishedLabel: string;
      sourceName: string;
      isNew: boolean;
      raw: GlobalJob;
    }
  | {
      kind: 'direct';
      id: string;
      title: string;
      companyName: string;
      sector: string;
      country: string;
      location: string;
      workMode: WorkMode;
      employmentType: string;
      salaryLabel: string;
      summary: string;
      description: string;
      publishedAtMs: number;
      publishedLabel: string;
      sourceName: string;
      isNew: boolean;
      raw: Job;
    };

function mapDepartmentToSector(dept: Job['department']): GlobalSector {
  switch (dept) {
    case 'Engineering':
      return 'Tech & Engineering';
    case 'Design':
      return 'Design';
    case 'Product':
      return 'Product';
    case 'Data':
      return 'Data & Analytics';
    case 'Finance':
      return 'Finance & Legal';
    case 'Marketing':
      return 'Marketing & Sales';
    case 'Operations':
      return 'Operations & HR';
    default:
      return 'Tech & Engineering';
  }
}

function extractDirectCountry(location: string): string {
  const lower = location.toLowerCase();
  if (lower.includes('remote')) return 'Global / Worldwide';
  if (lower.includes('uk') || lower.includes('london')) return 'United Kingdom';
  if (lower.includes('germany') || lower.includes('berlin')) return 'Germany';
  if (lower.includes('kenya') || lower.includes('nairobi')) return 'Kenya';
  if (lower.includes('canada') || lower.includes('toronto')) return 'Canada';
  if (/, [a-z]{2}\b/i.test(location) || lower.includes('united states') || lower.includes('san francisco') || lower.includes('new york') || lower.includes('austin')) {
    return 'United States';
  }
  const parts = location.split(',').map((s) => s.trim()).filter(Boolean);
  return parts[parts.length - 1] || 'Global / Worldwide';
}

function formatDateLabel(isoOrDate?: string): string {
  if (!isoOrDate) return 'Recently';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return 'Recently';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Syncing now';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recently';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ExploreRolesView({
  directJobs,
  globalJobs,
  globalMeta,
  loading,
  syncingGlobal,
  applications,
  savedJobs,
  savedGlobalIds,
  seeding,
  onSelectApply,
  onToggleSaveDirect,
  onToggleSaveGlobal,
  onSyncGlobalNow,
  onSeedSamples,
  onNavigateHiring,
  onOpenAlerts,
}: ExploreRolesViewProps) {
  const { user, signInWithGoogle } = useAuth();
  const [feedScope, setFeedScope] = useState<FeedScope>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sectorFilter, setSectorFilter] = useState<string>('all');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [workModeFilter, setWorkModeFilter] = useState<'all' | WorkMode>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [recruiterImgFailed, setRecruiterImgFailed] = useState(false);

  const applicationByJobId = useMemo(() => {
    const map = new Map<string, Application>();
    for (const app of applications) {
      map.set(app.jobId, app);
    }
    return map;
  }, [applications]);

  const savedDirectIdSet = useMemo(() => new Set(savedJobs.map((s) => s.jobId)), [savedJobs]);

  const unifiedListings = useMemo<UnifiedListing[]>(() => {
    const directItems: UnifiedListing[] = directJobs.map((job) => {
      const ms = job.createdAt?.toMillis ? job.createdAt.toMillis() : Date.now();
      return {
        kind: 'direct',
        id: `direct:${job.id}`,
        title: job.title,
        companyName: job.companyName,
        sector: mapDepartmentToSector(job.department),
        country: extractDirectCountry(job.location),
        location: job.location,
        workMode: job.workMode,
        employmentType: job.employmentType,
        salaryLabel: formatSalaryRange(job.salaryMin, job.salaryMax, job.currency),
        summary: job.summary,
        description: job.description,
        publishedAtMs: ms,
        publishedLabel: job.createdAt?.toDate
          ? job.createdAt.toDate().toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            })
          : 'Direct',
        sourceName: 'OpenHire Direct',
        isNew: false,
        raw: job,
      };
    });

    const globalItems: UnifiedListing[] = globalJobs.map((job) => ({
      kind: 'global',
      id: `global:${job.id}`,
      title: job.title,
      companyName: job.companyName,
      sector: job.sector,
      country: job.country,
      location: job.location,
      workMode: job.workMode,
      employmentType: job.employmentType,
      salaryLabel: job.salaryLabel,
      summary: job.summary,
      description: job.description,
      publishedAtMs: new Date(job.publishedAt).getTime() || 0,
      publishedLabel: formatDateLabel(job.publishedAt),
      sourceName: job.sourceName,
      isNew: job.isNew,
      raw: job,
    }));

    return [...directItems, ...globalItems].sort((a, b) => {
      if (a.isNew !== b.isNew) return a.isNew ? -1 : 1;
      return b.publishedAtMs - a.publishedAtMs;
    });
  }, [directJobs, globalJobs]);

  const availableCountries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of unifiedListings) {
      if (feedScope === 'direct' && item.kind !== 'direct') continue;
      if (feedScope === 'global' && item.kind !== 'global') continue;
      counts.set(item.country, (counts.get(item.country) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [unifiedListings, feedScope]);

  const availableSectors = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of unifiedListings) {
      if (feedScope === 'direct' && item.kind !== 'direct') continue;
      if (feedScope === 'global' && item.kind !== 'global') continue;
      if (countryFilter !== 'all' && item.country !== countryFilter) continue;
      counts.set(item.sector, (counts.get(item.sector) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [unifiedListings, feedScope, countryFilter]);

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedListings.filter((item) => {
      if (feedScope === 'direct' && item.kind !== 'direct') return false;
      if (feedScope === 'global' && item.kind !== 'global') return false;
      if (countryFilter !== 'all' && item.country !== countryFilter) return false;
      if (sectorFilter !== 'all' && item.sector !== sectorFilter) return false;
      if (workModeFilter !== 'all' && item.workMode !== workModeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.companyName.toLowerCase().includes(q) ||
        item.country.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.sector.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
      );
    });
  }, [unifiedListings, feedScope, countryFilter, sectorFilter, workModeFilter, searchQuery]);

  const activeItem = useMemo(() => {
    if (filteredListings.length === 0) return null;
    return filteredListings.find((item) => item.id === selectedId) || filteredListings[0];
  }, [filteredListings, selectedId]);

  const metrics = useMemo(() => {
    const totalOpen = unifiedListings.length;
    const countryCount = new Set(unifiedListings.map((i) => i.country)).size;
    const sectorCount = new Set(unifiedListings.map((i) => i.sector)).size;
    return {
      totalOpen,
      countryCount,
      sectorCount,
      myApps: applications.length,
    };
  }, [unifiedListings, applications.length]);

  const renderInspectorContent = (item: UnifiedListing) => {
    const isDirect = item.kind === 'direct';
    const isSaved = isDirect
      ? savedDirectIdSet.has(item.raw.id)
      : savedGlobalIds.has(item.raw.id);
    const existingApp = isDirect ? applicationByJobId.get(item.raw.id) : undefined;

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-200">
          <div className="space-y-2 min-w-0">
            <p className="text-sm font-medium text-slate-600">
              {item.companyName} · {item.sector}
            </p>
            <h2 className="font-display text-2xl font-semibold text-slate-900 leading-tight [text-wrap:balance]">
              {item.title}
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="font-medium text-slate-700">{item.country}</span>
              <span aria-hidden="true">·</span>
              <span>{item.location}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{item.workMode}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{item.employmentType}</span>
              <span aria-hidden="true">·</span>
              <span>Source: {item.sourceName}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (isDirect) {
                  if (!user) {
                    void signInWithGoogle();
                    return;
                  }
                  void onToggleSaveDirect(item.raw, savedDirectIdSet.has(item.raw.id));
                } else {
                  onToggleSaveGlobal(item.raw);
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] sm:min-h-0 sm:py-2 text-sm font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isSaved
                  ? 'text-[#1D4ED8] bg-[#F4F7FF] border-[#1D4ED8]/30'
                  : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-[#1D4ED8]' : ''}`} />
              {isSaved ? 'Saved' : 'Save Role'}
            </button>

            {isDirect ? (
              user && item.raw.recruiterId === user.uid ? (
                <button
                  type="button"
                  onClick={onNavigateHiring}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] sm:min-h-0 sm:py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Manage Role
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              ) : existingApp ? (
                <StageIndicator stage={existingApp.stage} />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!user) {
                      void signInWithGoogle();
                      return;
                    }
                    onSelectApply(item.raw);
                  }}
                  className="px-4 py-2.5 min-h-[44px] sm:min-h-0 sm:py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Apply Now
                </button>
              )
            ) : (
              <a
                href={item.raw.applyUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] sm:min-h-0 sm:py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
              >
                Apply on {item.sourceName}
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>

        {/* Compensation & Source Attribution Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-b border-slate-200">
          <div>
            <p className="text-xs text-slate-500">Compensation</p>
            <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
              {item.salaryLabel}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {isDirect ? (
              <>
                {!recruiterImgFailed ? (
                  <img
                    src="/src/assets/images/avatar_recruiter_lead_1797069872559.jpg"
                    alt={`${item.raw.recruiterName} portrait`}
                    referrerPolicy="no-referrer"
                    onError={() => setRecruiterImgFailed(true)}
                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-semibold text-slate-700 shrink-0">
                    {item.raw.recruiterName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">Hiring Lead</p>
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {item.raw.recruiterName}
                  </p>
                </div>
              </>
            ) : (
              <div className="min-w-0">
                <p className="text-xs text-slate-500">Live Global Index</p>
                <p className="text-sm font-medium text-slate-900 truncate">
                  {item.sourceName} · Published {item.publishedLabel}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="font-display text-base font-semibold text-slate-900">Role Description</h3>
          {isDirect && <p className="text-sm text-slate-700 leading-relaxed">{item.summary}</p>}
          <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line break-words">
            {item.description}
          </p>
        </div>

        {isDirect && item.raw.requirements.length > 0 && (
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <h3 className="font-display text-base font-semibold text-slate-900">
              What We Look For
            </h3>
            <ul className="space-y-2">
              {item.raw.requirements.map((req, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-700">
                  <Check className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                  <span>{req}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!isDirect && item.raw.tags.length > 0 && (
          <div className="pt-3 border-t border-slate-100 text-xs text-slate-500">
            Topics: {item.raw.tags.join(' · ')}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {/* Editorial Hero Split */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <p className="text-xs font-medium text-[#1D4ED8] tracking-wide">
                Live Global Job Directory
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 leading-[1.15] [text-wrap:balance]">
                Worldwide vacancies categorized by country and sector, updated automatically.
              </h1>
              <p className="text-sm sm:text-base text-slate-600 max-w-xl leading-relaxed">
                Explore live opportunities across Technology, Education, Agriculture, Healthcare, and Operations from global job boards alongside direct OpenHire team openings.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {user ? (
                <button
                  type="button"
                  onClick={onNavigateHiring}
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] sm:min-h-0 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Hiring Studio
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] sm:min-h-0 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign in to Hire or Track Apps
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              <PWAInstallButton />
            </div>
          </div>

          <div className="lg:col-span-5 min-h-[200px] bg-slate-100 border-t lg:border-t-0 lg:border-l border-slate-200">
            {!heroImgFailed ? (
              <img
                src="/src/assets/images/openhire_workspace_hero_1797069872275.jpg"
                alt="Collaborative studio workspace with warm timber desks and tall daylight windows"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full lg:h-full object-cover aspect-[16/9] lg:aspect-auto"
              />
            ) : (
              <div className="w-full h-full min-h-[200px] bg-gradient-to-br from-slate-100 to-slate-200 flex flex-col items-center justify-center p-6 text-slate-500">
                <Globe className="w-8 h-8 mb-2" />
                <span className="text-sm font-medium">OpenHire Global</span>
              </div>
            )}
          </div>
        </div>

        {/* Full-width 4-Column Metric Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-slate-200 divide-y lg:divide-y-0 divide-x divide-slate-200 bg-[#FAFBFD]">
          <div className="px-6 py-4">
            <p className="text-xs text-slate-500">Live Vacancies</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {loading && metrics.totalOpen === 0 ? '—' : metrics.totalOpen}
            </p>
          </div>
          <div className="px-6 py-4">
            <p className="text-xs text-slate-500">Countries &amp; Regions</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {loading && metrics.countryCount === 0 ? '—' : metrics.countryCount}
            </p>
          </div>
          <div className="px-6 py-4">
            <p className="text-xs text-slate-500">Active Sectors</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {loading && metrics.sectorCount === 0 ? '—' : metrics.sectorCount}
            </p>
          </div>
          <div className="px-6 py-4">
            <p className="text-xs text-slate-500">Your Applications</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {user ? metrics.myApps : '0'}
            </p>
          </div>
        </div>
      </section>

      {/* Live Auto-Sync Status & Controls */}
      <section id="role-directory" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-white border border-slate-200 rounded-xl text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <Globe className="w-4 h-4 text-[#1D4ED8] shrink-0" />
            <span className="font-medium text-slate-900">Automatic Global Retrieval Active</span>
            <span aria-hidden="true">·</span>
            <span>
              Last updated {formatSyncTime(globalMeta?.lastSyncedAt || null)} (refreshes every 3m)
            </span>
            {globalMeta && globalMeta.activeSources.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {globalMeta.activeSources.filter((s) => s.ok).length} live sources connected
                </span>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenAlerts}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-[#F4F7FF] border border-[#1D4ED8]/25 rounded-lg hover:bg-[#E8EFFF] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              Email Alerts
            </button>
            <button
              type="button"
              disabled={syncingGlobal}
              onClick={() => void onSyncGlobalNow()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingGlobal ? 'animate-spin' : ''}`} />
              {syncingGlobal ? 'Checking Feeds...' : 'Check for New Jobs'}
            </button>
          </div>
        </div>

        {/* Search, Country Dropdown, Feed Scope & Work Mode */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, company, country, or sector..."
              aria-label="Search global job vacancies"
              className="w-full pl-10 pr-4 py-2.5 min-h-[44px] sm:min-h-0 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              aria-label="Filter vacancies by country"
              className="w-full px-3 py-2.5 min-h-[44px] sm:min-h-0 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            >
              <option value="all">
                All Countries ({unifiedListings.length})
              </option>
              {availableCountries.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4 flex flex-wrap items-center justify-between md:justify-end gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
              {(
                [
                  { id: 'all', label: 'All Feeds' },
                  { id: 'global', label: 'Global Live' },
                  { id: 'direct', label: 'Direct' },
                ] as { id: FeedScope; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFeedScope(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    feedScope === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setWorkModeFilter('all')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  workModeFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Any Mode
              </button>
              {WORK_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setWorkModeFilter(mode)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    workModeFilter === mode
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Sector Categorization Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSectorFilter('all')}
            className={`px-3 py-2 sm:py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sectorFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
            }`}
          >
            All Sectors
          </button>
          {availableSectors.map((sec) => (
            <button
              key={sec.name}
              type="button"
              onClick={() => setSectorFilter(sec.name)}
              className={`px-3 py-2 sm:py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sectorFilter === sec.name
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
              }`}
            >
              {sec.name} ({sec.count})
            </button>
          ))}
        </div>

        {/* Directory Body: Loading / Empty / Split Master-Detail */}
        {loading && unifiedListings.length === 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {[0, 1, 2, 3, 4].map((idx) => (
                <div key={idx} className="p-5 space-y-2.5 animate-pulse">
                  <div className="h-4 w-2/3 bg-slate-200 rounded" />
                  <div className="h-3 w-1/2 bg-slate-100 rounded" />
                  <div className="h-3 w-1/3 bg-slate-100 rounded" />
                </div>
              ))}
            </div>
            <div className="hidden lg:block lg:col-span-7 bg-white border border-slate-200 rounded-xl p-8 space-y-4 animate-pulse">
              <div className="h-6 w-1/2 bg-slate-200 rounded" />
              <div className="h-4 w-1/3 bg-slate-100 rounded" />
              <div className="h-24 w-full bg-slate-100 rounded" />
            </div>
          </div>
        ) : unifiedListings.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
            <div className="mx-auto w-11 h-11 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600">
              <Briefcase className="w-5 h-5" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Retrieving global vacancies
              </h2>
              <p className="text-sm text-slate-600">
                Live feeds are syncing in the background. You can also publish your own role or load sample direct listings.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => void onSyncGlobalNow()}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
              >
                Check Live Feeds Now
              </button>
              {user && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void onSeedSamples()}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  {seeding ? 'Loading...' : 'Load 5 Direct Roles'}
                </button>
              )}
            </div>
          </div>
        ) : filteredListings.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              No vacancies match these filters
            </h2>
            <p className="text-sm text-slate-600">
              Try resetting your country, sector, or keyword filters to see all {unifiedListings.length} open opportunities.
            </p>
            <button
              type="button"
              onClick={() => {
                setFeedScope('all');
                setSearchQuery('');
                setCountryFilter('all');
                setSectorFilter('all');
                setWorkModeFilter('all');
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Reset All Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Scannable Job Directory List */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
              {filteredListings.map((item) => {
                const isSelected = activeItem?.id === item.id;
                const isDirect = item.kind === 'direct';
                const isSaved = isDirect
                  ? savedDirectIdSet.has(item.raw.id)
                  : savedGlobalIds.has(item.raw.id);
                const existingApp = isDirect ? applicationByJobId.get(item.raw.id) : undefined;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id);
                      setMobileSheetOpen(true);
                    }}
                    className={`w-full text-left p-5 transition-colors cursor-pointer block ${
                      isSelected ? 'bg-[#F4F7FF]' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <h3 className="text-base font-semibold text-slate-900 leading-snug">
                          {item.title}
                        </h3>
                        <p className="text-sm text-slate-700 font-medium">{item.companyName}</p>
                      </div>
                      {isSaved && (
                        <Bookmark className="w-4 h-4 text-[#1D4ED8] fill-[#1D4ED8] shrink-0 mt-0.5" />
                      )}
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{item.country}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.sector}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{item.workMode}</span>
                      {item.isNew && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#1D4ED8]">New</span>
                        </>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-3 pt-2.5 border-t border-slate-100">
                      <span className="font-mono text-xs font-medium text-slate-900 tabular-nums truncate">
                        {item.salaryLabel}
                      </span>
                      {existingApp ? (
                        <span className="text-xs font-medium text-[#1D4ED8] shrink-0">
                          Applied · {existingApp.stage}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500 shrink-0">{item.sourceName}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right Column: Desktop Role Detail Inspector */}
            {activeItem && (
              <div className="hidden lg:block lg:col-span-7 bg-white border border-slate-200 rounded-xl p-8 lg:sticky lg:top-24">
                {renderInspectorContent(activeItem)}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Mobile / iOS Full-Screen Role Detail Sheet */}
      {mobileSheetOpen && activeItem && (
        <div
          className="fixed inset-0 z-50 bg-white lg:hidden overflow-y-auto flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label={activeItem.title}
        >
          <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 py-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setMobileSheetOpen(false)}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 min-h-[44px] px-2 -ml-2 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
              Back to Roles
            </button>
            <span className="text-xs text-slate-500 truncate max-w-[180px]">
              {activeItem.country}
            </span>
          </div>
          <div className="p-5 pb-[calc(2rem+env(safe-area-inset-bottom))]">
            {renderInspectorContent(activeItem)}
          </div>
        </div>
      )}
    </div>
  );
}
