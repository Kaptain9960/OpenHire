/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ComponentType, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExploreRolesView } from './components/ExploreRolesView';
import { OfflineBanner } from './components/PWAInstallControl';
import { SignInModal } from './components/SignInModal';
import { NavTab, TopBar } from './components/TopBar';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import {
  fetchGlobalJobs,
  loadCachedGlobalJobs,
  loadSavedGlobalJobs,
  toggleSavedGlobalJob,
  triggerGlobalSync,
} from './services/globalJobsClient';
import {
  fetchCandidateApplications,
  fetchOpenJobs,
  fetchRecruiterApplications,
  fetchRecruiterJobs,
  fetchSavedJobs,
  seedSampleJobs,
  toggleSavedJob,
  withdrawApplication,
} from './services/openhireService';
import { Application, GlobalAggregatorMeta, GlobalJob, Job, SavedJob } from './types';

function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      const mod = await factory();
      if (typeof window !== 'undefined') {
        window.sessionStorage.removeItem('openhire_chunk_reload');
      }
      return mod;
    } catch (firstErr) {
      await new Promise((r) => setTimeout(r, 350));
      try {
        const mod = await factory();
        if (typeof window !== 'undefined') {
          window.sessionStorage.removeItem('openhire_chunk_reload');
        }
        return mod;
      } catch (retryErr) {
        if (typeof window !== 'undefined' && !window.sessionStorage.getItem('openhire_chunk_reload')) {
          window.sessionStorage.setItem('openhire_chunk_reload', '1');
          window.location.reload();
        }
        throw retryErr instanceof Error ? retryErr : firstErr;
      }
    }
  });
}

const ApplyModal = lazyWithRetry(() =>
  import('./components/ApplyModal').then((m) => ({ default: m.ApplyModal }))
);
const EmailAlertsModal = lazyWithRetry(() =>
  import('./components/EmailAlertsModal').then((m) => ({ default: m.EmailAlertsModal }))
);
const HiringStudioView = lazyWithRetry(() =>
  import('./components/HiringStudioView').then((m) => ({ default: m.HiringStudioView }))
);
const MyApplicationsView = lazyWithRetry(() =>
  import('./components/MyApplicationsView').then((m) => ({ default: m.MyApplicationsView }))
);
const ProfileModal = lazyWithRetry(() =>
  import('./components/ProfileModal').then((m) => ({ default: m.ProfileModal }))
);
const SavedRolesView = lazyWithRetry(() =>
  import('./components/SavedRolesView').then((m) => ({ default: m.SavedRolesView }))
);

