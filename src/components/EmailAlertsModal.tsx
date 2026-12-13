import { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Mail, Send, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  AlertDispatchItem,
  fetchMyAlertStatus,
  sendTestJobAlert,
  updateMyAlertPreferences,
} from '../services/alertClient';
import { GlobalSector } from '../types';

interface EmailAlertsModalProps {
  availableCountries: string[];
  onClose: () => void;
}

const SECTORS: GlobalSector[] = [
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

export function EmailAlertsModal({ availableCountries, onClose }: EmailAlertsModalProps) {
  const { user, openAuthModal, resendVerificationEmail, refreshAuthUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [selectedSectors, setSelectedSectors] = useState<string[]>([]);
  const [selectedCountries, setSelectedCountries] = useState<string[]>([]);
  const [email, setEmail] = useState(user?.email || '');
  const [transportConfigured, setTransportConfigured] = useState(false);
  const [transportLabel, setTransportLabel] = useState('');
  const [dispatches, setDispatches] = useState<AlertDispatchItem[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !user.emailVerified) {
      setLoading(false);
      return;
    }
    let mounted = true;
    setLoading(true);
    fetchMyAlertStatus(user)
      .then((res) => {
        if (!mounted) return;
        setEnabled(res.subscription.enabled);
        setSelectedSectors(res.subscription.sectors || []);
        setSelectedCountries(res.subscription.countries || []);
        setEmail(res.subscription.email);
        setTransportConfigured(res.transportConfigured);
        setTransportLabel(res.transportLabel);
        setDispatches(res.dispatches || []);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : 'Unable to load alert settings.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [user]);

  const toggleItem = (list: string[], value: string): string[] => {
    if (list.includes(value)) return list.filter((i) => i !== value);
    if (list.length >= 12) return list;
    return [...list, value];
  };

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await updateMyAlertPreferences(user, {
        enabled,
        sectors: selectedSectors,
        countries: selectedCountries,
      });
      setDispatches(res.dispatches);
      setFeedback('Email alert preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save preferences.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!user) return;
    setTesting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await sendTestJobAlert(user);
      setDispatches((prev) => [res.dispatch, ...prev].slice(0, 15));
      setTransportConfigured(res.transportConfigured);
      setTransportLabel(res.transportLabel);
      if (res.dispatch.status === 'sent') {
        setFeedback(`Test job alert email sent to ${email}.`);
      } else if (res.dispatch.status === 'failed') {
        setError(`Email delivery failed: ${res.dispatch.detail}`);
      } else {
        setFeedback(res.dispatch.detail);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to trigger test email.');
    } finally {
      setTesting(false);
    }
  };

  const countryChoices = availableCountries.slice(0, 18);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="alerts-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <h2 id="alerts-modal-title" className="font-display text-xl font-semibold text-slate-900">
              Job Vacancy Email Alerts
            </h2>
            <p className="text-xs text-slate-500">
              Registered members automatically receive emails when matching vacancies are posted or retrieved.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
            aria-label="Close email alerts modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!user ? (
          <div className="py-8 text-center space-y-4">
            <div className="mx-auto w-11 h-11 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600">
              <Bell className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <p className="text-sm font-medium text-slate-900">Sign in to activate email alerts</p>
              <p className="text-xs text-slate-600">
                Sign in with Google or email so OpenHire can verify your address and deliver vacancy notifications automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                openAuthModal();
              }}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
            >
              Sign in
            </button>
          </div>
        ) : !user.emailVerified ? (
          <div className="py-8 text-center space-y-4">
            <div className="mx-auto w-11 h-11 rounded-lg bg-amber-50 flex items-center justify-center text-amber-700">
              <Mail className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <p className="text-sm font-medium text-slate-900">Verify your email address</p>
              <p className="text-xs text-slate-600">
                Click the verification link sent to <strong>{user.email}</strong> to activate automatic job vacancy alerts.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={verifying}
                onClick={async () => {
                  setVerifying(true);
                  try {
                    await resendVerificationEmail();
                    setFeedback(`Verification email re-sent to ${user.email}.`);
                  } finally {
                    setVerifying(false);
                  }
                }}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Resend Verification
              </button>
              <button
                type="button"
                disabled={verifying}
                onClick={async () => {
                  setVerifying(true);
                  try {
                    const ok = await refreshAuthUser();
                    if (!ok) {
                      setError('Email is not verified yet. Open the link in your inbox first.');
                    }
                  } finally {
                    setVerifying(false);
                  }
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
              >
                I&apos;ve Verified — Refresh
              </button>
            </div>
          </div>
        ) : loading ? (
          <div className="py-8 space-y-3 animate-pulse">
            <div className="h-5 w-1/2 bg-slate-200 rounded" />
            <div className="h-20 w-full bg-slate-100 rounded" />
          </div>
        ) : (
          <div className="space-y-5">
            {/* Recipient & Enable Switch */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-[#FAFBFD] border border-slate-200 rounded-lg">
              <div className="flex items-center gap-3 min-w-0">
                <Mail className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{email}</p>
                  <p className="text-xs text-slate-500">
                    Mail delivery: {transportConfigured ? transportLabel : 'Pending SMTP / Resend secret setup'}
                  </p>
                </div>
              </div>

              <div className="inline-flex p-1 bg-slate-200/70 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setEnabled(true)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    enabled ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Active
                </button>
                <button
                  type="button"
                  onClick={() => setEnabled(false)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    !enabled ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Paused
                </button>
              </div>
            </div>

            {!transportConfigured && (
              <div className="p-3.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg leading-relaxed">
                To send live outbound emails, add <span className="font-mono">RESEND_API_KEY</span> or{' '}
                <span className="font-mono">SMTP_HOST</span>, <span className="font-mono">SMTP_USER</span>,{' '}
                <span className="font-mono">SMTP_PASS</span> in AI Studio <strong>Secrets</strong>. Matching dispatches are tracked below.
              </div>
            )}

            {/* Sector Selection */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">
                  Sectors ({selectedSectors.length === 0 ? 'All sectors' : `${selectedSectors.length} selected`})
                </span>
                {selectedSectors.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedSectors([])}
                    className="text-xs text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    Reset to All
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SECTORS.map((sec) => {
                  const active = selectedSectors.includes(sec);
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setSelectedSectors((prev) => toggleItem(prev, sec))}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
                      }`}
                    >
                      {sec}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Country Selection */}
            {countryChoices.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700">
                    Countries ({selectedCountries.length === 0 ? 'All countries' : `${selectedCountries.length} selected`})
                  </span>
                  {selectedCountries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedCountries([])}
                      className="text-xs text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Reset to All
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {countryChoices.map((c) => {
                    const active = selectedCountries.includes(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setSelectedCountries((prev) => toggleItem(prev, c))}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {error && (
              <div className="px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                {error}
              </div>
            )}

            {feedback && (
              <div className="flex items-center gap-2 px-3.5 py-2.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{feedback}</span>
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={testing}
                onClick={() => void handleTest()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 text-[#1D4ED8]" />
                {testing ? 'Sending...' : 'Send Test Alert'}
              </button>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Preferences'}
                </button>
              </div>
            </div>

            {/* Dispatch History */}
            <div className="space-y-2 pt-2 border-t border-slate-200">
              <h3 className="text-xs font-medium text-slate-500">Your Recent Alert Dispatches</h3>
              {dispatches.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No email dispatches recorded yet. Use &ldquo;Send Test Alert&rdquo; or wait for the next live vacancy match.
                </p>
              ) : (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-44 overflow-y-auto">
                  {dispatches.map((d) => (
                    <div key={d.id} className="px-3.5 py-2.5 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900 truncate">{d.subject}</span>
                        <span
                          className={`font-mono shrink-0 ${
                            d.status === 'sent'
                              ? 'text-emerald-700'
                              : d.status === 'failed'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {d.status === 'sent'
                            ? 'Sent'
                            : d.status === 'failed'
                            ? 'Failed'
                            : 'Queued'}
                        </span>
                      </div>
                      <p className="text-slate-500 truncate">{d.detail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
