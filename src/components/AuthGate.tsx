import {
  ArrowRight,
  Building2,
  Check,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  LogIn,
  Package,
  Phone,
  ShieldCheck,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  buildStaffProfile,
  findProfileByMobile,
  formatMobileDisplay,
  getRoleDefaults,
  normalizeMobileNumber,
  validateStaffProfileInput,
} from '../lib/staffAuth';
import {
  FIELD_LIMITS,
  STAFF_ROLES,
  STAFF_ROLE_META,
  StaffProfile,
  StaffRole,
} from '../types/attendance';

interface AuthGateProps {
  savedProfiles: StaffProfile[];
  initialProfile?: StaffProfile | null;
  authLoading: boolean;
  authError: string | null;
  onCompleteLogin: (profile: StaffProfile) => void;
  onRemoveSavedProfile: (mobile: string) => void;
  onGoogleSignIn: () => void;
}

const ROLE_ICONS: Record<StaffRole, typeof Package> = {
  'Picker / Packer': Package,
  'Shift Incharge': ClipboardCheck,
  'Sr. Shift Incharge': ShieldCheck,
  'Store Manager': Building2,
};

export function AuthGate({
  savedProfiles,
  initialProfile,
  authLoading,
  authError,
  onCompleteLogin,
  onRemoveSavedProfile,
  onGoogleSignIn,
}: AuthGateProps) {
  const [mobile, setMobile] = useState(initialProfile?.mobile ?? '');
  const [name, setName] = useState(initialProfile?.name ?? '');
  const [role, setRole] = useState<StaffRole | null>(initialProfile?.role ?? null);
  const [formError, setFormError] = useState<string | null>(null);
  const [matchedSaved, setMatchedSaved] = useState(false);

  const nameInputRef = useRef<HTMLInputElement>(null);

  const cleanMobile = normalizeMobileNumber(mobile);
  const isMobileValid = FIELD_LIMITS.mobilePattern.test(cleanMobile);
  const isNameValid = name.trim().length >= FIELD_LIMITS.nameMin;
  const isRoleValid = role !== null;

  useEffect(() => {
    if (!isMobileValid) {
      setMatchedSaved(false);
      return;
    }
    const found = findProfileByMobile(savedProfiles, cleanMobile);
    if (found) {
      setName((curr) => (curr.trim() ? curr : found.name));
      setRole((curr) => curr ?? found.role);
      setMatchedSaved(true);
    } else {
      setMatchedSaved(false);
    }
  }, [cleanMobile, isMobileValid, savedProfiles]);

  const handleMobileChange = (raw: string) => {
    const cleaned = normalizeMobileNumber(raw);
    setMobile(cleaned);
    setFormError(null);
    if (cleaned.length === 10 && !name.trim()) {
      const found = findProfileByMobile(savedProfiles, cleaned);
      if (!found) {
        nameInputRef.current?.focus();
      }
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const validationError = validateStaffProfileInput({
      mobile: cleanMobile,
      name,
      role: role ?? '',
    });
    if (validationError || !role) {
      setFormError(validationError ?? 'Please select your role.');
      return;
    }

    const profile = buildStaffProfile({
      mobile: cleanMobile,
      name,
      role,
    });
    onCompleteLogin(profile);
  };

  const handleQuickLogin = (profile: StaffProfile) => {
    setFormError(null);
    onCompleteLogin(
      buildStaffProfile({
        mobile: profile.mobile,
        name: profile.name,
        role: profile.role,
      }),
    );
  };

  const steps = [
    { num: 1, label: 'Mobile', done: isMobileValid },
    { num: 2, label: 'Name', done: isNameValid },
    { num: 3, label: 'Role', done: isRoleValid },
  ];

  const activeStep = !isMobileValid ? 1 : !isNameValid ? 2 : 3;

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-8 lg:py-8">
      <div className="grid lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-12 items-start lg:items-center">
        {/* Left side: clean intro & key benefits */}
        <section className="lg:col-span-5 space-y-5">
          <div>
            <p className="text-xs sm:text-sm font-semibold text-amber-700 mb-1.5 sm:mb-2">
              AMAZON TMK6 · Staff Attendance
            </p>
            <h1
              className="font-display text-3xl sm:text-5xl font-extrabold text-slate-900 tracking-tight leading-[1.05] mb-2 sm:mb-3"
              style={{ textWrap: 'balance' }}
            >
              Quick daily login, built for shift teams.
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-md">
              Enter your mobile number, name, and role to mark attendance, track shift hours, and
              download Excel or CSV reports.
            </p>
          </div>

          <div className="hidden lg:block divide-y divide-slate-200 border-t border-b border-slate-200">
            <div className="py-4 flex items-start gap-3.5">
              <Users className="w-5 h-5 text-slate-700 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">Built for every store role</h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Picker / Packer, Shift Incharge, Sr. Shift Incharge, and Store Manager.
                </p>
              </div>
            </div>
            <div className="py-4 flex items-start gap-3.5">
              <Clock className="w-5 h-5 text-emerald-700 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">Auto shift &amp; night hours</h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  One-tap Now buttons with automatic Present, Half Day, and Absent rules.
                </p>
              </div>
            </div>
            <div className="py-4 flex items-start gap-3.5">
              <FileSpreadsheet className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">Instant Excel &amp; CSV reports</h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Daily and monthly summaries ready to share with management.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Right side: Mobile Number -> Name -> Role Login Card */}
        <section
          aria-labelledby="login-card-title"
          className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <h2 id="login-card-title" className="text-xl sm:text-2xl font-bold text-slate-900">
              Sign in to continue
            </h2>
            {/* Step sequence indicator */}
            <ol aria-label="Login steps" className="flex items-center gap-2 text-xs font-semibold">
              {steps.map((step, idx) => {
                const isCurrent = activeStep === step.num && !step.done;
                return (
                  <li key={step.num} className="flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-bold transition-colors ${
                        step.done
                          ? 'bg-emerald-600 text-white'
                          : isCurrent
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {step.done ? <Check className="w-3 h-3" strokeWidth={3} /> : step.num}
                    </span>
                    <span
                      className={
                        step.done
                          ? 'text-emerald-700'
                          : isCurrent
                            ? 'text-slate-900'
                            : 'text-slate-400'
                      }
                    >
                      {step.label}
                    </span>
                    {idx < steps.length - 1 && (
                      <span aria-hidden="true" className="text-slate-300 mx-0.5">
                        /
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>

          {(formError || authError) && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700"
            >
              {formError || authError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {/* STEP 1: Mobile Number */}
            <div>
              <label
                htmlFor="login-mobile"
                className="flex items-center justify-between text-sm font-bold text-slate-900 mb-1.5"
              >
                <span>1. Mobile Number</span>
                <span
                  className={`text-xs font-mono tabular-nums ${
                    isMobileValid ? 'text-emerald-700 font-semibold' : 'text-slate-500'
                  }`}
                >
                  {isMobileValid ? 'Valid · 10 digits' : `${cleanMobile.length}/10 digits`}
                </span>
              </label>
              <div className="relative flex items-center">
                <div className="absolute left-3.5 flex items-center gap-1.5 text-slate-600 pointer-events-none select-none">
                  <Phone className="w-4 h-4 text-slate-400" aria-hidden="true" />
                  <span className="font-mono text-sm font-semibold">+91</span>
                  <span aria-hidden="true" className="text-slate-300">|</span>
                </div>
                <input
                  id="login-mobile"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  autoFocus={savedProfiles.length === 0}
                  placeholder="9876543210"
                  value={cleanMobile}
                  onChange={(e) => handleMobileChange(e.target.value)}
                  maxLength={14}
                  required
                  className={`w-full min-h-[54px] pl-21 pr-10 font-mono text-base sm:text-lg font-semibold tracking-wide bg-white border rounded-xl text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-amber-500 transition-colors ${
                    isMobileValid ? 'border-emerald-400' : 'border-slate-300'
                  }`}
                />
                {isMobileValid && (
                  <Check
                    className="w-5 h-5 text-emerald-600 absolute right-3.5 pointer-events-none"
                    aria-hidden="true"
                  />
                )}
              </div>
              {matchedSaved && (
                <p className="text-xs text-emerald-700 font-medium mt-1.5">
                  Welcome back! We filled your saved name and role.
                </p>
              )}
            </div>

            {/* STEP 2: Full Name */}
            <div>
              <label
                htmlFor="login-name"
                className="flex items-center justify-between text-sm font-bold text-slate-900 mb-1.5"
              >
                <span>2. Your Name</span>
                {isNameValid && (
                  <span className="text-xs font-semibold text-emerald-700">Ready</span>
                )}
              </label>
              <div className="relative flex items-center">
                <UserIcon
                  className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={nameInputRef}
                  id="login-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Enter your full name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setFormError(null);
                  }}
                  maxLength={FIELD_LIMITS.nameMax}
                  required
                  className={`w-full min-h-[54px] pl-10 pr-10 text-base font-medium bg-white border rounded-xl text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-amber-500 transition-colors ${
                    isNameValid ? 'border-emerald-400' : 'border-slate-300'
                  }`}
                />
                {isNameValid && (
                  <Check
                    className="w-5 h-5 text-emerald-600 absolute right-3.5 pointer-events-none"
                    aria-hidden="true"
                  />
                )}
              </div>
            </div>

            {/* STEP 3: Role */}
            <fieldset>
              <legend className="text-sm font-bold text-slate-900 mb-2">
                3. Select Your Role
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STAFF_ROLES.map((roleOption) => {
                  const Icon = ROLE_ICONS[roleOption];
                  const selected = role === roleOption;
                  const meta = STAFF_ROLE_META[roleOption];
                  return (
                    <button
                      key={roleOption}
                      type="button"
                      onClick={() => {
                        setRole(roleOption);
                        setFormError(null);
                      }}
                      aria-pressed={selected}
                      className={`min-h-[64px] w-full text-left px-4 py-3 rounded-xl border flex items-start gap-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                        selected
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-300 text-slate-900 hover:bg-slate-50 hover:border-slate-400'
                      }`}
                    >
                      <span
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                          selected ? 'bg-amber-500 text-slate-950' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold leading-tight">
                          {meta.shortLabel}
                        </span>
                        <span
                          className={`block text-xs mt-0.5 leading-snug ${
                            selected ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {meta.description}
                        </span>
                      </span>
                      {selected && (
                        <Check
                          className="w-4 h-4 text-amber-400 shrink-0 mt-1"
                          strokeWidth={3}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Primary Action */}
            <div className="space-y-2">
              <button
                type="submit"
                className="w-full min-h-[54px] inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 text-base font-bold rounded-xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
              >
                <span>{role ? `Add Role & Continue as ${role}` : 'Continue'}</span>
                <ArrowRight className="w-5 h-5" aria-hidden="true" />
              </button>
              <p className="text-xs text-slate-500 text-center">
                Your name, mobile, and role will automatically fill as a row in the attendance sheet.
              </p>
            </div>
          </form>

          {/* Optional Cloud Admin Google Sign-In */}
          <div className="mt-6 pt-5 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-xs text-slate-500 text-center sm:text-left">
              Want to sync attendance across multiple phones?
            </p>
            <button
              type="button"
              onClick={onGoogleSignIn}
              disabled={authLoading}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              {authLoading ? 'Signing in...' : 'Admin Google Sign-In'}
            </button>
          </div>
        </section>
      </div>

      {/* Auto-generated Staff Sheet filled below as roles are added */}
      {savedProfiles.length > 0 && (
        <section
          aria-labelledby="generated-sheet-title"
          className="mt-6 sm:mt-8 bg-white border border-slate-200 rounded-2xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="generated-sheet-title" className="text-base font-bold text-slate-900">
                Staff Sheet (Auto-Filled Below)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {savedProfiles.length} {savedProfiles.length === 1 ? 'role entry' : 'role entries'} saved on this device · Tap Open to sign in
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 w-12">#</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Mobile</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4 hidden sm:table-cell">Department / Shift</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...savedProfiles].reverse().map((p, idx) => {
                  const defaults = getRoleDefaults(p.role);
                  return (
                    <tr key={p.mobile} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-sm font-bold text-slate-900">{p.name}</p>
                        <p className="text-xs text-slate-500 sm:hidden">
                          {defaults.department} · {defaults.shift}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs sm:text-sm text-slate-700 tabular-nums whitespace-nowrap">
                        {formatMobileDisplay(p.mobile)}
                      </td>
                      <td className="py-3 px-4 text-xs sm:text-sm font-semibold text-slate-800 whitespace-nowrap">
                        {p.role}
                      </td>
                      <td className="py-3 px-4 hidden sm:table-cell text-sm text-slate-600 whitespace-nowrap">
                        {defaults.department}
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                        {defaults.shift}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleQuickLogin(p)}
                            className="min-h-[36px] px-3 text-xs font-semibold text-slate-900 bg-amber-100 hover:bg-amber-200 rounded-lg transition-colors cursor-pointer"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveSavedProfile(p.mobile)}
                            aria-label={`Remove saved profile ${p.name}`}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}
