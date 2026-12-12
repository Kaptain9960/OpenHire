import { Bookmark, ExternalLink, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatSalaryRange } from '../lib/validation';
import { GlobalJob, Job, SavedJob } from '../types';

interface SavedRolesViewProps {
  savedJobs: SavedJob[];
  savedGlobalJobs: GlobalJob[];
  openJobs: Job[];
  loading: boolean;
  onRemoveSavedDirect: (job: Job) => Promise<void>;
  onRemoveSavedGlobal: (job: GlobalJob) => void;
  onSelectApply: (job: Job) => void;
  onBrowseRoles: () => void;
}

export function SavedRolesView({
  savedJobs,
  savedGlobalJobs,
  openJobs,
  loading,
  onRemoveSavedDirect,
  onRemoveSavedGlobal,
  onSelectApply,
  onBrowseRoles,
}: SavedRolesViewProps) {
  const { user, signInWithGoogle } = useAuth();
  const totalSaved = (user ? savedJobs.length : 0) + savedGlobalJobs.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">Saved Roles</h1>
          <p className="text-sm text-slate-600 mt-1">
            Shortlisted global vacancies and direct OpenHire opportunities ready to revisit anytime.
          </p>
        </div>
        <button
          type="button"
          onClick={onBrowseRoles}
          className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Explore Directory
        </button>
      </div>

      {!user && savedGlobalJobs.length === 0 && (
        <div className="bg-[#FAFBFD] border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-sm text-slate-600">
            Sign in with Google to also sync direct OpenHire role bookmarks across your devices.
          </p>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sign in with Google
          </button>
        </div>
      )}

      {loading && user ? (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {[0, 1].map((i) => (
            <div key={i} className="p-6 space-y-2 animate-pulse">
              <div className="h-4 w-1/3 bg-slate-200 rounded" />
              <div className="h-3 w-1/4 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : totalSaved === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
          <div className="mx-auto w-11 h-11 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600">
            <Bookmark className="w-5 h-5" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="font-display text-lg font-semibold text-slate-900">No saved roles</h2>
            <p className="text-sm text-slate-600">
              Tap Save Role on any global or direct job in the directory to bookmark it here.
            </p>
          </div>
          <button
            type="button"
            onClick={onBrowseRoles}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer"
          >
            Browse Open Roles
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {user &&
            savedJobs.map((saved) => {
              const liveJob = openJobs.find((j) => j.id === saved.jobId);
              return (
                <div
                  key={saved.id}
                  className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <h2 className="font-display text-lg font-semibold text-slate-900">
                      {liveJob ? liveJob.title : saved.jobTitle}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">
                        {liveJob ? liveJob.companyName : saved.companyName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{liveJob ? liveJob.location : saved.location}</span>
                      <span aria-hidden="true">·</span>
                      <span>OpenHire Direct</span>
                      {liveJob && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-slate-800 tabular-nums">
                            {formatSalaryRange(liveJob.salaryMin, liveJob.salaryMax, liveJob.currency)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {liveJob && liveJob.recruiterId !== user.uid && (
                      <button
                        type="button"
                        onClick={() => onSelectApply(liveJob)}
                        className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Apply Now
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void onRemoveSavedDirect(
                          liveJob || {
                            id: saved.jobId,
                            title: saved.jobTitle,
                            companyName: saved.companyName,
                            department: 'Engineering',
                            location: saved.location,
                            workMode: 'remote',
                            employmentType: 'full-time',
                            experienceLevel: 'mid',
                            salaryMin: 0,
                            salaryMax: 0,
                            currency: 'USD',
                            summary: '',
                            description: '',
                            requirements: [],
                            status: 'open',
                            recruiterId: '',
                            recruiterName: '',
                            applicationsCount: 0,
                          }
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                      aria-label={`Remove ${saved.jobTitle} from saved`}
                    >
                      <Trash2 className="w-4 h-4" />
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}

          {savedGlobalJobs.map((job) => (
            <div
              key={job.id}
              className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <h2 className="font-display text-lg font-semibold text-slate-900">{job.title}</h2>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <span className="font-medium text-slate-700">{job.companyName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{job.country}</span>
                  <span aria-hidden="true">·</span>
                  <span>{job.sector}</span>
                  <span aria-hidden="true">·</span>
                  <span>{job.sourceName}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <a
                  href={job.applyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
                >
                  Apply
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => onRemoveSavedGlobal(job)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                  aria-label={`Remove ${job.title} from saved`}
                >
                  <Trash2 className="w-4 h-4" />
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
