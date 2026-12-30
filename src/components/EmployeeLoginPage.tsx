import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Phone,
  Smartphone,
} from 'lucide-react';
import { FormEvent, useState } from 'react';
import {
  auth,
  configureAuthPersistence,
  formatUserFriendlyError,
} from '../lib/firebase';
import { isSyntheticMobileEmail, normalizeMobile } from '../lib/workforce';
import { resolveLoginEmail } from '../lib/workforceService';
import { ADMIN_CONTACT_DISPLAY, ADMIN_CONTACT_NUMBER, LIMITS } from '../types/workforce';
import { EmployeeMascot } from './EmployeeMascot';

interface EmployeeLoginPageProps {
  externalError: string | null;
  onClearExternalError: () => void;
  onAuthComplete: () => Promise<void>;
  onGoHome: () => void;
  onGoAdminPortal: () => void;
}

export function EmployeeLoginPage({
  externalError,
  onClearExternalError,
  onAuthComplete,
  onGoHome,
  onGoAdminPortal,
}: EmployeeLoginPageProps) {
  const [useAltId, setUseAltId] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetMode, setResetMode] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    onClearExternalError();

    const cleanId = identifier.trim();
    if (!cleanId) {
      setError(
        useAltId
          ? 'Enter your Employee Code (e.g. 01) or optional email.'
          : 'Enter your 10-digit mobile number.',
      );
      return;
    }

    if (!useAltId && !cleanId.includes('@')) {
      const mobileDigits = normalizeMobile(cleanId);
      if (!LIMITS.mobilePattern.test(mobileDigits)) {
        setError('Please enter a 10-digit mobile number (e.g. 9876543210).');
        return;
      }
    }

    if (resetMode) {
      setLoading(true);
      try {
        const email = await resolveLoginEmail(cleanId, 'employee');
        if (isSyntheticMobileEmail(email)) {
          setError(
            'No email is linked to this mobile login. Ask your TMK6 admin to reset your password.',
          );
          return;
        }
        await sendPasswordResetEmail(auth, email);
        setNotice(`Reset link sent to ${email}.`);
        setResetMode(false);
      } catch (err) {
        setError(formatUserFriendlyError(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!password) {
      setError('Enter your password.');
      return;
    }

    setLoading(true);
    try {
      await configureAuthPersistence(true);
      const email = await resolveLoginEmail(cleanId, 'employee');
      await signInWithEmailAndPassword(auth, email, password);
      await onAuthComplete();
    } catch (err) {
      setError(formatUserFriendlyError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex flex-col">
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
              <p className="text-[11px] text-slate-300 leading-none mt-1">Employee Portal</p>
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

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-md space-y-5">
          {/* Playful simple 1-2-3 guide */}
          <div className="bg-white border border-amber-200 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-center gap-2 mb-3">
              <EmployeeMascot employeeId="01" size="sm" />
              <EmployeeMascot employeeId="02" size="sm" />
              <EmployeeMascot employeeId="03" size="sm" />
              <EmployeeMascot employeeId="04" size="sm" />
            </div>
            <p className="text-xs font-bold text-center text-[#131921] uppercase tracking-wider mb-2.5">
              Easy 3-Step Employee Login
            </p>
            <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
              <div className="bg-amber-50 border border-amber-200/80 rounded-xl py-2 px-1.5">
                <p className="font-display text-lg font-extrabold text-[#c26d00] leading-none">1</p>
                <p className="font-semibold text-slate-800 mt-1">Mobile No.</p>
              </div>
              <div className="bg-amber-50 border border-amber-200/80 rounded-xl py-2 px-1.5">
                <p className="font-display text-lg font-extrabold text-[#c26d00] leading-none">2</p>
                <p className="font-semibold text-slate-800 mt-1">Password</p>
              </div>
              <div className="bg-amber-50 border border-amber-200/80 rounded-xl py-2 px-1.5">
                <p className="font-display text-lg font-extrabold text-[#c26d00] leading-none">3</p>
                <p className="font-semibold text-slate-800 mt-1">Tap Login</p>
              </div>
            </div>
          </div>

          <section
            aria-labelledby="employee-login-heading"
            className="bg-white rounded-2xl overflow-hidden shadow-lg border border-slate-200"
          >
            <div className="bg-[#FF9900] text-[#131921] px-6 py-5 border-b border-amber-500/40 flex items-center gap-3.5">
              <EmployeeMascot employeeId="01" size="md" />
              <div>
                <h1 id="employee-login-heading" className="text-2xl font-bold leading-tight">
                  Employee Sign In
                </h1>
                <p className="text-xs text-[#131921]/80 font-medium mt-0.5">
                  Check your attendance, shifts &amp; leave
                </p>
              </div>
            </div>

            <div className="p-6 space-y-4">
              {(externalError || error) && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{externalError || error}</span>
                  </div>
                  {(externalError || '').toLowerCase().includes('admin portal') && (
                    <button
                      type="button"
                      onClick={onGoAdminPortal}
                      className="text-xs font-bold text-[#232F3E] hover:underline cursor-pointer"
                    >
                      Go to Admin Portal (/admin) →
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
                    htmlFor="employee-identifier"
                    className="block text-sm font-bold text-slate-900 mb-1.5"
                  >
                    {useAltId ? 'Employee Code or Email' : '1. Your Mobile Number'}
                  </label>
                  <div className="relative">
                    <Smartphone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="employee-identifier"
                      type={useAltId ? 'text' : 'tel'}
                      inputMode={useAltId ? 'text' : 'tel'}
                      autoComplete="username"
                      placeholder={useAltId ? 'e.g. 01 or email' : '9876543210'}
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="w-full min-h-[52px] pl-10 pr-3.5 text-base font-mono bg-white border-2 border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-[#FF9900]"
                      required
                    />
                  </div>
                </div>

                {!resetMode && (
                  <div>
                    <label
                      htmlFor="employee-password"
                      className="block text-sm font-bold text-slate-900 mb-1.5"
                    >
                      2. Your Password
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="employee-password"
                        type={showPw ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="Enter password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full min-h-[52px] pl-10 pr-12 text-base bg-white border-2 border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-[#FF9900]"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((v) => !v)}
                        aria-label={showPw ? 'Hide employee password' : 'Show employee password'}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                      >
                        {showPw ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[54px] inline-flex items-center justify-center gap-2 px-5 bg-[#FF9900] hover:bg-[#e68a00] disabled:opacity-60 text-[#131921] text-base font-extrabold rounded-xl transition-colors cursor-pointer"
                >
                  {resetMode ? <KeyRound className="w-5 h-5" /> : <LogIn className="w-5 h-5" />}
                  {loading
                    ? 'Opening your portal...'
                    : resetMode
                      ? 'Send Reset Link'
                      : '3. Login Now'}
                </button>
              </form>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setUseAltId((v) => !v);
                    setIdentifier('');
                    setError(null);
                    setNotice(null);
                  }}
                  className="font-semibold text-slate-600 hover:text-[#131921] hover:underline cursor-pointer"
                >
                  {useAltId ? '← Use Mobile Number' : 'Use Employee Code instead'}
                </button>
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
            </div>
          </section>

          <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 text-xs shadow-xs">
            <div>
              <p className="font-bold text-[#131921]">Need Help? Contact Admin</p>
              <p className="text-slate-500 mt-0.5">Call or WhatsApp Shivam Sonar for login or shift help</p>
            </div>
            <a
              href={`tel:${ADMIN_CONTACT_NUMBER}`}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-mono font-bold shrink-0"
            >
              <Phone className="w-3.5 h-3.5" />
              {ADMIN_CONTACT_DISPLAY}
            </a>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 px-4 text-center text-xs text-slate-500 space-y-1">
        <p>Amazon Now – TMK6 Employee Portal</p>
        <p className="font-semibold text-slate-700">Website created by SHIVAM SONAR</p>
      </footer>
    </div>
  );
}
