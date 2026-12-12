import { FormEvent, useMemo, useState } from 'react';
import { ExternalLink, Lock, Plus, Trash2, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  CURRENCIES,
  DEPARTMENTS,
  EMPLOYMENT_TYPES,
  EXPERIENCE_LEVELS,
  FIELD_LIMITS,
  formatSalaryRange,
  WORK_MODES,
} from '../lib/validation';
import { notifyDirectJobPosted } from '../services/alertClient';
import {
  createJob,
  JobFormInput,
  updateApplicationStage,
  updateJob,
} from '../services/openhireService';
import {
  Application,
  ApplicationStage,
  CurrencyCode,
  Department,
  EmploymentType,
  ExperienceLevel,
  Job,
  WorkMode,
} from '../types';
import { JobStatusIndicator, StageIndicator } from './StageIndicator';

interface HiringStudioViewProps {
  myJobs: Job[];
  incomingApplications: Application[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

type StudioSubTab = 'pipeline' | 'postings' | 'create';

const EMPTY_JOB_FORM: JobFormInput = {
  title: '',
  companyName: '',
  department: 'Engineering',
  location: '',
  workMode: 'hybrid',
  employmentType: 'full-time',
  experienceLevel: 'mid',
  salaryMin: 120000,
  salaryMax: 160000,
  currency: 'USD',
  summary: '',
  description: '',
  requirements: [''],
  status: 'open',
};

const RECRUITER_STAGES: Exclude<ApplicationStage, 'withdrawn'>[] = [
  'submitted',
  'reviewing',
  'interview',
  'offer',
  'hired',
  'rejected',
];

const TERMINAL_APP_STAGES = new Set<ApplicationStage>(['hired', 'rejected', 'withdrawn']);

export function HiringStudioView({
  myJobs,
  incomingApplications,
  loading,
  onRefresh,
}: HiringStudioViewProps) {
  const { user, profile, signInWithGoogle } = useAuth();
  const [subTab, setSubTab] = useState<StudioSubTab>('pipeline');

  // Job creation / editing state
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const [jobForm, setJobForm] = useState<JobFormInput>({
    ...EMPTY_JOB_FORM,
    companyName: profile?.companyName || '',
  });
  const [savingJob, setSavingJob] = useState(false);
  const [jobFormError, setJobFormError] = useState<string | null>(null);
  const [confirmCloseJobId, setConfirmCloseJobId] = useState<string | null>(null);

  // Pipeline filtering & review state
  const [jobFilterId, setJobFilterId] = useState<string>('all');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [reviewStage, setReviewStage] = useState<Exclude<ApplicationStage, 'withdrawn'>>('reviewing');
  const [reviewNotes, setReviewNotes] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [reviewMessage, setReviewMessage] = useState<string | null>(null);
  const [candidateImgFailed, setCandidateImgFailed] = useState(false);

  const metrics = useMemo(() => {
    const activeRoles = myJobs.filter((j) => j.status === 'open').length;
    const totalApplicants = incomingApplications.length;
    const interviewing = incomingApplications.filter((a) => a.stage === 'interview').length;
    const offers = incomingApplications.filter((a) => a.stage === 'offer' || a.stage === 'hired').length;
    return { activeRoles, totalApplicants, interviewing, offers };
  }, [myJobs, incomingApplications]);

  const filteredApplications = useMemo(() => {
    return incomingApplications.filter((app) => {
      if (jobFilterId !== 'all' && app.jobId !== jobFilterId) return false;
      if (stageFilter !== 'all' && app.stage !== stageFilter) return false;
      return true;
    });
  }, [incomingApplications, jobFilterId, stageFilter]);

  const activeApplication = useMemo(() => {
    if (filteredApplications.length === 0) return null;
    return filteredApplications.find((a) => a.id === selectedAppId) || filteredApplications[0];
  }, [filteredApplications, selectedAppId]);

  const selectApplicationForReview = (app: Application) => {
    setSelectedAppId(app.id);
    if (app.stage !== 'withdrawn') {
      setReviewStage(app.stage);
    }
    setReviewNotes(app.recruiterNotes || '');
    setReviewMessage(null);
  };

  if (!user) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
        <div className="mx-auto w-11 h-11 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600">
          <Users className="w-5 h-5" />
        </div>
        <div className="space-y-1.5 max-w-md mx-auto">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            OpenHire Hiring Studio
          </h2>
          <p className="text-sm text-slate-600">
            Sign in with your Google account to publish roles, manage openings, and advance candidates through structured interview stages.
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

  const startNewRole = () => {
    setEditingJobId(null);
    setJobForm({
      ...EMPTY_JOB_FORM,
      companyName: profile?.companyName || '',
      location: profile?.location || '',
    });
    setJobFormError(null);
    setSubTab('create');
  };

  const startEditRole = (job: Job) => {
    setEditingJobId(job.id);
    setJobForm({
      title: job.title,
      companyName: job.companyName,
      department: job.department,
      location: job.location,
      workMode: job.workMode,
      employmentType: job.employmentType,
      experienceLevel: job.experienceLevel,
      salaryMin: job.salaryMin,
      salaryMax: job.salaryMax,
      currency: job.currency,
      summary: job.summary,
      description: job.description,
      requirements: job.requirements.length > 0 ? job.requirements : [''],
      status: job.status === 'paused' ? 'paused' : 'open',
    });
    setJobFormError(null);
    setSubTab('create');
  };

  const handleSaveJob = async (e: FormEvent) => {
    e.preventDefault();
    setJobFormError(null);
    setSavingJob(true);
    try {
      const recruiterName = profile?.displayName || user.displayName || 'Hiring Lead';
      if (editingJobId) {
        await updateJob(editingJobId, recruiterName, jobForm);
      } else {
        const newJobId = await createJob(user.uid, recruiterName, jobForm);
        if (jobForm.status === 'open') {
          const sectorMap: Record<Department, import('../types').GlobalSector> = {
            Engineering: 'Tech & Engineering',
            Design: 'Design',
            Product: 'Product',
            Data: 'Data & Analytics',
            Operations: 'Operations & HR',
            Marketing: 'Marketing & Sales',
            Finance: 'Finance & Legal',
          };
          void notifyDirectJobPosted(user, {
            id: newJobId,
            title: jobForm.title,
            companyName: jobForm.companyName,
            sector: sectorMap[jobForm.department],
            country: jobForm.location,
            location: jobForm.location,
            summary: jobForm.summary,
            salaryLabel: formatSalaryRange(jobForm.salaryMin, jobForm.salaryMax, jobForm.currency),
          });
        }
      }
      await onRefresh();
      setEditingJobId(null);
      setSubTab('postings');
    } catch (err) {
      setJobFormError(err instanceof Error ? err.message : 'Unable to save role.');
    } finally {
      setSavingJob(false);
    }
  };

  const handleSaveReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeApplication) return;
    setSavingReview(true);
    setReviewMessage(null);
    try {
      await updateApplicationStage(activeApplication.id, reviewStage, reviewNotes);
      await onRefresh();
      setReviewMessage('Candidate stage and evaluation notes saved.');
    } catch (err) {
      setReviewMessage(err instanceof Error ? err.message : 'Could not update candidate stage.');
    } finally {
      setSavingReview(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">Hiring Studio</h1>
          <p className="text-sm text-slate-600 mt-1">
            Publish open positions, review applicants, and track decisions in one workspace.
          </p>
        </div>
        <button
          type="button"
          onClick={startNewRole}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Post New Role
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 divide-x divide-slate-200 overflow-hidden">
        <div className="px-6 py-4">
          <p className="text-xs text-slate-500">Open Postings</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : metrics.activeRoles}
          </p>
        </div>
        <div className="px-6 py-4">
          <p className="text-xs text-slate-500">Total Applicants</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : metrics.totalApplicants}
          </p>
        </div>
        <div className="px-6 py-4">
          <p className="text-xs text-slate-500">In Interview</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : metrics.interviewing}
          </p>
        </div>
        <div className="px-6 py-4">
          <p className="text-xs text-slate-500">Offers &amp; Hired</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {loading ? '—' : metrics.offers}
          </p>
        </div>
      </div>

