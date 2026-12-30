import { ArrowRight, Check, Copy, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { PortalRoute } from '../lib/workforce';

interface PortalSelectorPageProps {
  onSelectPortal: (route: Exclude<PortalRoute, 'home'>) => void;
}

export function PortalSelectorPage({ onSelectPortal }: PortalSelectorPageProps) {
  const [copiedPortal, setCopiedPortal] = useState<'admin' | 'employee' | null>(null);

  const copyLink = async (portal: 'admin' | 'employee') => {
    const url = `${window.location.origin}/${portal}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedPortal(portal);
      window.setTimeout(() => setCopiedPortal(null), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex flex-col">
      <header className="bg-[#131921] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#FF9900] text-[#131921] font-display font-extrabold text-lg flex items-center justify-center leading-none shrink-0">
              A
            </div>
            <div>
              <p className="font-display text-xl sm:text-2xl font-extrabold tracking-tight leading-none">
                AMAZON <span className="text-[#FF9900]">NOW</span>
                <span className="text-slate-400 font-sans font-medium text-sm ml-2">TMK6</span>
              </p>
              <p className="text-[11px] text-slate-300 leading-none mt-1">
                Employee Management Portal
              </p>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-300">
            <Lock className="w-3.5 h-3.5 text-[#FF9900]" aria-hidden="true" />
            <span>Two Separate Role-Verified Portals</span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-16 flex flex-col justify-center">
        <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-12">
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-[#131921] tracking-tight leading-[1.05]">
            Choose Your Portal
          </h1>
          <p className="text-sm sm:text-base text-slate-600 mt-3 leading-relaxed">
            Admin and Employee portals run on completely separate sign-in pages and links, backed
            by Firebase Authentication and role-based Firestore security rules.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 items-stretch">
          {/* ADMIN PORTAL CARD */}
          <section
            aria-labelledby="admin-portal-card"
            className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs flex flex-col"
          >
            <div className="bg-[#131921] text-white px-6 py-6">
              <span className="w-12 h-12 rounded-xl bg-[#FF9900]/20 text-[#FF9900] flex items-center justify-center mb-4">
                <ShieldCheck className="w-6 h-6" aria-hidden="true" />
              </span>
              <h2 id="admin-portal-card" className="font-display text-3xl font-extrabold tracking-tight">
                Admin Portal
              </h2>
              <p className="text-sm text-slate-300 mt-1">
                For verified administrators &amp; shift leadership
              </p>
            </div>

            <div className="p-6 flex-1 flex flex-col justify-between gap-6">
              <ul className="space-y-2.5 text-sm text-slate-700">
                <li>Manage employees, shifts &amp; daily attendance</li>
                <li>Create &amp; manage User / Password logins</li>
                <li>Approve leave requests &amp; export Excel / PDF reports</li>
                <li>Dedicated URL: <span className="font-mono text-xs font-semibold text-[#131921]">/admin</span></li>
              </ul>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => onSelectPortal('admin')}
                  className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 px-5 bg-[#232F3E] hover:bg-[#131921] text-white text-sm font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Open Admin Portal
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void copyLink('admin')}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  {copiedPortal === 'admin' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Copied /admin Link
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Admin Portal Link
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>

          {/* EMPLOYEE PORTAL CARD */}
          <section
            aria-labelledby="employee-portal-card"
            className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs flex flex-col"
          >
            <div className="bg-[#FF9900] text-[#131921] px-6 py-6">
              <span className="w-12 h-12 rounded-xl bg-[#131921] text-[#FF9900] flex items-center justify-center mb-4">
                <UserCheck className="w-6 h-6" aria-hidden="true" />
              </span>
              <h2 id="employee-portal-card" className="font-display text-3xl font-extrabold tracking-tight">
                Employee Portal
              </h2>
              <p className="text-sm text-[#131921]/80 font-medium mt-1">
                Personal self-service attendance &amp; leave portal
              </p>
            </div>

            <div className="p-6 flex-1 flex flex-col justify-between gap-6">
              <ul className="space-y-2.5 text-sm text-slate-700">
                <li>Sign in with your 10-digit mobile number &amp; password</li>
                <li>View personal attendance calendar &amp; history</li>
                <li>Submit leave requests &amp; change your own password</li>
                <li>Dedicated URL: <span className="font-mono text-xs font-semibold text-[#131921]">/employee</span></li>
              </ul>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => onSelectPortal('employee')}
                  className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 px-5 bg-[#FF9900] hover:bg-[#e68a00] text-[#131921] text-sm font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Open Employee Portal
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void copyLink('employee')}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 border border-amber-200 bg-amber-50 hover:bg-amber-100 text-[#9a5700] text-xs font-semibold rounded-xl cursor-pointer"
                >
                  {copiedPortal === 'employee' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Copied /employee Link
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Employee Portal Link
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 px-4 text-center text-xs text-slate-500 space-y-1">
        <p>Amazon Now – TMK6 Employee Management Portal · Secured with Firebase Auth &amp; Firestore Rules</p>
        <p className="font-semibold text-slate-700">Website created by SHIVAM SONAR</p>
      </footer>
    </div>
  );
}
