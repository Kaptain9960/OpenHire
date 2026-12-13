import { FormEvent, useState } from 'react';
import { ExternalLink, Mail, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { FIELD_LIMITS } from '../lib/validation';

type EmailMode = 'signin' | 'signup' | 'reset';

export function SignInModal({ onNotice }: { onNotice?: (msg: string) => void }) {
  const {
    authModalOpen,
    closeAuthModal,
    signInWithGoogle,
    signInWithGoogleRedirect,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    authError,
    popupBlockedInIframe,
    clearAuthError,
  } = useAuth();

  const [mode, setMode] = useState<EmailMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);

  if (!authModalOpen) return null;

  const isInIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  const handleGoogle = async () => {
    setLocalError(null);
    setLocalSuccess(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);
    clearAuthError();
    setBusy(true);

    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
      } else if (mode === 'signup') {
        const msg = await signUpWithEmail(displayName, email, password);
        if (onNotice) onNotice(msg);
      } else {
        await sendPasswordReset(email);
        setLocalSuccess(`Password reset email sent to ${email.trim()}.`);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const shownError = localError || authError;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signin-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full max-h-[92vh] overflow-y-auto p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <h2 id="signin-modal-title" className="font-display text-xl font-semibold text-slate-900">
              Sign in to OpenHire
            </h2>
            <p className="text-xs text-slate-500">
              Access job alerts, saved applications, and the Hiring Studio.
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
            aria-label="Close sign in dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleGoogle()}
          className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
          Continue with Google
        </button>

        {!isInIframe && shownError && shownError.toLowerCase().includes('pop-up') && (
          <button
            type="button"
            onClick={() => void signInWithGoogleRedirect()}
            className="w-full px-3 py-2 text-xs font-medium text-[#1D4ED8] bg-[#F4F7FF] border border-[#1D4ED8]/25 rounded-lg hover:bg-blue-50 cursor-pointer"
          >
            Try Google Redirect Sign-In Instead
          </button>
        )}

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-200" />
          <span className="shrink mx-3 text-xs text-slate-400">or with email</span>
          <div className="flex-grow border-t border-slate-200" />
        </div>

        <div className="grid grid-cols-3 p-1 bg-slate-100 rounded-lg text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setLocalError(null);
              setLocalSuccess(null);
            }}
            className={`py-1.5 rounded-md cursor-pointer ${
              mode === 'signin' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setLocalError(null);
              setLocalSuccess(null);
            }}
            className={`py-1.5 rounded-md cursor-pointer ${
              mode === 'signup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('reset');
              setLocalError(null);
              setLocalSuccess(null);
            }}
            className={`py-1.5 rounded-md cursor-pointer ${
              mode === 'reset' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Reset
          </button>
        </div>

        <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 mb-1">
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                minLength={FIELD_LIMITS.displayNameMin}
                maxLength={FIELD_LIMITS.displayNameMax}
                placeholder="e.g. Alex Rivera"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          {mode !== 'reset' && (
            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder="At least 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          )}

          {shownError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg space-y-2 leading-relaxed">
              <p>{shownError}</p>
              {popupBlockedInIframe && (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-medium text-[#1D4ED8] hover:underline"
                >
                  Open OpenHire in New Tab
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {localSuccess && (
            <div className="p-3 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg leading-relaxed">
              {localSuccess}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Mail className="w-4 h-4" />
            {busy
              ? 'Please wait...'
              : mode === 'signin'
              ? 'Sign in with Email'
              : mode === 'signup'
              ? 'Create Account'
              : 'Send Password Reset Email'}
          </button>
        </form>
      </div>
    </div>
  );
}
