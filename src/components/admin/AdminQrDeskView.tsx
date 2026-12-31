import {
  CheckCircle2,
  Clock3,
  KeyRound,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useState } from 'react';
import {
  buildAttendanceQrPayload,
  deriveQrPin,
  deriveQrToken,
  generateQrSecret,
  getQrProgressRatio,
  getQrSecondsRemaining,
  getQrSlot,
  QR_SLOT_SECONDS,
} from '../../lib/qrAttendance';
import { formatUserFriendlyError } from '../../lib/firebase';
import { formatTime12Hr, formatWorkedDuration } from '../../lib/workforce';
import { saveQrAttendanceConfig } from '../../lib/workforceService';
import {
  AttendanceDoc,
  EmployeeDoc,
  FACILITY_CODE,
  QrAttendanceConfigDoc,
} from '../../types/workforce';
import { EmployeeMascot } from '../EmployeeMascot';
import { AttendanceStatusBadge } from '../PortalBadges';

interface AdminQrDeskViewProps {
  qrConfig: QrAttendanceConfigDoc | null;
  todayDate: string;
  employees: EmployeeDoc[];
  dailyRecords: Record<string, AttendanceDoc>;
  onToast: (type: 'success' | 'error', message: string) => void;
}

export function AdminQrDeskView({
  qrConfig,
  todayDate,
  employees,
  dailyRecords,
  onToast,
}: AdminQrDeskViewProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [livePin, setLivePin] = useState<string>('------');
  const [busy, setBusy] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  // Smooth 200ms timer for crisp 10-second countdown bar & exact epoch boundary switch
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 200);
    return () => window.clearInterval(id);
  }, []);

  const activeSlot = getQrSlot(nowMs, QR_SLOT_SECONDS);
  const secondsLeft = getQrSecondsRemaining(nowMs, QR_SLOT_SECONDS);
  const progressRatio = getQrProgressRatio(nowMs, QR_SLOT_SECONDS);

  // Regenerate QR image + 6-digit backup code whenever 10s slot or secret changes
  useEffect(() => {
    if (!qrConfig?.secret || !qrConfig.active) {
      setQrDataUrl('');
      setLivePin('------');
      return;
    }

    let cancelled = false;
    const render = async () => {
      try {
        const [token, pin] = await Promise.all([
          deriveQrToken(qrConfig.secret, activeSlot),
          deriveQrPin(qrConfig.secret, activeSlot),
        ]);
        const payload = buildAttendanceQrPayload(activeSlot, token);
        const url = await QRCode.toDataURL(payload, {
          width: 512,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: {
            dark: '#131921',
            light: '#FFFFFF',
          },
        });
        if (!cancelled) {
          setQrDataUrl(url);
          setLivePin(pin);
        }
      } catch (err) {
        if (!cancelled) {
          onToast('error', `Could not generate QR code: ${formatUserFriendlyError(err)}`);
        }
      }
    };
    void render();
    return () => {
      cancelled = true;
    };
  }, [qrConfig?.secret, qrConfig?.active, activeSlot, onToast]);

  // Escape key exits kiosk fullscreen overlay
  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  const handleActivate = async () => {
    setBusy(true);
    try {
      await saveQrAttendanceConfig({
        secret: generateQrSecret(),
        active: true,
        facilityCode: FACILITY_CODE,
      });
      onToast('success', 'Live 10-second QR attendance desk is now active!');
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async () => {
    if (!qrConfig) return;
    setBusy(true);
    try {
      const next = !qrConfig.active;
      await saveQrAttendanceConfig({ active: next });
      onToast(
        'success',
        next ? 'QR Punch Desk resumed.' : 'QR Punch Desk paused — scans are blocked until resumed.',
      );
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResetSecret = async () => {
    setBusy(true);
    try {
      await saveQrAttendanceConfig({
        secret: generateQrSecret(),
        active: qrConfig?.active ?? true,
        facilityCode: FACILITY_CODE,
      });
      onToast('success', 'QR secret reset! All older QR codes are now invalid.');
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const liveClockLabel = useMemo(
    () =>
      new Date(nowMs).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }),
    [nowMs],
  );

  const punchFeed = useMemo(() => {
    const list = Object.values(dailyRecords).filter((r) => Boolean(r.punchInTime));
    list.sort((a, b) => {
      const aTime = b.punchOutTime || b.punchInTime || '';
      const bTime = a.punchOutTime || a.punchInTime || '';
      return aTime.localeCompare(bTime);
    });
    return list;
  }, [dailyRecords]);

  const activeStaffCount = useMemo(
    () => employees.filter((e) => e.status === 'active').length,
    [employees],
  );
  const punchedInCount = useMemo(
    () => punchFeed.filter((r) => r.punchInTime && !r.punchOutTime).length,
    [punchFeed],
  );
  const punchedOutCount = useMemo(
    () => punchFeed.filter((r) => r.punchInTime && r.punchOutTime).length,
    [punchFeed],
  );

  const ringRadius = 18;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - progressRatio);

  if (!qrConfig) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center max-w-2xl mx-auto space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-[#FF9900]/15 text-[#c26d00] flex items-center justify-center mx-auto">
          <QrCode className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#131921]">
            Start Live QR Punch Desk
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Display a secure QR code that automatically refreshes every <strong>10 seconds</strong>.
            Employees scan it from their Employee Portal to Punch In and scan again to Punch Out —
            recording the exact same attendance hours and rules.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleActivate()}
          className="min-h-[48px] inline-flex items-center justify-center gap-2 px-6 rounded-xl bg-[#FF9900] hover:bg-[#e68a00] disabled:opacity-50 text-[#131921] font-extrabold text-sm shadow-sm cursor-pointer"
        >
          <Play className="w-4 h-4" />
          {busy ? 'Activating QR Desk...' : 'Activate 10-Second Rotating QR'}
        </button>
      </div>
    );
  }

  const qrCard = (
    <div
      className={`bg-[#131921] text-white rounded-3xl p-6 sm:p-8 flex flex-col items-center justify-center gap-5 shadow-xl ${
        fullscreen ? 'min-h-screen w-full rounded-none' : ''
      }`}
    >
      {/* Top Row */}
      <div className="w-full max-w-xl flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FF9900] text-[#131921] font-display font-extrabold text-xl flex items-center justify-center shrink-0">
            A
          </div>
          <div className="min-w-0">
            <p className="font-display text-xl sm:text-2xl font-extrabold tracking-tight leading-none">
              AMAZON <span className="text-[#FF9900]">NOW</span> · TMK6
            </p>
            <p className="text-xs text-slate-300 mt-1">
              Scan to Punch In / Punch Out
            </p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="font-mono text-lg sm:text-xl font-bold text-[#FF9900] tabular-nums">
            {liveClockLabel}
          </p>
          <p className="text-[11px] text-slate-400">{todayDate}</p>
        </div>
      </div>

      {/* QR Box */}
      <div className="bg-white rounded-3xl p-4 sm:p-6 shadow-2xl flex flex-col items-center gap-3 w-full max-w-sm">
        {qrConfig.active ? (
          <>
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Live TMK6 Attendance QR Code"
                className={`${
                  fullscreen ? 'w-72 h-72 sm:w-80 sm:h-80' : 'w-60 h-60 sm:w-72 sm:h-72'
                } object-contain select-none`}
                draggable={false}
              />
            ) : (
              <div className="w-60 h-60 sm:w-72 sm:h-72 flex items-center justify-center text-slate-400 text-sm">
                Generating QR...
              </div>
            )}

            {/* 10s countdown strip */}
            <div className="w-full space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <svg className="w-10 h-10 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
                    <circle
                      cx="22"
                      cy="22"
                      r={ringRadius}
                      fill="none"
                      stroke="#e2e8f0"
                      strokeWidth="4"
                    />
                    <circle
                      cx="22"
                      cy="22"
                      r={ringRadius}
                      fill="none"
                      stroke={secondsLeft <= 3 ? '#ef4444' : '#FF9900'}
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringDashOffset}
                      className="transition-[stroke-dashoffset] duration-150 linear"
                    />
                  </svg>
                  <div className="text-left">
                    <p className="text-xs font-extrabold text-[#131921] leading-none">
                      Changes in {secondsLeft}s
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Auto-rotates every 10 sec
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Live
                </span>
              </div>

              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-150 linear ${
                    secondsLeft <= 3 ? 'bg-red-500' : 'bg-[#FF9900]'
                  }`}
                  style={{ width: `${Math.round(progressRatio * 100)}%` }}
                />
              </div>
            </div>

            {/* 6-digit Backup PIN */}
            <div className="w-full rounded-2xl bg-slate-50 border border-slate-200 px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-slate-600">
                <KeyRound className="w-4 h-4 text-[#c26d00]" />
                <span className="text-xs font-semibold">Backup Code</span>
              </div>
              <span className="font-mono text-xl font-extrabold tracking-[0.22em] text-[#131921] tabular-nums">
                {livePin}
              </span>
            </div>
          </>
        ) : (
          <div className="w-60 h-60 sm:w-72 sm:h-72 flex flex-col items-center justify-center text-center gap-3 p-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <Pause className="w-7 h-7" />
            </div>
            <p className="font-bold text-[#131921] text-base">QR Punch Desk Paused</p>
            <p className="text-xs text-slate-500">
              Scans are temporarily disabled. Click Resume to generate live 10-second QR codes.
            </p>
          </div>
        )}
      </div>

      {/* Instructions strip */}
      <div className="w-full max-w-xl grid grid-cols-3 gap-2 text-center text-[11px] sm:text-xs">
        <div className="rounded-xl bg-white/10 px-2.5 py-2 font-semibold text-emerald-300">
          1st Scan → Punch In
        </div>
        <div className="rounded-xl bg-white/10 px-2.5 py-2 font-semibold text-[#FF9900]">
          2nd Scan → Punch Out
        </div>
        <div className="rounded-xl bg-white/10 px-2.5 py-2 font-semibold text-sky-300">
          9h+ = Present · 4.5h+ = Half
        </div>
      </div>

      {/* Fullscreen toggle */}
      <button
        type="button"
        onClick={() => setFullscreen((v) => !v)}
        className="min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
      >
        {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        {fullscreen ? 'Exit Fullscreen (Esc)' : 'Open Gate Kiosk Fullscreen'}
      </button>
    </div>
  );

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-[70] bg-[#131921] overflow-y-auto flex items-center justify-center">
        {qrCard}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#131921]">
            Rotating QR Attendance Desk
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Refreshes every 10 seconds to prevent photo sharing. Employees scan from their portal to Punch In &amp; Out.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggleActive()}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl text-xs font-bold border cursor-pointer disabled:opacity-50 ${
              qrConfig.active
                ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                : 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
            }`}
          >
            {qrConfig.active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {qrConfig.active ? 'Pause QR' : 'Resume QR'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleResetSecret()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Reset Secret
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Live QR Display */}
        <div className="lg:col-span-7">{qrCard}</div>

        {/* Live Today's Punch Activity */}
        <div className="lg:col-span-5 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
              <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-semibold">
                <Users className="w-3.5 h-3.5" />
                Active Staff
              </div>
              <p className="font-mono text-2xl font-extrabold text-[#131921] mt-1 tabular-nums">
                {activeStaffCount}
              </p>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5">
              <div className="flex items-center gap-1.5 text-emerald-700 text-[11px] font-semibold">
                <Clock3 className="w-3.5 h-3.5" />
                Punched In
              </div>
              <p className="font-mono text-2xl font-extrabold text-emerald-800 mt-1 tabular-nums">
                {punchedInCount}
              </p>
            </div>
            <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3.5">
              <div className="flex items-center gap-1.5 text-sky-700 text-[11px] font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Completed
              </div>
              <p className="font-mono text-2xl font-extrabold text-sky-800 mt-1 tabular-nums">
                {punchedOutCount}
              </p>
            </div>
          </div>

          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#131921]">
                Today&apos;s Live Punch Feed
              </h3>
              <span className="text-[11px] font-semibold text-slate-500">
                {punchFeed.length} record{punchFeed.length === 1 ? '' : 's'}
              </span>
            </div>

            {punchFeed.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No punches recorded yet for {todayDate}. When an employee scans this QR, they appear here automatically.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                {punchFeed.map((rec) => {
                  const isOpen = Boolean(rec.punchInTime && !rec.punchOutTime);
                  return (
                    <li
                      key={rec.id}
                      className="px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <EmployeeMascot employeeId={rec.employeeId} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#131921] truncate">
                            {rec.employeeName}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono">
                            ID {rec.employeeId} · In {formatTime12Hr(rec.punchInTime)}
                            {rec.punchOutTime ? ` → Out ${formatTime12Hr(rec.punchOutTime)}` : ''}
                            {rec.workedMinutes && rec.workedMinutes > 0
                              ? ` (${formatWorkedDuration(rec.workedMinutes)})`
                              : ''}
                          </p>
                        </div>
                      </div>
                      <AttendanceStatusBadge status={isOpen ? 'Punched In' : rec.status} />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
