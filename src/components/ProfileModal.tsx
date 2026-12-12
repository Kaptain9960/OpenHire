import { FormEvent, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { FIELD_LIMITS } from '../lib/validation';
import { WorkspaceMode } from '../types';

interface ProfileModalProps {
  onClose: () => void;
}

export function ProfileModal({ onClose }: ProfileModalProps) {
  const { profile, privateInfo, saveProfile } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [headline, setHeadline] = useState(profile?.headline || '');
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(
    profile?.workspaceMode || 'candidate'
  );
  const [companyName, setCompanyName] = useState(profile?.companyName || '');
  const [location, setLocation] = useState(profile?.location || '');
  const [portfolioUrl, setPortfolioUrl] = useState(profile?.portfolioUrl || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [skills, setSkills] = useState<string[]>(profile?.skills || []);
  const [skillDraft, setSkillDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleAddSkill = () => {
    const trimmed = skillDraft.trim().slice(0, FIELD_LIMITS.skillMaxLen);
    if (!trimmed) return;
    if (skills.length >= FIELD_LIMITS.skillsMaxCount) return;
    if (!skills.includes(trimmed)) {
      setSkills((prev) => [...prev, trimmed]);
    }
    setSkillDraft('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);
    setSaving(true);
    try {
      await saveProfile({
        displayName,
        headline,
        workspaceMode,
        companyName,
        location,
        portfolioUrl,
        bio,
        skills,
      });
      setSavedNotice(true);
      setTimeout(() => onClose(), 500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <h2 id="profile-modal-title" className="font-display text-xl font-semibold text-slate-900">
              Profile &amp; Preferences
            </h2>
            <p className="text-xs text-slate-500">
              Private account email: {privateInfo?.email || 'Verified Google Account'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
            aria-label="Close profile modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">Primary Workspace Mode</span>
            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setWorkspaceMode('candidate')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  workspaceMode === 'candidate'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Candidate
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceMode('hiring')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  workspaceMode === 'hiring'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Hiring Team
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Display Name
              </label>
              <input
                id="prof-name"
                type="text"
                required
                minLength={FIELD_LIMITS.displayNameMin}
                maxLength={FIELD_LIMITS.displayNameMax}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label htmlFor="prof-location" className="block text-xs font-medium text-slate-700 mb-1.5">
                Location
              </label>
              <input
                id="prof-location"
                type="text"
                maxLength={FIELD_LIMITS.locationMax}
                placeholder="e.g. London, UK or Remote"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-headline" className="block text-xs font-medium text-slate-700 mb-1.5">
                Headline
              </label>
              <input
                id="prof-headline"
                type="text"
                maxLength={FIELD_LIMITS.headlineMax}
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label htmlFor="prof-company" className="block text-xs font-medium text-slate-700 mb-1.5">
                Current Company / Team
              </label>
              <input
                id="prof-company"
                type="text"
                maxLength={FIELD_LIMITS.companyNameMax}
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prof-url" className="block text-xs font-medium text-slate-700 mb-1.5">
              Portfolio or Website URL
            </label>
            <input
              id="prof-url"
              type="url"
              maxLength={FIELD_LIMITS.portfolioUrlMax}
              placeholder="https://..."
              value={portfolioUrl}
              onChange={(e) => setPortfolioUrl(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div>
            <label htmlFor="prof-bio" className="block text-xs font-medium text-slate-700 mb-1.5">
              Short Bio
            </label>
            <textarea
              id="prof-bio"
              rows={3}
              maxLength={FIELD_LIMITS.bioMax}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Skills ({skills.length}/{FIELD_LIMITS.skillsMaxCount})
            </span>
            <div className="flex gap-2 mb-2">
              <input
                type="text"
                value={skillDraft}
                maxLength={FIELD_LIMITS.skillMaxLen}
                onChange={(e) => setSkillDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSkill();
                  }
                }}
                placeholder="Add a skill (e.g. TypeScript, Product Strategy)"
                className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
              <button
                type="button"
                onClick={handleAddSkill}
                disabled={skills.length >= FIELD_LIMITS.skillsMaxCount}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            </div>
            {skills.length > 0 && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {skills.map((skill) => (
                  <div key={skill} className="flex items-center justify-between px-3 py-1.5 text-sm">
                    <span className="text-slate-800">{skill}</span>
                    <button
                      type="button"
                      onClick={() => setSkills((prev) => prev.filter((s) => s !== skill))}
                      className="text-slate-400 hover:text-red-700 p-1 cursor-pointer"
                      aria-label={`Remove ${skill}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && (
            <div className="px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}
          {savedNotice && (
            <div className="px-3.5 py-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
              Profile updated.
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
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
