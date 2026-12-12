import { useState } from 'react';
import { ExternalLink, FileText } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { Application } from '../types';
import { StageIndicator } from './StageIndicator';

interface MyApplicationsViewProps {
  applications: Application[];
  loading: boolean;
  onWithdraw: (applicationId: string) => Promise<void>;
  onBrowseRoles: () => void;
}

function formatDate(timestamp?: { toDate?: () => Date }): string {
  if (!timestamp?.toDate) return 'Just now';
  return timestamp.toDate().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

const TERMINAL_STAGES = new Set(['hired', 'rejected', 'withdrawn']);

export function MyApplicationsView({
  applications,
  loading,
  onWithdraw,
  onBrowseRoles,
}: MyApplicationsViewProps) {
  const { user, signInWithGoogle } = useAuth();
  const [confirmWithdrawId, setConfirmWithdrawId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
        <div className="mx-auto w-11 h-11 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600">
          <FileText className="w-5 h-5" />
        </div>
        <div className="space-y-1.5 max-w-md mx-auto">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Track your active applications
          </h2>
          <p className="text-sm text-slate-600">
            Sign in with your Google account to view real-time interview stages, hiring notes, and application history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void signInWithGoogle()}
          className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">My Applications</h1>
          <p className="text-sm text-slate-600 mt-1">
            Monitor review progress and hiring team feedback across every role you applied to.
          </p>
        </div>
        <button
          type="button"
          onClick={onBrowseRoles}
          className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Explore More Roles
        </button>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {[0, 1, 2].map((i) => (
            <div key={i} className="p-6 space-y-2 animate-pulse">
              <div className="h-4 w-1/3 bg-slate-200 rounded" />
              <div className="h-3 w-1/4 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : applications.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
          <div className="mx-auto w-11 h-11 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600">
            <FileText className="w-5 h-5" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              No applications submitted yet
            </h2>
            <p className="text-sm text-slate-600">
              When you apply to a role on OpenHire, your submission and status updates will appear here.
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
          {applications.map((app) => {
            const isTerminal = TERMINAL_STAGES.has(app.stage);
            const isConfirming = confirmWithdrawId === app.id;
            return (
              <div key={app.id} className="p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <h2 className="font-display text-lg font-semibold text-slate-900">
                      {app.jobTitle}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{app.companyName}</span>
                      <span aria-hidden="true">·</span>
                      <span>Submitted {formatDate(app.createdAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{app.yearsExperience} yrs exp</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <StageIndicator stage={app.stage} />
                  </div>
                </div>

                <div className="space-y-2 text-sm text-slate-700">
                  <p className="leading-relaxed whitespace-pre-line">{app.coverNote}</p>
                  {app.portfolioUrl && (
                    <a
                      href={app.portfolioUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] hover:underline"
                    >
                      Submitted Portfolio
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                {app.recruiterNotes && (
                  <div className="p-3.5 bg-[#FAFBFD] border border-slate-200 rounded-lg space-y-1">
                    <p className="text-xs font-medium text-slate-500">Hiring Team Feedback</p>
                    <p className="text-sm text-slate-800 whitespace-pre-line">{app.recruiterNotes}</p>
                  </div>
                )}

                {!isTerminal && (
                  <div className="flex items-center justify-end pt-2 border-t border-slate-100">
                    {isConfirming ? (
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs text-slate-600">Withdraw this application?</span>
                        <button
                          type="button"
                          onClick={() => setConfirmWithdrawId(null)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          Keep Active
                        </button>
                        <button
                          type="button"
                          disabled={busyId === app.id}
                          onClick={async () => {
                            setBusyId(app.id);
                            try {
                              await onWithdraw(app.id);
                              setConfirmWithdrawId(null);
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                        >
                          {busyId === app.id ? 'Withdrawing...' : 'Confirm Withdraw'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmWithdrawId(app.id)}
                        className="text-xs font-medium text-slate-600 hover:text-red-700 transition-colors cursor-pointer"
                      >
                        Withdraw Application
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
