import {
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
import { FormEvent, useState } from 'react';
import {
  auth,
  configureAuthPersistence,
  formatUserFriendlyError,
  googleProvider,
} from '../lib/firebase';
import { resolveLoginEmail } from '../lib/workforceService';

interface AdminLoginPageProps {
  externalError: string | null;
  onClearExternalError: () => void;
  onAuthComplete: () => Promise<void>;
  onGoHome: () => void;
  onGoEmployeePortal: () => void;
}

export function AdminLoginPage({
  externalError,
  onClearExternalError,
  onAuthComplete,
  onGoHome,
  onGoEmployeePortal,
}: AdminLoginPageProps) {
  const [adminId, setAdminId] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetMode, setResetMode] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    onClearExternalError();

    const cleanId = adminId.trim();
    if (!cleanId) {
      setError('Enter your Admin ID or verified admin email.');
      return;
    }

    if (resetMode) {
      setLoading(true);
      try {
        const email = await resolveLoginEmail(cleanId, 'admin');
        await sendPasswordResetEmail(auth, email);
        setNotice(`Password reset link sent to ${email}.`);
        setResetMode(false);
      } catch (err) {
        setError(formatUserFriendlyError(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!adminPassword) {
      setError('Enter your password.');
      return;
    }

    setLoading(true);
    try {
      await configureAuthPersistence(remember);
      const email = await resolveLoginEmail(cleanId, 'admin');
      await signInWithEmailAndPassword(auth, email, adminPassword);
      await onAuthComplete();
    } catch (err) {
      setError(formatUserFriendlyError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    onClearExternalError();
    setLoading(true);
    try {
      await configureAuthPersistence(remember);
      await signInWithPopup(auth, googleProvider);
      await onAuthComplete();
    } catch (err) {
      setError(formatUserFriendlyError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0f141b] flex flex-col">
      <header className="bg-[#131921] text-white border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#FF9900] text-[#131921] font-display font-extrabold text-lg flex items-center justify-center leading-none shrink-0">
              A
            </div>
            <div>
              <p className="font-display text-xl font-extrabold tracking-tight leading-none">
                AMAZON <span className="text-[#FF9900]">NOW</span>
                <span className="text-slate-400 font-sans font-medium text-xs ml-2">TMK6</span>
              </p>
              <p className="text-[11px] text-slate-300 leading-none mt-1">Admin Portal</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onGoHome}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Portals
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-md space-y-5">
          <section
            aria-labelledby="admin-login-heading"
            className="bg-white rounded-2xl overflow-hidden shadow-2xl border border-slate-200/20"
          >
            <div className="bg-[#232F3E] text-white px-6 py-6 border-b border-white/10">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-[#FF9900]/20 text-[#FF9900] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-6 h-6" aria-hidden="true" />
                </span>
                <div>
                  <h1 id="admin-login-heading" className="text-2xl font-bold leading-tight">
                    Admin Sign In
                  </h1>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Restricted to verified TMK6 administrators
                  </p>
                </div>
              </div>
            </div>

            <div className="p-6 space-y-5">
              {(externalError || error) && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{externalError || error}</span>
                  </div>
                  {(externalError || '').toLowerCase().includes('employee portal') && (
                    <button
                      type="button"
                      onClick={onGoEmployeePortal}
                      className="text-xs font-bold text-[#c26d00] hover:underline cursor-pointer"
                    >
                      Go to Employee Portal (/employee) →
                    </button>
                  )}
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-700 flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{notice}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="admin-identifier"
                    className="block text-sm font-semibold text-slate-800 mb-1.5"
                  >
                    Admin ID or Email
                  </label>
                  <input
                    id="admin-identifier"
                    type="text"
                    autoComplete="username"
                    placeholder="e.g. ADMIN001 or admin@company.com"
                    value={adminId}
                    onChange={(e) => setAdminId(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                    required
                  />
                </div>

                {!resetMode && (
                  <div>
                    <label
                      htmlFor="admin-password"
                      className="block text-sm font-semibold text-slate-800 mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="admin-password"
                        type={showPw ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="Enter admin password"
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        className="w-full min-h-[48px] pl-3.5 pr-12 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((v) => !v)}
                        aria-label={showPw ? 'Hide admin password' : 'Show admin password'}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                      >
                        {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  {!resetMode ? (
                    <label className="inline-flex items-center gap-2 text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                        className="w-4 h-4 rounded accent-[#232F3E]"
                      />
                      Remember session
                    </label>
                  ) : (
                    <span className="text-slate-500">Reset password via Firebase email</span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setResetMode((v) => !v);
                      setError(null);
                      setNotice(null);
                    }}
                    className="font-semibold text-[#c26d00] hover:underline cursor-pointer"
                  >
                    {resetMode ? 'Back to Login' : 'Forgot Password?'}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 px-5 bg-[#232F3E] hover:bg-[#131921] disabled:opacity-60 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer"
                >
                  {resetMode ? <KeyRound className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
                  {loading ? 'Verifying...' : resetMode ? 'Send Reset Email' : 'Login to Admin Portal'}
                </button>
              </form>

              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <p className="text-xs text-slate-500 text-center">
                  Primary verified Google administrator account
                </p>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={loading}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-900 border border-slate-300 text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4 text-[#232F3E]" />
                  Continue with Google (Admin)
                </button>
              </div>
            </div>
          </section>

          <p className="text-center text-xs text-slate-400 flex items-center justify-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-[#FF9900]" />
            Role verified server-side by Firebase Authentication &amp; Firestore Rules
          </p>
        </div>
      </main>

      <footer className="border-t border-white/10 bg-[#131921] py-4 px-4 text-center text-xs text-slate-400 space-y-1">
        <p>Amazon Now – TMK6 Admin Portal</p>
        <p className="font-semibold text-white">Website created by SHIVAM SONAR</p>
      </footer>
    </div>
  );
}
