import { Sparkles, X } from 'lucide-react';
import { useEffect } from 'react';
import { getEmployeeMascot } from '../../lib/workforce';
import { EmployeeMascot } from '../EmployeeMascot';

interface EmployeeWelcomePopupProps {
  employeeId: string;
  employeeName: string;
  shiftName: string;
  onClose: () => void;
}

export function EmployeeWelcomePopup({
  employeeId,
  employeeName,
  shiftName,
  onClose,
}: EmployeeWelcomePopupProps) {
  const mascot = getEmployeeMascot(employeeId);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#131921]/70 backdrop-blur-[2px] animate-welcome-fade"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-popup-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border-2 border-[#FF9900]/40 overflow-hidden animate-welcome-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close welcome popup"
          className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-white/80 hover:bg-white text-slate-700 flex items-center justify-center shadow-sm cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Celebratory Header Band */}
        <div className="relative bg-gradient-to-br from-[#FF9900] via-[#ffb02e] to-[#ff8c00] px-6 pt-8 pb-7 text-center overflow-hidden">
          <Sparkles
            className="w-5 h-5 text-white/80 absolute top-5 left-7 animate-sparkle-float"
            aria-hidden="true"
          />
          <Sparkles
            className="w-4 h-4 text-white/90 absolute top-10 right-12 animate-sparkle-float"
            style={{ animationDelay: '0.5s' }}
            aria-hidden="true"
          />
          <Sparkles
            className="w-5 h-5 text-white/75 absolute bottom-5 left-12 animate-sparkle-float"
            style={{ animationDelay: '1s' }}
            aria-hidden="true"
          />
          <Sparkles
            className="w-4 h-4 text-white/85 absolute bottom-6 right-8 animate-sparkle-float"
            style={{ animationDelay: '1.4s' }}
            aria-hidden="true"
          />

          <div className="inline-flex justify-center animate-mascot-wave">
            <div className="p-2 rounded-3xl bg-white shadow-lg">
              <EmployeeMascot employeeId={employeeId} size="xl" />
            </div>
          </div>

          <p className="mt-4 text-xs font-extrabold uppercase tracking-[0.16em] text-[#131921]/80">
            Amazon Now · TMK6 Hub
          </p>
          <h2
            id="welcome-popup-title"
            className="font-display text-3xl sm:text-4xl font-extrabold text-[#131921] tracking-tight mt-1 leading-tight"
          >
            Hi, welcome to TMK6!
          </h2>
        </div>

        {/* Name & Quick Shift Guide */}
        <div className="px-6 py-6 text-center space-y-4">
          <div>
            <p className="text-xl font-extrabold text-[#131921]">{employeeName}</p>
            <p className="text-xs font-semibold text-slate-500 mt-1">
              <span className="font-mono font-bold text-[#c26d00] bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md mr-1.5">
                ID {employeeId}
              </span>
              {shiftName} Shift · Buddy: {mascot.name}
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-left space-y-1.5 text-xs text-slate-700">
            <p className="font-bold text-[#131921]">Quick Daily Attendance Rules</p>
            <p>
              • <strong>9 hrs or more</strong> →{' '}
              <span className="text-emerald-700 font-semibold">Present</span>
            </p>
            <p>
              • <strong>4h 30m – 5 hrs+</strong> →{' '}
              <span className="text-amber-700 font-semibold">Half Day</span>
            </p>
            <p>
              • <strong>No punch / under 4h 30m</strong> →{' '}
              <span className="text-red-700 font-semibold">Absent</span>
            </p>
            <p className="text-red-700 font-semibold pt-1 border-t border-slate-200">
              Reminder: 3 consecutive absent days will make your ID inactive.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[50px] bg-[#131921] hover:bg-[#232F3E] text-white text-sm font-bold rounded-xl shadow-md transition-colors cursor-pointer"
          >
            Let&apos;s Go!
          </button>
        </div>
      </div>
    </div>
  );
}