function OpenHireShell() {
  const {
    user,
    authReady,
    profile,
    authError,
    clearAuthError,
    resendVerificationEmail,
    refreshAuthUser,
  } = useAuth();
  const [initialCache] = useState(() => loadCachedGlobalJobs());
  const [verifyingBusy, setVerifyingBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('explore');
  const [directJobs, setDirectJobs] = useState<Job[]>([]);
  const [globalJobs, setGlobalJobs] = useState<GlobalJob[]>(() => initialCache?.jobs || []);
  const [globalMeta, setGlobalMeta] = useState<GlobalAggregatorMeta | null>(
    () => initialCache?.meta || null
  );
  const [myJobs, setMyJobs] = useState<Job[]>([]);
  const [candidateApps, setCandidateApps] = useState<Application[]>([]);
  const [recruiterApps, setRecruiterApps] = useState<Application[]>([]);
  const [savedJobs, setSavedJobs] = useState<SavedJob[]>([]);
  const [savedGlobalJobs, setSavedGlobalJobs] = useState<GlobalJob[]>(() => loadSavedGlobalJobs());
  const [jobsLoading, setJobsLoading] = useState(() => !(initialCache && initialCache.jobs.length > 0));
  const hasGlobalJobsRef = useRef(Boolean(initialCache && initialCache.jobs.length > 0));
  const [syncingGlobal, setSyncingGlobal] = useState(false);
  const [userDataLoading, setUserDataLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [applyTargetJob, setApplyTargetJob] = useState<Job | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [alertsModalOpen, setAlertsModalOpen] = useState(false);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  const savedGlobalIds = useMemo(
    () => new Set(savedGlobalJobs.map((j) => j.id)),
    [savedGlobalJobs]
  );

  const loadGlobalFeed = useCallback(async () => {
    try {
      const data = await fetchGlobalJobs({ limit: 120 });
      setGlobalJobs(data.jobs);
      setGlobalMeta(data.meta);
      if (data.jobs.length > 0) {
        hasGlobalJobsRef.current = true;
      }
    } catch (err) {
      console.warn('Global jobs load warning:', err);
    } finally {
      setJobsLoading(false);
    }
  }, []);

  const loadPublicJobs = useCallback(async () => {
    const globalPromise = loadGlobalFeed();
    const directPromise = fetchOpenJobs()
      .then((rows) => setDirectJobs(rows))
      .catch(() => {
        // Direct jobs remain empty if offline
      });
    await Promise.allSettled([globalPromise, directPromise]);
  }, [loadGlobalFeed]);

  const loadUserWorkspace = useCallback(async () => {
    if (!authReady || !user) {
      setMyJobs([]);
      setCandidateApps([]);
      setRecruiterApps([]);
      setSavedJobs([]);
      return;
    }
    setUserDataLoading(true);
    try {
      const [cApps, saved, rJobs, rApps] = await Promise.all([
        fetchCandidateApplications(user.uid),
        fetchSavedJobs(user.uid),
        fetchRecruiterJobs(user.uid),
        fetchRecruiterApplications(user.uid),
      ]);
      setCandidateApps(cApps);
      setSavedJobs(saved);
      setMyJobs(rJobs);
      setRecruiterApps(rApps);
    } finally {
      setUserDataLoading(false);
    }
  }, [authReady, user]);

  useEffect(() => {
    void loadPublicJobs();
  }, [loadPublicJobs]);

  useEffect(() => {
    if (authReady) {
      void loadUserWorkspace();
    }
  }, [authReady, loadUserWorkspace]);

  // Real-time Server-Sent Events subscription with automatic 3-min polling fallback on serverless hosts
  useEffect(() => {
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    const startPolling = () => {
      if (pollTimer) return;
      pollTimer = setInterval(() => {
        void loadGlobalFeed();
      }, 3 * 60 * 1000);
    };

    if (typeof EventSource === 'undefined') {
      startPolling();
      return () => {
        if (pollTimer) clearInterval(pollTimer);
      };
    }

    const source = new EventSource('/api/jobs/stream');
    let streamErrors = 0;

    const handleMeta = (event: MessageEvent) => {
      streamErrors = 0;
      try {
        const meta = JSON.parse(event.data) as GlobalAggregatorMeta;
        setGlobalMeta(meta);
        if (meta.totalCount > 0 && !hasGlobalJobsRef.current) {
          void loadGlobalFeed();
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const handleJobsUpdate = (event: MessageEvent) => {
      streamErrors = 0;
      try {
        const payload = JSON.parse(event.data) as {
          meta: GlobalAggregatorMeta;
          addedCount: number;
        };
        setGlobalMeta(payload.meta);
        void loadGlobalFeed();
        if (payload.addedCount > 0) {
          setActionBanner(
            `${payload.addedCount} new global ${
              payload.addedCount === 1 ? 'vacancy' : 'vacancies'
            } automatically retrieved and added.`
          );
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const handleStreamError = () => {
      streamErrors += 1;
      if (streamErrors >= 2) {
        source.close();
        startPolling();
      }
    };

    source.addEventListener('meta', handleMeta);
    source.addEventListener('jobs-update', handleJobsUpdate);
    source.addEventListener('error', handleStreamError);

    return () => {
      source.removeEventListener('meta', handleMeta);
      source.removeEventListener('jobs-update', handleJobsUpdate);
      source.removeEventListener('error', handleStreamError);
      source.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [loadGlobalFeed]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadPublicJobs(), loadUserWorkspace()]);
  }, [loadPublicJobs, loadUserWorkspace]);

  const handleToggleSaveDirect = async (job: Job, currentlySaved: boolean) => {
    if (!user) return;
    await toggleSavedJob(job, user.uid, currentlySaved);
    const updated = await fetchSavedJobs(user.uid);
    setSavedJobs(updated);
  };

  const handleToggleSaveGlobal = (job: GlobalJob) => {
    const next = toggleSavedGlobalJob(job);
    setSavedGlobalJobs(next);
  };

  const handleSyncGlobalNow = async () => {
    setSyncingGlobal(true);
    try {
      const res = await triggerGlobalSync();
      setGlobalMeta(res.meta);
      await loadGlobalFeed();
      setActionBanner(
        res.added > 0
          ? `Retrieved ${res.added} new global ${res.added === 1 ? 'vacancy' : 'vacancies'}.`
          : `Global feed is up to date (${res.total} active vacancies).`
      );
    } finally {
      setSyncingGlobal(false);
    }
  };

  const handleWithdraw = async (applicationId: string) => {
    await withdrawApplication(applicationId);
    await loadUserWorkspace();
    setActionBanner('Application withdrawn.');
  };

  const handleSeedSamples = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      const count = await seedSampleJobs(
        user.uid,
        profile?.displayName || user.displayName || 'Hiring Team'
      );
      await refreshAll();
      setActionBanner(`Published ${count} direct roles to your OpenHire directory.`);
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#111827]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenProfile={() => setProfileModalOpen(true)}
        onOpenAlerts={() => setAlertsModalOpen(true)}
      />
      <OfflineBanner />

      {(authError || actionBanner || (user && !user.emailVerified)) && (
        <div className="max-w-[1320px] w-full mx-auto px-4 sm:px-8 pt-4 space-y-2">
          {user && !user.emailVerified && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 text-xs sm:text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
              <span>
                Please verify your email address ({user.email}) via the link in your inbox to enable job applications, Hiring Studio, and email alerts.
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={verifyingBusy}
                  onClick={async () => {
                    setVerifyingBusy(true);
                    try {
                      await resendVerificationEmail();
                      setActionBanner(`Verification link re-sent to ${user.email}.`);
                    } finally {
                      setVerifyingBusy(false);
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-100 cursor-pointer"
                >
                  Resend Email
                </button>
                <button
                  type="button"
                  disabled={verifyingBusy}
                  onClick={async () => {
                    setVerifyingBusy(true);
                    try {
                      const verified = await refreshAuthUser();
                      if (verified) {
                        setActionBanner('Email verified! Your OpenHire workspace and email alerts are active.');
                        void refreshAll();
                      } else {
                        setActionBanner('Email is not verified yet. Open the verification link in your inbox first.');
                      }
                    } finally {
                      setVerifyingBusy(false);
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] cursor-pointer"
                >
                  I&apos;ve Verified — Refresh
                </button>
              </div>
            </div>
          )}
          {authError && (
            <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              <span>{authError}</span>
              <button
                type="button"
                onClick={clearAuthError}
                className="p-1 text-red-700 hover:bg-red-100 rounded cursor-pointer"
                aria-label="Dismiss authentication error"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {actionBanner && (
            <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg">
              <span>{actionBanner}</span>
              <button
                type="button"
                onClick={() => setActionBanner(null)}
                className="p-1 text-emerald-800 hover:bg-emerald-100 rounded cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      <main className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-8 py-6 sm:py-8">
        {activeTab === 'explore' && (
          <ExploreRolesView
            directJobs={directJobs}
            globalJobs={globalJobs}
            globalMeta={globalMeta}
            loading={jobsLoading}
            syncingGlobal={syncingGlobal}
            applications={candidateApps}
            savedJobs={savedJobs}
            savedGlobalIds={savedGlobalIds}
            seeding={seeding}
            onSelectApply={(job) => setApplyTargetJob(job)}
            onToggleSaveDirect={handleToggleSaveDirect}
            onToggleSaveGlobal={handleToggleSaveGlobal}
            onSyncGlobalNow={handleSyncGlobalNow}
            onSeedSamples={handleSeedSamples}
            onNavigateHiring={() => setActiveTab('hiring')}
            onOpenAlerts={() => setAlertsModalOpen(true)}
          />
        )}

        <Suspense
          fallback={
            <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3 animate-pulse">
              <div className="h-5 w-1/3 bg-slate-200 rounded" />
              <div className="h-24 w-full bg-slate-100 rounded" />
            </div>
          }
        >
          {activeTab === 'applications' && (
            <MyApplicationsView
              applications={candidateApps}
              loading={userDataLoading}
              onWithdraw={handleWithdraw}
              onBrowseRoles={() => setActiveTab('explore')}
            />
          )}

          {activeTab === 'saved' && (
            <SavedRolesView
              savedJobs={savedJobs}
              savedGlobalJobs={savedGlobalJobs}
              openJobs={directJobs}
              loading={userDataLoading}
              onRemoveSavedDirect={(job) => handleToggleSaveDirect(job, true)}
              onRemoveSavedGlobal={handleToggleSaveGlobal}
              onSelectApply={(job) => setApplyTargetJob(job)}
              onBrowseRoles={() => setActiveTab('explore')}
            />
          )}

          {activeTab === 'hiring' && (
            <HiringStudioView
              myJobs={myJobs}
              incomingApplications={recruiterApps}
              loading={userDataLoading}
              onRefresh={refreshAll}
            />
          )}
        </Suspense>
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12 pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>OpenHire · Global Talent Directory &amp; Hiring Pipeline</span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('explore')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Explore Roles
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('applications')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Applications
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('hiring')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Hiring Studio
            </button>
          </div>
        </div>
      </footer>

      <Suspense fallback={null}>
        {applyTargetJob && (
          <ApplyModal
            job={applyTargetJob}
            onClose={() => setApplyTargetJob(null)}
            onSubmitted={() => {
              setApplyTargetJob(null);
              setActionBanner(`Application submitted for ${applyTargetJob.title}.`);
              void refreshAll();
            }}
          />
        )}

        {profileModalOpen && <ProfileModal onClose={() => setProfileModalOpen(false)} />}

        {alertsModalOpen && (
          <EmailAlertsModal
            availableCountries={(globalMeta?.countries || []).map((c) => c.name)}
            onClose={() => setAlertsModalOpen(false)}
          />
        )}

        <SignInModal onNotice={(msg) => setActionBanner(msg)} />
      </Suspense>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <OpenHireShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
