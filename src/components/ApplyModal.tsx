import { FormEvent, useState } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { FIELD_LIMITS, formatSalaryRange } from '../lib/validation';
import { submitApplication } from '../services/openhireService';
import { Job } from '../types';

interface ApplyModalProps {
  job: Job;
  onClose: () => void;
  onSubmitted: () => void;
}

export function ApplyModal({ job, onClose, onSubmitted }: ApplyModalProps) {
  const { user, profile } = useAuth();
  const [candidateName, setCandidateName] = useState(
    profile?.displayName || user?.displayName || ''
  );
  const [candidateHeadline, setCandidateHeadline] = useState(profile?.headline || '');
  const [yearsExperience, setYearsExperience] = useState('4');
  const [portfolioUrl, setPortfolioUrl] = useState(profile?.portfolioUrl || '');
  const [coverNote, setCoverNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setSubmitting(true);
    try {
      await submitApplication(job, user.uid, {
        candidateName,
        candidateHeadline,
        coverNote,
        portfolioUrl,
        yearsExperience: Number(yearsExperience),
      });
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="apply-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1 min-w-0">
            <h2 id="apply-modal-title" className="font-display text-xl font-semibold text-slate-900">
              Apply for {job.title}
            </h2>
            <p className="text-xs text-slate-500">
              {job.companyName} · {job.location} · {formatSalaryRange(job.salaryMin, job.salaryMax, job.currency)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
            aria-label="Close application modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="apply-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Full Name
              </label>
              <input
                id="apply-name"
                type="text"
                required
                minLength={FIELD_LIMITS.displayNameMin}
                maxLength={FIELD_LIMITS.displayNameMax}
                value={candidateName}
                onChange={(e) => setCandidateName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label htmlFor="apply-years" className="block text-xs font-medium text-slate-700 mb-1.5">
                Years of Experience
              </label>
              <input
                id="apply-years"
                type="number"
                min={0}
                max={FIELD_LIMITS.yearsExpMax}
                required
                value={yearsExperience}
                onChange={(e) => setYearsExperience(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="apply-headline" className="block text-xs font-medium text-slate-700 mb-1.5">
              Professional Headline
            </label>
            <input
              id="apply-headline"
              type="text"
              required
              minLength={FIELD_LIMITS.headlineMin}
              maxLength={FIELD_LIMITS.headlineMax}
              placeholder="e.g. Senior Frontend Engineer · React & Distributed Systems"
              value={candidateHeadline}
              onChange={(e) => setCandidateHeadline(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div>
            <label htmlFor="apply-portfolio" className="block text-xs font-medium text-slate-700 mb-1.5">
              Portfolio, GitHub, or LinkedIn URL (optional)
            </label>
            <input
              id="apply-portfolio"
              type="url"
              maxLength={FIELD_LIMITS.portfolioUrlMax}
              placeholder="https://..."
              value={portfolioUrl}
              onChange={(e) => setPortfolioUrl(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="apply-cover" className="block text-xs font-medium text-slate-700">
                Cover Note &amp; Relevant Experience
              </label>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {coverNote.length}/{FIELD_LIMITS.coverNoteMax}
              </span>
            </div>
            <textarea
              id="apply-cover"
              rows={5}
              required
              minLength={FIELD_LIMITS.coverNoteMin}
              maxLength={FIELD_LIMITS.coverNoteMax}
              placeholder="Share why this role aligns with your background and highlight 1–2 relevant projects."
              value={coverNote}
              onChange={(e) => setCoverNote(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8] leading-relaxed"
            />
          </div>

          {error && (
            <div className="px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Submit Application'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