      {/* Sub-navigation Segmented Control */}
      <div className="inline-flex p-1 bg-slate-100 rounded-lg">
        <button
          type="button"
          onClick={() => setSubTab('pipeline')}
          className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            subTab === 'pipeline'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Candidate Pipeline ({incomingApplications.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('postings')}
          className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            subTab === 'postings'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Role Postings ({myJobs.length})
        </button>
        <button
          type="button"
          onClick={() => {
            if (subTab !== 'create') startNewRole();
          }}
          className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            subTab === 'create'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {editingJobId ? 'Edit Role' : 'Post New Role'}
        </button>
      </div>

      {/* Sub-view 1: Candidate Pipeline */}
      {subTab === 'pipeline' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={jobFilterId}
              onChange={(e) => setJobFilterId(e.target.value)}
              aria-label="Filter applicants by role"
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            >
              <option value="all">All Roles ({myJobs.length})</option>
              {myJobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </select>

            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              aria-label="Filter applicants by stage"
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            >
              <option value="all">All Stages</option>
              {RECRUITER_STAGES.map((st) => (
                <option key={st} value={st} className="capitalize">
                  {st}
                </option>
              ))}
              <option value="withdrawn">withdrawn</option>
            </select>
          </div>

          {filteredApplications.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                No candidates in this view
              </h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                {myJobs.length === 0
                  ? 'Publish your first open role to begin receiving structured applications.'
                  : 'Incoming candidate submissions for your published roles will appear here.'}
              </p>
              {myJobs.length === 0 && (
                <button
                  type="button"
                  onClick={startNewRole}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                >
                  Post First Role
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
                {filteredApplications.map((app) => {
                  const isSelected = activeApplication?.id === app.id;
                  return (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => selectApplicationForReview(app)}
                      className={`w-full text-left p-5 transition-colors cursor-pointer block ${
                        isSelected ? 'bg-[#F4F7FF]' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {app.candidateName}
                          </p>
                          <p className="text-xs text-slate-600 truncate">{app.candidateHeadline}</p>
                        </div>
                        <StageIndicator stage={app.stage} />
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="truncate">{app.jobTitle}</span>
                        <span className="font-mono tabular-nums shrink-0">
                          {app.yearsExperience} yrs
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeApplication && (
                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
                  <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200">
                    <div className="flex items-center gap-3.5 min-w-0">
                      {!candidateImgFailed ? (
                        <img
                          src="/src/assets/images/avatar_candidate_eng_1797069873242.jpg"
                          alt={`${activeApplication.candidateName} portrait`}
                          referrerPolicy="no-referrer"
                          onError={() => setCandidateImgFailed(true)}
                          className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-sm font-semibold text-slate-700 shrink-0">
                          {activeApplication.candidateName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <h2 className="font-display text-xl font-semibold text-slate-900 truncate">
                          {activeApplication.candidateName}
                        </h2>
                        <p className="text-sm text-slate-600 truncate">
                          {activeApplication.candidateHeadline}
                        </p>
                        <p className="text-xs text-slate-500">
                          Applying for {activeApplication.jobTitle} ·{' '}
                          <span className="font-mono tabular-nums">
                            {activeApplication.yearsExperience} yrs experience
                          </span>
                        </p>
                      </div>
                    </div>
                    <StageIndicator stage={activeApplication.stage} />
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-medium text-slate-500">Candidate Cover Note</h3>
                    <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                      {activeApplication.coverNote}
                    </p>
                    {activeApplication.portfolioUrl && (
                      <a
                        href={activeApplication.portfolioUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] hover:underline pt-1"
                      >
                        Open Portfolio / Link
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>

                  {TERMINAL_APP_STAGES.has(activeApplication.stage) ? (
                    <div className="p-4 bg-[#FAFBFD] border border-slate-200 rounded-lg flex items-start gap-2.5 text-xs text-slate-600">
                      <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium text-slate-800">
                          Finalized Stage ({activeApplication.stage})
                        </p>
                        <p className="mt-0.5">
                          This application is in a terminal state and can no longer be modified.
                        </p>
                        {activeApplication.recruiterNotes && (
                          <p className="mt-2 text-slate-700">
                            Notes: {activeApplication.recruiterNotes}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => void handleSaveReview(e)}
                      className="space-y-4 pt-4 border-t border-slate-200"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="pipeline-stage-select"
                            className="block text-xs font-medium text-slate-700 mb-1.5"
                          >
                            Pipeline Stage
                          </label>
                          <select
                            id="pipeline-stage-select"
                            value={
                              activeApplication.id === selectedAppId
                                ? reviewStage
                                : activeApplication.stage === 'withdrawn'
                                ? 'submitted'
                                : activeApplication.stage
                            }
                            onChange={(e) => {
                              setSelectedAppId(activeApplication.id);
                              setReviewStage(e.target.value as Exclude<ApplicationStage, 'withdrawn'>);
                            }}
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8] capitalize"
                          >
                            {RECRUITER_STAGES.map((st) => (
                              <option key={st} value={st} className="capitalize">
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            htmlFor="pipeline-notes"
                            className="block text-xs font-medium text-slate-700"
                          >
                            Evaluation &amp; Candidate Notes
                          </label>
                          <span className="text-xs text-slate-400 font-mono tabular-nums">
                            {(activeApplication.id === selectedAppId
                              ? reviewNotes
                              : activeApplication.recruiterNotes
                            ).length}
                            /{FIELD_LIMITS.recruiterNotesMax}
                          </span>
                        </div>
                        <textarea
                          id="pipeline-notes"
                          rows={3}
                          maxLength={FIELD_LIMITS.recruiterNotesMax}
                          placeholder="Add structured interview feedback or next-step details..."
                          value={
                            activeApplication.id === selectedAppId
                              ? reviewNotes
                              : activeApplication.recruiterNotes
                          }
                          onChange={(e) => {
                            if (activeApplication.id !== selectedAppId) {
                              setSelectedAppId(activeApplication.id);
                              setReviewStage(
                                activeApplication.stage === 'withdrawn'
                                  ? 'submitted'
                                  : activeApplication.stage
                              );
                            }
                            setReviewNotes(e.target.value);
                          }}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                        />
                      </div>

                      {reviewMessage && (
                        <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                          {reviewMessage}
                        </p>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={savingReview}
                          className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          {savingReview ? 'Saving Decision...' : 'Update Stage & Notes'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Sub-view 2: Role Postings Table */}
      {subTab === 'postings' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {myJobs.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                No role postings yet
              </h2>
              <p className="text-sm text-slate-600">
                Create your first role posting to start accepting applications.
              </p>
              <button
                type="button"
                onClick={startNewRole}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
              >
                Post First Role
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#FAFBFD] text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Role Title</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Compensation</th>
                    <th className="py-3 px-4 text-right">Applicants</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {myJobs.map((job) => {
                    const isClosed = job.status === 'closed';
                    const isConfirmingClose = confirmCloseJobId === job.id;
                    return (
                      <tr key={job.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-slate-900">{job.title}</div>
                          <div className="text-xs text-slate-500">
                            {job.companyName} · {job.location}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">{job.department}</td>
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                          {formatSalaryRange(job.salaryMin, job.salaryMax, job.currency)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-slate-900 tabular-nums">
                          {job.applicationsCount}
                        </td>
                        <td className="py-3.5 px-4">
                          <JobStatusIndicator status={job.status} />
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {isClosed ? (
                            <span className="text-xs text-slate-400">Locked</span>
                          ) : isConfirmingClose ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmCloseJobId(null)}
                                className="px-2.5 py-1 text-xs text-slate-600 border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await updateJob(job.id, job.recruiterName, { status: 'closed' });
                                  setConfirmCloseJobId(null);
                                  await onRefresh();
                                }}
                                className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 cursor-pointer"
                              >
                                Confirm Close
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => startEditRole(job)}
                                className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await updateJob(job.id, job.recruiterName, {
                                    status: job.status === 'open' ? 'paused' : 'open',
                                  });
                                  await onRefresh();
                                }}
                                className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                              >
                                {job.status === 'open' ? 'Pause' : 'Reopen'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmCloseJobId(job.id)}
                                className="px-2.5 py-1 text-xs font-medium text-red-700 border border-red-200 rounded-md hover:bg-red-50 cursor-pointer"
                              >
                                Close
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Sub-view 3: Create / Edit Role Form */}
      {subTab === 'create' && (
        <form
          onSubmit={(e) => void handleSaveJob(e)}
          className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6 max-w-4xl"
        >
          <div className="border-b border-slate-100 pb-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900">
                {editingJobId ? 'Edit Role Details' : 'Publish a New Role'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                All fields are validated and persisted directly to OpenHire Firestore.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingJobId(null);
                setSubTab('postings');
              }}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Back to Postings
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="job-title" className="block text-xs font-medium text-slate-700 mb-1.5">
                Role Title
              </label>
              <input
                id="job-title"
                type="text"
                required
                minLength={FIELD_LIMITS.jobTitleMin}
                maxLength={FIELD_LIMITS.jobTitleMax}
                placeholder="e.g. Senior Backend Engineer"
                value={jobForm.title}
                onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label htmlFor="job-company" className="block text-xs font-medium text-slate-700 mb-1.5">
                Company / Organization
              </label>
              <input
                id="job-company"
                type="text"
                required
                minLength={FIELD_LIMITS.companyNameMin}
                maxLength={FIELD_LIMITS.companyNameMax}
                placeholder="e.g. Acme Systems"
                value={jobForm.companyName}
                onChange={(e) => setJobForm({ ...jobForm, companyName: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label htmlFor="job-dept" className="block text-xs font-medium text-slate-700 mb-1.5">
                Department
              </label>
              <select
                id="job-dept"
                value={jobForm.department}
                onChange={(e) => setJobForm({ ...jobForm, department: e.target.value as Department })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="job-workmode" className="block text-xs font-medium text-slate-700 mb-1.5">
                Work Mode
              </label>
              <select
                id="job-workmode"
                value={jobForm.workMode}
                onChange={(e) => setJobForm({ ...jobForm, workMode: e.target.value as WorkMode })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8] capitalize"
              >
                {WORK_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="job-type" className="block text-xs font-medium text-slate-700 mb-1.5">
                Employment Type
              </label>
              <select
                id="job-type"
                value={jobForm.employmentType}
                onChange={(e) =>
                  setJobForm({ ...jobForm, employmentType: e.target.value as EmploymentType })
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8] capitalize"
              >
                {EMPLOYMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="job-level" className="block text-xs font-medium text-slate-700 mb-1.5">
                Level
              </label>
              <select
                id="job-level"
                value={jobForm.experienceLevel}
                onChange={(e) =>
                  setJobForm({ ...jobForm, experienceLevel: e.target.value as ExperienceLevel })
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8] capitalize"
              >
                {EXPERIENCE_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="job-location" className="block text-xs font-medium text-slate-700 mb-1.5">
                Location
              </label>
              <input
                id="job-location"
                type="text"
                required
                minLength={FIELD_LIMITS.locationMin}
                maxLength={FIELD_LIMITS.locationMax}
                placeholder="e.g. San Francisco, CA or Remote (EU)"
                value={jobForm.location}
                onChange={(e) => setJobForm({ ...jobForm, location: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label htmlFor="job-salmin" className="block text-xs font-medium text-slate-700 mb-1.5">
                Salary Min
              </label>
              <input
                id="job-salmin"
                type="number"
                min={0}
                max={FIELD_LIMITS.salaryMinCap}
                required
                value={jobForm.salaryMin}
                onChange={(e) => setJobForm({ ...jobForm, salaryMin: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div className="flex gap-2">
              <div className="flex-1">
                <label htmlFor="job-salmax" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Salary Max
                </label>
                <input
                  id="job-salmax"
                  type="number"
                  min={jobForm.salaryMin}
                  max={FIELD_LIMITS.salaryMaxCap}
                  required
                  value={jobForm.salaryMax}
                  onChange={(e) => setJobForm({ ...jobForm, salaryMax: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <div className="w-24">
                <label htmlFor="job-currency" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Currency
                </label>
                <select
                  id="job-currency"
                  value={jobForm.currency}
                  onChange={(e) =>
                    setJobForm({ ...jobForm, currency: e.target.value as CurrencyCode })
                  }
                  className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-[#1D4ED8]"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="job-summary" className="block text-xs font-medium text-slate-700">
                Role Summary
              </label>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {jobForm.summary.length}/{FIELD_LIMITS.summaryMax}
              </span>
            </div>
            <textarea
              id="job-summary"
              rows={2}
              required
              minLength={FIELD_LIMITS.summaryMin}
              maxLength={FIELD_LIMITS.summaryMax}
              placeholder="Concise 1–2 sentence overview shown at the top of the role card."
              value={jobForm.summary}
              onChange={(e) => setJobForm({ ...jobForm, summary: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="job-desc" className="block text-xs font-medium text-slate-700">
                Full Description
              </label>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {jobForm.description.length}/{FIELD_LIMITS.descriptionMax}
              </span>
            </div>
            <textarea
              id="job-desc"
              rows={5}
              required
              minLength={FIELD_LIMITS.descriptionMin}
              maxLength={FIELD_LIMITS.descriptionMax}
              placeholder="Detail team context, core responsibilities, and technical or domain scope."
              value={jobForm.description}
              onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">
                Key Requirements ({jobForm.requirements.length}/{FIELD_LIMITS.requirementsMaxCount})
              </span>
              {jobForm.requirements.length < FIELD_LIMITS.requirementsMaxCount && (
                <button
                  type="button"
                  onClick={() =>
                    setJobForm({ ...jobForm, requirements: [...jobForm.requirements, ''] })
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Requirement
                </button>
              )}
            </div>

            <div className="space-y-2">
              {jobForm.requirements.map((req, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    required={idx === 0}
                    maxLength={FIELD_LIMITS.requirementMax}
                    placeholder={`Requirement ${idx + 1}`}
                    value={req}
                    onChange={(e) => {
                      const next = [...jobForm.requirements];
                      next[idx] = e.target.value;
                      setJobForm({ ...jobForm, requirements: next });
                    }}
                    className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  />
                  {jobForm.requirements.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setJobForm({
                          ...jobForm,
                          requirements: jobForm.requirements.filter((_, i) => i !== idx),
                        });
                      }}
                      className="p-2 text-slate-400 hover:text-red-700 cursor-pointer"
                      aria-label="Remove requirement"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-4">
            <label className="text-xs font-medium text-slate-700">Initial Visibility:</label>
            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setJobForm({ ...jobForm, status: 'open' })}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  jobForm.status === 'open'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Publish Open
              </button>
              <button
                type="button"
                onClick={() => setJobForm({ ...jobForm, status: 'paused' })}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  jobForm.status === 'paused'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Save Paused
              </button>
            </div>
          </div>

          {jobFormError && (
            <div className="px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {jobFormError}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setEditingJobId(null);
                setSubTab('postings');
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingJob}
              className="px-5 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {savingJob
                ? 'Saving...'
                : editingJobId
                ? 'Save Role Changes'
                : 'Publish Role'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
