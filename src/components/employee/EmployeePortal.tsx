import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from 'firebase/auth';
import {
  AlertTriangle,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Copy,
  Eye,
  EyeOff,
  History,
  KeyRound,
  LayoutDashboard,
  LogIn,
  LogOut,
  MessageSquare,
  Phone,
  QrCode,
  Send,
  Settings,
  ShieldAlert,
  TrendingUp,
  User,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ADMIN_CONTACT_DISPLAY,
  ADMIN_CONTACT_NAME,
  ADMIN_CONTACT_NUMBER,
  AttendanceDoc,
  EmployeeDoc,
  EmployeeNavTab,
  EmployeeQueryDoc,
  LeaveRequestDoc,
  LIMITS,
  PortalAttendanceStatus,
  QrAttendanceConfigDoc,
  QUERY_CATEGORIES,
  QueryCategory,
  ShiftDoc,
  ShiftScheduleDoc,
  UserAccount,
} from '../../types/workforce';
import { auth, formatUserFriendlyError } from '../../lib/firebase';
import {
  isPunchSoundEnabled,
  playPunchInSound,
  playPunchOutSound,
  setPunchSoundEnabled,
} from '../../lib/sound';
import {
  calculateAttendancePercentage,
  calculatePunchMinutes,
  calculatePunchStatus,
  computeConsecutiveAbsentDays,
  formatMobile,
  formatTime12Hr,
  formatUserVisibleEmail,
  formatWeekRangeLabel,
  formatWorkedDuration,
  getCurrentMonthIso,
  getCurrentTimeHHMM,
  getEmployeeMascot,
  getMonthGrid,
  getTodayIso,
  getWeekDates,
  INACTIVITY_ABSENT_LIMIT,
  MIN_PASSWORD_LENGTH,
  PUNCH_HALF_DAY_MINUTES,
  PUNCH_PRESENT_MINUTES,
  resolveEmployeeShiftForDate,
} from '../../lib/workforce';
import {
  employeePunchIn,
  employeePunchOut,
  submitEmployeeQuery,
  submitLeaveRequest,
} from '../../lib/workforceService';
import { EmployeeMascot } from '../EmployeeMascot';
import {
  AttendanceStatusBadge,
  DisplayAttendanceStatus,
  LeaveStatusBadge,
  QueryStatusBadge,
} from '../PortalBadges';
import { EmployeeQrScannerModal } from './EmployeeQrScannerModal';
import { EmployeeWelcomePopup } from './EmployeeWelcomePopup';

interface EmployeePortalProps {
  userAccount: UserAccount;
  employeeDoc: EmployeeDoc | null;
  shifts: ShiftDoc[];
  myAttendance: AttendanceDoc[];
  myLeaves: LeaveRequestDoc[];
  mySchedules: Record<string, ShiftScheduleDoc>;
  myQueries: EmployeeQueryDoc[];
  qrConfig: QrAttendanceConfigDoc | null;
  showWelcomePopup: boolean;
  onDismissWelcome: () => void;
  onRefreshAttendance: () => Promise<void>;
  onLogout: () => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}

const TABS: Array<{ id: EmployeeNavTab; label: string; shortLabel: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Home', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'calendar', label: 'Calendar', shortLabel: 'Cal', icon: Calendar },
  { id: 'history', label: 'History', shortLabel: 'Log', icon: History },
  { id: 'leaves', label: 'Leave', shortLabel: 'Leave', icon: ClipboardList },
  { id: 'help', label: 'Help & Queries', shortLabel: 'Help', icon: MessageSquare },
  { id: 'profile', label: 'Profile', shortLabel: 'Me', icon: User },
  { id: 'settings', label: 'Settings', shortLabel: 'Set', icon: Settings },
];

export function EmployeePortal({
  userAccount,
  employeeDoc,
  shifts,
  myAttendance,
  myLeaves,
  mySchedules,
  myQueries,
  qrConfig,
  showWelcomePopup,
  onDismissWelcome,
  onRefreshAttendance,
  onLogout,
  onToast,
}: EmployeePortalProps) {
  const [activeTab, setActiveTab] = useState<EmployeeNavTab>('overview');
  const [calendarMonth, setCalendarMonth] = useState(getCurrentMonthIso());
  const [nowTick, setNowTick] = useState(() => new Date());
  const [punchBusy, setPunchBusy] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => isPunchSoundEnabled());
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Leave form state
  const [startDate, setStartDate] = useState(getTodayIso());
  const [endDate, setEndDate] = useState(getTodayIso());
  const [reason, setReason] = useState('');
  const [submittingLeave, setSubmittingLeave] = useState(false);

  // Query / Help form state
  const [queryCategory, setQueryCategory] = useState<QueryCategory>('Attendance');
  const [querySubject, setQuerySubject] = useState('');
  const [queryMessage, setQueryMessage] = useState('');
  const [submittingQuery, setSubmittingQuery] = useState(false);

  // Change password state (inside Settings tab)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [changingPw, setChangingPw] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setPunchSoundEnabled(next);
    if (next) {
      playPunchInSound(true);
    }
  };

  const today = getTodayIso();
  const displayName = employeeDoc?.name || userAccount.displayName || 'Employee';
  const employeeId = employeeDoc?.employeeId || userAccount.employeeId || '—';
  const designation = employeeDoc?.designation || 'Employee';
  const mascot = getEmployeeMascot(employeeId);

  const thisWeekDays = useMemo(() => getWeekDates(today), [today]);
  const thisWeekLabel = useMemo(() => formatWeekRangeLabel(thisWeekDays), [thisWeekDays]);

  const todayShift = useMemo(
    () =>
      resolveEmployeeShiftForDate({
        employee: {
          employeeId,
          shiftId: employeeDoc?.shiftId || 'SHIFT_DAY',
          shiftName: employeeDoc?.shiftName || 'Assigned Shift',
        },
        date: today,
        schedulesByKey: mySchedules,
        shifts,
      }),
    [employeeId, employeeDoc?.shiftId, employeeDoc?.shiftName, today, mySchedules, shifts],
  );
  const shiftName = todayShift.shiftName;

  const todayRecord = myAttendance.find((r) => r.date === today) ?? null;
  const hasPunchedIn = Boolean(todayRecord?.punchInTime);
  const hasPunchedOut = Boolean(todayRecord?.punchOutTime);

  const liveWorkedMinutes = useMemo(() => {
    if (!todayRecord?.punchInTime) return 0;
    if (todayRecord.punchOutTime) {
      return todayRecord.workedMinutes && todayRecord.workedMinutes > 0
        ? todayRecord.workedMinutes
        : calculatePunchMinutes(todayRecord.punchInTime, todayRecord.punchOutTime);
    }
    return calculatePunchMinutes(todayRecord.punchInTime, getCurrentTimeHHMM(nowTick));
  }, [todayRecord, nowTick]);

  const todayDisplayStatus: DisplayAttendanceStatus = useMemo(() => {
    if (!todayRecord) return 'Not Marked';
    if (todayRecord.punchInTime && !todayRecord.punchOutTime) return 'Punched In';
    return todayRecord.status;
  }, [todayRecord]);

  const inactivity = useMemo(
    () =>
      computeConsecutiveAbsentDays({
        records: myAttendance,
        todayIso: today,
        joiningDate: employeeDoc?.joiningDate,
      }),
    [myAttendance, today, employeeDoc?.joiningDate],
  );

  const currentMonthRecords = useMemo(
    () => myAttendance.filter((r) => r.month === getCurrentMonthIso()),
    [myAttendance],
  );

  const stats = useMemo(() => {
    const present = currentMonthRecords.filter((r) => r.status === 'Present').length;
    const halfDay = currentMonthRecords.filter((r) => r.status === 'Half Day').length;
    const absent = currentMonthRecords.filter((r) => r.status === 'Absent').length;
    const weekoff = currentMonthRecords.filter((r) => r.status === 'Weekoff').length;
    const pct = calculateAttendancePercentage(present, absent, halfDay);
    return { present, halfDay, absent, weekoff, pct };
  }, [currentMonthRecords]);

  const calendarCells = useMemo(() => getMonthGrid(calendarMonth), [calendarMonth]);
  const attendanceByDate = useMemo(() => {
    const map: Record<string, AttendanceDoc> = {};
    myAttendance.forEach((r) => {
      map[r.date] = r;
    });
    return map;
  }, [myAttendance]);

  const liveClockLabel = useMemo(
    () =>
      nowTick.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }),
    [nowTick],
  );

  const progressPct = Math.min(100, Math.round((liveWorkedMinutes / PUNCH_PRESENT_MINUTES) * 100));
  const halfDayMarkerPct = Math.round((PUNCH_HALF_DAY_MINUTES / PUNCH_PRESENT_MINUTES) * 100);
  const projectedStatus = hasPunchedIn ? calculatePunchStatus(liveWorkedMinutes) : null;

  const executePunchIn = async (): Promise<{ time: string; alreadyPunchedIn: boolean }> => {
    if (!employeeDoc) {
      throw new Error('Your employee profile is not linked yet. Please contact your admin.');
    }
    const res = await employeePunchIn({
      employee: employeeDoc,
      shiftId: todayShift.isWeekoff ? employeeDoc.shiftId : todayShift.shiftId,
      shiftName: todayShift.isWeekoff ? employeeDoc.shiftName : todayShift.shiftName,
    });
    if (res.alreadyPunchedIn) {
      onToast('success', 'You have already punched in today.');
    } else {
      playPunchInSound();
      onToast('success', `Punched in at ${formatTime12Hr(res.time)}. Have a great shift!`);
    }
    await onRefreshAttendance();
    return { time: res.time, alreadyPunchedIn: res.alreadyPunchedIn };
  };

  const executePunchOut = async (): Promise<{
    punchInTime: string;
    punchOutTime: string;
    workedMinutes: number;
    status: PortalAttendanceStatus;
  }> => {
    if (!employeeDoc) {
      throw new Error('Your employee profile is not linked yet. Please contact your admin.');
    }
    const res = await employeePunchOut({ employee: employeeDoc });
    playPunchOutSound();
    onToast(
      'success',
      `Punched out at ${formatTime12Hr(res.punchOutTime)} (${formatWorkedDuration(res.workedMinutes)}) — marked ${res.status}.`,
    );
    await onRefreshAttendance();
    return {
      punchInTime: res.punchInTime,
      punchOutTime: res.punchOutTime,
      workedMinutes: res.workedMinutes,
      status: res.status,
    };
  };

  const handlePunchIn = async () => {
    if (!employeeDoc) {
      onToast('error', 'Your employee profile is not linked yet. Please contact your admin.');
      return;
    }
    setPunchBusy(true);
    try {
      await executePunchIn();
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setPunchBusy(false);
    }
  };

  const handlePunchOut = async () => {
    if (!employeeDoc) {
      onToast('error', 'Your employee profile is not linked yet. Please contact your admin.');
      return;
    }
    setPunchBusy(true);
    try {
      await executePunchOut();
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setPunchBusy(false);
    }
  };

  const handleSubmitLeave = async (e: FormEvent) => {
    e.preventDefault();
    setSubmittingLeave(true);
    try {
      await submitLeaveRequest({
        employeeId,
        employeeName: displayName,
        startDate,
        endDate,
        reason,
      });
      setReason('');
      onToast('success', 'Leave request submitted for admin review.');
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setSubmittingLeave(false);
    }
  };

  const handleSubmitQuery = async (e: FormEvent) => {
    e.preventDefault();
    setSubmittingQuery(true);
    try {
      await submitEmployeeQuery({
        employeeId,
        employeeName: displayName,
        employeeMobile: employeeDoc?.mobile || userAccount.mobile || '',
        category: queryCategory,
        subject: querySubject,
        message: queryMessage,
      });
      setQuerySubject('');
      setQueryMessage('');
      onToast('success', 'Your query has been sent to the TMK6 Admin!');
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setSubmittingQuery(false);
    }
  };

  const handleCopyAdminNumber = () => {
    void navigator.clipboard
      .writeText(ADMIN_CONTACT_NUMBER)
      .then(() => {
        setCopiedPhone(true);
        onToast('success', `Copied admin contact ${ADMIN_CONTACT_NUMBER}.`);
        window.setTimeout(() => setCopiedPhone(false), 2000);
      })
      .catch(() => onToast('error', 'Could not copy number.'));
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user || !user.email) {
      onToast('error', 'Active login session required to update your password.');
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      onToast('error', `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      onToast('error', 'New passwords do not match.');
      return;
    }

    setChangingPw(true);
    try {
      const cred = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, cred);
      await updatePassword(user, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrentPw(false);
      setShowNewPw(false);
      setShowConfirmPw(false);
      onToast(
        'success',
        'Password saved! Use your mobile number and this new password for future logins.',
      );
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setChangingPw(false);
    }
  };

  const mobileDisplay = employeeDoc?.mobile
    ? formatMobile(employeeDoc.mobile)
    : userAccount.mobile
      ? formatMobile(userAccount.mobile)
      : '—';

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex flex-col">
      {/* Post-login animated Welcome Popup */}
      {showWelcomePopup && (
        <EmployeeWelcomePopup
          employeeId={employeeId}
          employeeName={displayName}
          shiftName={shiftName}
          onClose={onDismissWelcome}
        />
      )}

      {/* Header */}
      <header className="bg-[#131921] text-white sticky top-0 z-20 border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#FF9900] text-[#131921] font-display font-extrabold text-lg flex items-center justify-center shrink-0">
              A
            </div>
            <div className="min-w-0">
              <p className="font-display text-xl font-extrabold tracking-tight leading-none truncate">
                AMAZON <span className="text-[#FF9900]">NOW</span>
                <span className="text-slate-400 font-sans font-medium text-xs ml-2">TMK6</span>
              </p>
              <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                Employee Self-Service Portal
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowQrScanner(true)}
              disabled={!employeeDoc}
              aria-label="Scan QR to punch in or out"
              title="Scan QR Attendance"
              className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 rounded-lg bg-[#FF9900] hover:bg-[#e68a00] disabled:opacity-50 text-[#131921] text-xs font-extrabold cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              <span className="hidden sm:inline">Scan QR</span>
            </button>
            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundEnabled ? 'Mute punch notification sound' : 'Enable punch notification sound'}
              title={soundEnabled ? 'Punch sound ON' : 'Punch sound OFF'}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-[#FF9900]" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
            </button>
            <span className="hidden sm:inline font-mono text-xs font-semibold bg-[#232F3E] text-[#FF9900] px-2.5 py-1 rounded-lg">
              {employeeId}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        </div>

        {/* Desktop Sub-Navigation */}
        <nav
          aria-label="Employee navigation"
          className="hidden sm:block bg-[#232F3E] border-t border-white/10"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[44px] inline-flex items-center gap-2 px-4 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'border-[#FF9900] text-[#FF9900]'
                      : 'border-transparent text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 pb-24 sm:pb-10 space-y-5">
        {/* HOME / OVERVIEW */}
        {activeTab === 'overview' && (
          <>
            {/* Welcome Banner */}
            <section className="bg-[#232F3E] text-white rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <EmployeeMascot employeeId={employeeId} size="xl" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#FF9900]">
                    Hi, welcome to TMK6 · {mascot.name}
                  </p>
                  <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight mt-0.5 truncate">
                    {displayName}
                  </h1>
                  <p className="text-sm text-slate-300 mt-1">
                    ID {employeeId} · {designation} ·{' '}
                    {todayShift.isWeekoff
                      ? 'Today: Weekoff'
                      : `${shiftName} Shift${todayShift.startTime && todayShift.endTime ? ` (${todayShift.startTime}–${todayShift.endTime})` : ''}`}
                  </p>
                </div>
              </div>
              <div className="flex flex-col sm:items-end gap-2">
                <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-3 text-left sm:text-right">
                  <p className="text-[11px] uppercase tracking-wider text-slate-300 font-semibold">
                    Today ({today})
                  </p>
                  <div className="mt-1.5">
                    <AttendanceStatusBadge status={todayDisplayStatus} />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setActiveTab('help')}
                    className="inline-flex items-center gap-1.5 text-emerald-300 hover:underline cursor-pointer"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Help: {ADMIN_CONTACT_DISPLAY}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('settings')}
                    className="inline-flex items-center gap-1.5 text-[#FF9900] hover:underline cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Settings
                  </button>
                </div>
              </div>
            </section>

            {/* 3-Day Absence Inactivity Reminder */}
            <section
              role={inactivity.isInactiveRisk ? 'alert' : 'status'}
              className={`rounded-2xl border p-4 flex items-start gap-3 ${
                inactivity.isInactiveRisk
                  ? 'bg-red-50 border-red-300 text-red-900'
                  : inactivity.consecutiveAbsent > 0
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-sky-50 border-sky-200 text-sky-900'
              }`}
            >
              {inactivity.isInactiveRisk ? (
                <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    inactivity.consecutiveAbsent > 0 ? 'text-amber-600' : 'text-sky-600'
                  }`}
                />
              )}
              <div className="text-xs sm:text-sm space-y-0.5">
                {inactivity.isInactiveRisk ? (
                  <>
                    <p className="font-bold">
                      Urgent Alert: {inactivity.consecutiveAbsent} consecutive days unavailable —
                      your Employee ID may become inactive!
                    </p>
                    <p>
                      You have not punched in for {inactivity.consecutiveAbsent} working days in a
                      row. Please punch in today or contact TMK6 Admin at{' '}
                      <a
                        href={`tel:${ADMIN_CONTACT_NUMBER}`}
                        className="font-mono font-bold underline"
                      >
                        {ADMIN_CONTACT_DISPLAY}
                      </a>{' '}
                      immediately.
                    </p>
                  </>
                ) : inactivity.consecutiveAbsent > 0 ? (
                  <>
                    <p className="font-bold">
                      Attendance Reminder ({inactivity.consecutiveAbsent}/{INACTIVITY_ABSENT_LIMIT}{' '}
                      absent days)
                    </p>
                    <p>
                      You were unavailable for {inactivity.consecutiveAbsent} recent day(s). If you
                      are not available for <strong>3 consecutive days</strong>, your Employee ID
                      will automatically become <strong>inactive</strong>.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-bold">3-Day Activity Reminder</p>
                    <p>
                      If you are not available / do not punch in for{' '}
                      <strong>3 consecutive days</strong>, your Employee ID will become{' '}
                      <strong>inactive</strong>. Apply for leave in advance or contact Admin on{' '}
                      <a
                        href={`tel:${ADMIN_CONTACT_NUMBER}`}
                        className="font-mono font-bold underline"
                      >
                        {ADMIN_CONTACT_DISPLAY}
                      </a>
                      .
                    </p>
                  </>
                )}
              </div>
            </section>

            {/* Daily Punch In / Punch Out Card */}
            <section className="bg-white border-2 border-[#FF9900]/30 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#c26d00]">
                    Daily Punch Attendance
                  </p>
                  <h2 className="text-xl font-extrabold text-[#131921] mt-0.5">
                    Punch In &amp; Punch Out
                  </h2>
                </div>
                <div className="bg-[#131921] text-white rounded-xl px-4 py-2.5 text-center sm:text-right">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Current Time
                  </p>
                  <p className="font-mono text-xl font-bold tabular-nums text-[#FF9900]">
                    {liveClockLabel}
                  </p>
                </div>
              </div>

              {/* Punch Times Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                  <p className="text-xs font-semibold text-slate-500">Punch In Time</p>
                  <p className="font-mono text-2xl font-bold text-[#131921] mt-1 tabular-nums">
                    {formatTime12Hr(todayRecord?.punchInTime)}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                  <p className="text-xs font-semibold text-slate-500">Punch Out Time</p>
                  <p className="font-mono text-2xl font-bold text-[#131921] mt-1 tabular-nums">
                    {formatTime12Hr(todayRecord?.punchOutTime)}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                  <p className="text-xs font-semibold text-slate-500">
                    {hasPunchedIn && !hasPunchedOut ? 'Time Completed (Live)' : 'Total Worked'}
                  </p>
                  <p className="font-mono text-2xl font-bold text-[#131921] mt-1 tabular-nums">
                    {hasPunchedIn ? formatWorkedDuration(liveWorkedMinutes) : '0h 00m'}
                  </p>
                </div>
              </div>

              {/* Hours Progress Bar toward Half Day (4h 30m) & Present (9h) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>Shift Progress</span>
                  <span>
                    {hasPunchedIn
                      ? hasPunchedOut
                        ? `Final status: ${todayRecord?.status}`
                        : `Current pace: ${projectedStatus} (${formatWorkedDuration(liveWorkedMinutes)})`
                      : 'Not punched in yet — full day without punch = Absent'}
                  </span>
                </div>
                <div className="relative h-3.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                  <div
                    className={`h-full transition-all duration-500 ${
                      liveWorkedMinutes >= PUNCH_PRESENT_MINUTES
                        ? 'bg-emerald-500'
                        : liveWorkedMinutes >= PUNCH_HALF_DAY_MINUTES
                          ? 'bg-amber-500'
                          : 'bg-sky-500'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                  <span
                    className="absolute top-0 bottom-0 w-0.5 bg-amber-700"
                    style={{ left: `${halfDayMarkerPct}%` }}
                    title="4h 30m Half Day mark"
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>0h (Absent)</span>
                  <span className="text-amber-700">4h 30m–5h (Half Day)</span>
                  <span className="text-emerald-700">9h+ (Present)</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                {!hasPunchedIn && (
                  <>
                    <button
                      type="button"
                      disabled={!employeeDoc}
                      onClick={() => setShowQrScanner(true)}
                      className="flex-1 min-h-[54px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#131921] hover:bg-[#232F3E] disabled:opacity-50 text-[#FF9900] text-base font-extrabold shadow-sm cursor-pointer"
                    >
                      <QrCode className="w-5 h-5" />
                      Scan QR to Punch In
                    </button>
                    <button
                      type="button"
                      disabled={punchBusy || !employeeDoc}
                      onClick={() => void handlePunchIn()}
                      className="flex-1 min-h-[54px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-base font-extrabold shadow-sm cursor-pointer"
                    >
                      <LogIn className="w-5 h-5" />
                      {punchBusy ? 'Recording Punch In...' : 'Punch In Now'}
                    </button>
                  </>
                )}
                {hasPunchedIn && !hasPunchedOut && (
                  <>
                    <button
                      type="button"
                      disabled={!employeeDoc}
                      onClick={() => setShowQrScanner(true)}
                      className="flex-1 min-h-[54px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#131921] hover:bg-[#232F3E] disabled:opacity-50 text-[#FF9900] text-base font-extrabold shadow-sm cursor-pointer"
                    >
                      <QrCode className="w-5 h-5" />
                      Scan QR to Punch Out
                    </button>
                    <button
                      type="button"
                      disabled={punchBusy || !employeeDoc}
                      onClick={() => void handlePunchOut()}
                      className="flex-1 min-h-[54px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF9900] hover:bg-[#e68a00] disabled:opacity-50 text-[#131921] text-base font-extrabold shadow-sm cursor-pointer"
                    >
                      <LogOut className="w-5 h-5" />
                      {punchBusy ? 'Recording Punch Out...' : 'Punch Out Now'}
                    </button>
                  </>
                )}
                {hasPunchedIn && hasPunchedOut && (
                  <div className="flex-1 min-h-[52px] rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-700">
                      Today&apos;s shift completed ({formatWorkedDuration(liveWorkedMinutes)})
                    </span>
                    <AttendanceStatusBadge status={todayRecord?.status ?? 'Absent'} />
                  </div>
                )}
              </div>
              {!hasPunchedOut && (
                <p className="text-[11px] text-slate-500 text-center">
                  {qrConfig?.active
                    ? 'Live 10-second QR Desk is active — scan the Admin QR code to Punch In and scan again to Punch Out.'
                    : 'QR Desk is currently paused by Admin. Ask Admin to open QR Punch Desk or use manual Punch above.'}
                </p>
              )}

              {/* Simple Rule Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-emerald-800 font-semibold">
                  9 hrs or more → Present
                </div>
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-amber-800 font-semibold">
                  4h 30m – 5 hrs+ → Half Day
                </div>
                <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-red-800 font-semibold">
                  No punch / &lt;4h 30m → Absent
                </div>
              </div>
            </section>

            {/* My This Week's Shift Schedule (Mon–Sun) */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CalendarDays className="w-5 h-5 text-[#c26d00]" />
                  <div>
                    <h2 className="text-base font-bold text-[#131921]">
                      My Weekly Shift Schedule
                    </h2>
                    <p className="text-xs text-slate-500">
                      Week of {thisWeekLabel} (Mon – Sun)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('help')}
                  className="text-xs font-semibold text-[#c26d00] hover:underline cursor-pointer self-start sm:self-auto"
                >
                  Need a shift change? Ask Admin →
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {thisWeekDays.map((day) => {
                  const resolved = resolveEmployeeShiftForDate({
                    employee: {
                      employeeId,
                      shiftId: employeeDoc?.shiftId || 'SHIFT_DAY',
                      shiftName: employeeDoc?.shiftName || 'Assigned Shift',
                    },
                    date: day.date,
                    schedulesByKey: mySchedules,
                    shifts,
                  });
                  const isToday = day.date === today;
                  const tone = resolved.isWeekoff
                    ? 'bg-blue-50 border-blue-200 text-blue-900'
                    : resolved.shiftName.toLowerCase().includes('night')
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                      : resolved.shiftName.toLowerCase().includes('morning')
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-slate-50 border-slate-200 text-slate-900';
                  return (
                    <div
                      key={day.date}
                      className={`rounded-xl border p-3 text-center ${tone} ${
                        isToday ? 'ring-2 ring-[#FF9900]' : ''
                      }`}
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wider opacity-75">
                        {day.dayShort} {isToday ? '· Today' : ''}
                      </p>
                      <p className="font-mono text-xs font-bold mt-0.5">
                        {day.dayNum} {day.monthShort}
                      </p>
                      <p className="text-xs font-extrabold mt-1.5 truncate">
                        {resolved.shiftName}
                      </p>
                      <p className="text-[10px] font-mono opacity-80 mt-0.5">
                        {resolved.isWeekoff
                          ? 'Day Off'
                          : resolved.startTime && resolved.endTime
                            ? `${resolved.startTime}–${resolved.endTime}`
                            : 'Scheduled'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Monthly Stats */}
            <section className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
              <StatTile label="Present" value={stats.present} icon={CheckCircle2} tone="emerald" />
              <StatTile label="Half Day" value={stats.halfDay} icon={Clock3} tone="amber" />
              <StatTile label="Absent" value={stats.absent} icon={XCircle} tone="red" />
              <StatTile label="Weekoffs" value={stats.weekoff} icon={Calendar} tone="blue" />
              <StatTile
                label="Attendance %"
                value={`${stats.pct}%`}
                icon={TrendingUp}
                tone="orange"
              />
            </section>

            {/* Recent Attendance */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-base font-bold text-slate-900">Recent Attendance</h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className="text-xs font-semibold text-[#c26d00] hover:underline cursor-pointer"
                >
                  View all history
                </button>
              </div>
              {myAttendance.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">No attendance records yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {myAttendance.slice(0, 6).map((rec) => {
                    const isOpen = Boolean(rec.punchInTime && !rec.punchOutTime);
                    return (
                      <div
                        key={rec.id}
                        className="py-3 flex items-center justify-between gap-2 text-sm"
                      >
                        <div>
                          <p className="font-mono font-semibold text-[#131921]">{rec.date}</p>
                          <p className="text-xs text-slate-500">
                            {rec.shiftName} Shift
                            {rec.punchInTime
                              ? ` · In ${formatTime12Hr(rec.punchInTime)}${rec.punchOutTime ? ` – Out ${formatTime12Hr(rec.punchOutTime)}` : ''}`
                              : ''}
                          </p>
                        </div>
                        <AttendanceStatusBadge status={isOpen ? 'Punched In' : rec.status} />
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {/* ATTENDANCE CALENDAR */}
        {activeTab === 'calendar' && (
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#131921]">Personal Attendance Calendar</h2>
                <p className="text-xs text-slate-500">View your daily attendance status.</p>
              </div>
              <input
                type="month"
                value={calendarMonth}
                onChange={(e) => e.target.value && setCalendarMonth(e.target.value)}
                aria-label="Select calendar month"
                className="min-h-[42px] px-3 text-sm font-mono border border-slate-300 rounded-xl"
              />
            </div>

            <div className="flex flex-wrap gap-3 text-xs font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-emerald-500" /> Present
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-amber-500" /> Half Day
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-red-500" /> Absent
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-blue-500" /> Weekoff
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-slate-200" /> Not Marked
              </span>
            </div>

            <div className="grid grid-cols-7 gap-1.5 sm:gap-2 text-center">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                <div key={day} className="text-[11px] font-bold uppercase text-slate-500 py-1">
                  {day}
                </div>
              ))}
              {calendarCells.map((cell, idx) => {
                if (!cell) return <div key={`blank-${idx}`} className="h-12 sm:h-16" />;
                const rec = attendanceByDate[cell.date];
                const isOpen = Boolean(rec?.punchInTime && !rec?.punchOutTime);
                const tone = isOpen
                  ? 'bg-sky-50 border-sky-300 text-sky-800'
                  : rec?.status === 'Present'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : rec?.status === 'Half Day'
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : rec?.status === 'Absent'
                        ? 'bg-red-50 border-red-300 text-red-800'
                        : rec?.status === 'Weekoff'
                          ? 'bg-blue-50 border-blue-300 text-blue-800'
                          : 'bg-slate-50 border-slate-200 text-slate-600';
                const shortLabel = isOpen
                  ? 'IN'
                  : rec
                    ? rec.status === 'Weekoff'
                      ? 'WO'
                      : rec.status === 'Half Day'
                        ? 'HD'
                        : rec.status[0]
                    : '—';
                const isToday = cell.date === today;
                return (
                  <div
                    key={cell.date}
                    className={`h-14 sm:h-16 rounded-xl border p-1.5 flex flex-col items-center justify-center ${tone} ${
                      isToday ? 'ring-2 ring-[#FF9900]' : ''
                    }`}
                  >
                    <span className="font-mono text-xs sm:text-sm font-bold leading-none">
                      {cell.day}
                    </span>
                    <span className="text-[10px] font-semibold mt-1 truncate max-w-full">
                      {shortLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ATTENDANCE HISTORY */}
        {activeTab === 'history' && (
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-lg font-bold text-[#131921]">Previous Attendance History</h2>
              <p className="text-xs text-slate-500">
                Showing {myAttendance.length} personal records.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                    <th className="py-3 px-4 font-bold">Date</th>
                    <th className="py-3 px-4 font-bold">Shift</th>
                    <th className="py-3 px-4 font-bold">Punch In</th>
                    <th className="py-3 px-4 font-bold">Punch Out</th>
                    <th className="py-3 px-4 font-bold">Hours</th>
                    <th className="py-3 px-4 font-bold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {myAttendance.map((rec) => {
                    const isOpen = Boolean(rec.punchInTime && !rec.punchOutTime);
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono font-semibold text-[#131921]">
                          {rec.date}
                        </td>
                        <td className="py-3 px-4 text-slate-700">{rec.shiftName}</td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-700">
                          {formatTime12Hr(rec.punchInTime)}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-700">
                          {formatTime12Hr(rec.punchOutTime)}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-700">
                          {rec.workedMinutes ? formatWorkedDuration(rec.workedMinutes) : '—'}
                        </td>
                        <td className="py-3 px-4">
                          <AttendanceStatusBadge status={isOpen ? 'Punched In' : rec.status} />
                        </td>
                      </tr>
                    );
                  })}
                  {myAttendance.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                        No attendance history available yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* LEAVE REQUESTS */}
        {activeTab === 'leaves' && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
            <section className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5">
              <h2 className="text-base font-bold text-[#131921] mb-4">Submit Leave Request</h2>
              <form onSubmit={handleSubmitLeave} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 text-sm font-mono border border-slate-300 rounded-xl"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    End Date
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 text-sm font-mono border border-slate-300 rounded-xl"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Reason</label>
                  <textarea
                    rows={4}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Briefly explain your leave request..."
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingLeave}
                  className="w-full min-h-[46px] bg-[#FF9900] hover:bg-[#e68a00] disabled:opacity-60 text-[#131921] text-sm font-bold rounded-xl cursor-pointer"
                >
                  {submittingLeave ? 'Submitting...' : 'Submit Leave Request'}
                </button>
              </form>
            </section>

            <section className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-bold text-[#131921]">My Leave History</h2>
              {myLeaves.length === 0 ? (
                <p className="text-sm text-slate-500 py-6">
                  You have not submitted any leave requests yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {myLeaves.map((req) => (
                    <article
                      key={req.requestId}
                      className="rounded-xl border border-slate-200 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <p className="font-mono text-sm font-semibold text-[#131921]">
                          {req.startDate} to {req.endDate}
                        </p>
                        <LeaveStatusBadge status={req.status} />
                      </div>
                      <p className="text-sm text-slate-700">{req.reason}</p>
                      {req.adminNote && (
                        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                          <strong className="text-slate-800">Admin Note:</strong> {req.adminNote}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* HELP, QUERIES & ADMIN CONTACT */}
        {activeTab === 'help' && (
          <div className="space-y-5">
            {/* Prominent Admin Contact Helpline Card */}
            <section className="bg-[#131921] text-white rounded-2xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-[#FF9900]">
                  Direct Admin Helpline
                </p>
                <h2 className="text-xl sm:text-2xl font-extrabold">{ADMIN_CONTACT_NAME}</h2>
                <p className="font-mono text-lg sm:text-xl font-bold text-[#FF9900]">
                  {ADMIN_CONTACT_DISPLAY}
                </p>
                <p className="text-xs text-slate-300">
                  Call, WhatsApp, or submit a written query below for attendance, shift, punch, or
                  payroll help.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5 shrink-0">
                <a
                  href={`tel:${ADMIN_CONTACT_NUMBER}`}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
                >
                  <Phone className="w-4 h-4" />
                  Call Now
                </a>
                <a
                  href={`https://wa.me/91${ADMIN_CONTACT_NUMBER}`}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl bg-[#FF9900] hover:bg-[#e68a00] text-[#131921] text-sm font-bold"
                >
                  <MessageSquare className="w-4 h-4" />
                  WhatsApp
                </a>
                <button
                  type="button"
                  onClick={handleCopyAdminNumber}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-semibold cursor-pointer"
                >
                  {copiedPhone ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  {copiedPhone ? 'Copied' : 'Copy No.'}
                </button>
              </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
              {/* Submit Query Form */}
              <section className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5">
                <h2 className="text-base font-bold text-[#131921] mb-1">Raise Any Query</h2>
                <p className="text-xs text-slate-500 mb-4">
                  Send your question straight to the TMK6 Admin inbox.
                </p>
                <form onSubmit={handleSubmitQuery} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Category
                    </label>
                    <select
                      value={queryCategory}
                      onChange={(e) => setQueryCategory(e.target.value as QueryCategory)}
                      className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                    >
                      {QUERY_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Subject
                    </label>
                    <input
                      type="text"
                      value={querySubject}
                      onChange={(e) => setQuerySubject(e.target.value)}
                      minLength={LIMITS.querySubjectMin}
                      maxLength={LIMITS.querySubjectMax}
                      placeholder="e.g. Missed punch out yesterday"
                      className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Message
                    </label>
                    <textarea
                      rows={4}
                      value={queryMessage}
                      onChange={(e) => setQueryMessage(e.target.value)}
                      minLength={LIMITS.queryMessageMin}
                      maxLength={LIMITS.queryMessageMax}
                      placeholder="Describe your issue or request clearly..."
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingQuery}
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 bg-[#232F3E] hover:bg-[#131921] disabled:opacity-60 text-white text-sm font-bold rounded-xl cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    {submittingQuery ? 'Sending Query...' : 'Submit Query to Admin'}
                  </button>
                </form>
              </section>

              {/* My Queries History */}
              <section className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h2 className="text-base font-bold text-[#131921]">
                  My Submitted Queries ({myQueries.length})
                </h2>
                {myQueries.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6">
                    No queries raised yet. Use the form if you have any question or issue.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {myQueries.map((item) => (
                      <article
                        key={item.queryId}
                        className="rounded-xl border border-slate-200 p-4 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2 flex-wrap">
                          <div>
                            <span className="text-[11px] font-semibold text-[#9a5700] bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md mr-2">
                              {item.category}
                            </span>
                            <span className="font-bold text-sm text-[#131921]">{item.subject}</span>
                          </div>
                          <QueryStatusBadge status={item.status} />
                        </div>
                        <p className="text-sm text-slate-700 whitespace-pre-wrap">{item.message}</p>
                        {item.adminReply && (
                          <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5">
                            <strong className="block mb-0.5">Admin Reply:</strong>
                            {item.adminReply}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* PROFILE (Read-Only) */}
        {activeTab === 'profile' && (
          <section className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <EmployeeMascot employeeId={employeeId} size="lg" showLabel />
              <div className="ml-auto text-right">
                <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Employee ID
                </p>
                <p className="font-mono text-lg font-bold text-[#131921]">{employeeId}</p>
              </div>
            </div>
            <h2 className="text-base font-bold text-[#131921]">Profile Details (Read-Only)</h2>
            <dl className="divide-y divide-slate-100 text-sm">
              <ProfileRow label="Employee ID" value={employeeId} mono />
              <ProfileRow label="Full Name" value={displayName} />
              <ProfileRow label="Designation" value={designation} />
              <ProfileRow
                label="Today's Shift"
                value={
                  todayShift.isWeekoff
                    ? 'Weekoff'
                    : todayShift.startTime && todayShift.endTime
                      ? `${shiftName} (${todayShift.startTime}–${todayShift.endTime})`
                      : shiftName
                }
              />
              <ProfileRow label="Mobile Number" value={mobileDisplay} mono />
              <ProfileRow
                label="Email"
                value={formatUserVisibleEmail(employeeDoc?.email || userAccount.email || '')}
              />
              <ProfileRow
                label="Joining Date"
                value={employeeDoc?.joiningDate || '—'}
                mono
              />
              <ProfileRow
                label="Account Status"
                value={employeeDoc?.status === 'inactive' ? 'Inactive' : 'Active'}
              />
            </dl>
            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#232F3E] hover:bg-[#131921] text-white text-sm font-bold cursor-pointer"
              >
                <Settings className="w-4 h-4" />
                Go to Settings to Change Password
              </button>
            </div>
          </section>
        )}

        {/* SETTINGS (Change Password + Sound Alerts + Attendance Rules) */}
        {activeTab === 'settings' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-[#232F3E]" />
                <h2 className="text-base font-bold text-[#131921]">Change My Password</h2>
              </div>
              <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-0.5">
                <p>
                  <strong>Mobile Login ID:</strong>{' '}
                  <span className="font-mono">{mobileDisplay}</span>
                </p>
                <p className="text-slate-500">
                  Choose any password you want to keep (minimum {MIN_PASSWORD_LENGTH} characters).
                  It applies immediately to your mobile-number login.
                </p>
              </div>
              <form onSubmit={handleChangePassword} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Current Password
                  </label>
                  <div className="relative">
                    <input
                      type={showCurrentPw ? 'text' : 'password'}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      autoComplete="current-password"
                      placeholder="Enter current password"
                      className="w-full min-h-[44px] pl-3 pr-11 text-sm border border-slate-300 rounded-xl"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPw((v) => !v)}
                      aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    New Password You Want to Keep (min {MIN_PASSWORD_LENGTH} chars)
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPw ? 'text' : 'password'}
                      minLength={MIN_PASSWORD_LENGTH}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      autoComplete="new-password"
                      placeholder="Enter your chosen password"
                      className="w-full min-h-[44px] pl-3 pr-11 text-sm border border-slate-300 rounded-xl"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw((v) => !v)}
                      aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPw ? 'text' : 'password'}
                      minLength={MIN_PASSWORD_LENGTH}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      placeholder="Re-enter your chosen password"
                      className="w-full min-h-[44px] pl-3 pr-11 text-sm border border-slate-300 rounded-xl"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPw((v) => !v)}
                      aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={changingPw}
                  className="w-full min-h-[46px] bg-[#232F3E] hover:bg-[#131921] disabled:opacity-60 text-white text-sm font-bold rounded-xl cursor-pointer"
                >
                  {changingPw ? 'Saving Password...' : 'Save My Password'}
                </button>
              </form>
            </section>

            <div className="space-y-5">
              {/* Notification Sound Settings */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {soundEnabled ? (
                      <Volume2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <VolumeX className="w-5 h-5 text-slate-400" />
                    )}
                    <div>
                      <h2 className="text-base font-bold text-[#131921]">
                        Punch Notification Sound
                      </h2>
                      <p className="text-xs text-slate-500">
                        Play a chime after Punch In and Punch Out.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={toggleSound}
                    className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold border cursor-pointer ${
                      soundEnabled
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-100 text-slate-700 border-slate-300'
                    }`}
                  >
                    {soundEnabled ? 'Sound ON' : 'Sound OFF'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => playPunchInSound(true)}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    Test Punch In Chime
                  </button>
                  <button
                    type="button"
                    onClick={() => playPunchOutSound(true)}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    Test Punch Out Chime
                  </button>
                </div>
              </section>

              {/* Attendance Rules */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Clock3 className="w-5 h-5 text-[#c26d00]" />
                  <h2 className="text-base font-bold text-[#131921]">
                    Attendance Rules &amp; Inactivity Policy
                  </h2>
                </div>
                <div className="space-y-2.5 text-sm text-slate-700">
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                    <p className="font-bold text-emerald-800">Present — 9 Hours or More</p>
                    <p className="text-xs text-emerald-700 mt-0.5">
                      Punch in and punch out with 9h 00m or more completed to earn full Present.
                    </p>
                  </div>
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
                    <p className="font-bold text-amber-900">Half Day — 4h 30m to 5 Hours+</p>
                    <p className="text-xs text-amber-800 mt-0.5">
                      Working between 4h 30m and under 9 hours is counted as Half Day.
                    </p>
                  </div>
                  <div className="rounded-xl bg-red-50 border border-red-200 p-3">
                    <p className="font-bold text-red-800">Absent — No Punch / Under 4h 30m</p>
                    <p className="text-xs text-red-700 mt-0.5">
                      Missing punch for the full day or completing less than 4h 30m marks Absent.
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-900 text-white p-3.5">
                    <p className="font-bold text-[#FF9900]">3-Day Inactivity Reminder</p>
                    <p className="text-xs text-slate-200 mt-1">
                      If you are not available for <strong>3 consecutive days</strong>, your
                      Employee ID will become <strong>inactive</strong>. Inform your Shift Admin or
                      submit a Leave Request beforehand.
                    </p>
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Employee mobile navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-slate-200 px-1 pt-1.5 pb-safe"
      >
        <div className="grid grid-cols-7 gap-0.5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[50px] flex flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-semibold cursor-pointer ${
                  isActive ? 'text-[#c26d00] bg-amber-50' : 'text-slate-600'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="leading-none truncate max-w-full px-0.5">{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
      <footer className="mt-auto py-4 px-6 border-t border-slate-200 bg-white text-center text-xs text-slate-500 space-y-1">
        <p>
          Admin Helpline:{' '}
          <a
            href={`tel:${ADMIN_CONTACT_NUMBER}`}
            className="font-mono font-bold text-[#131921] hover:underline"
          >
            {ADMIN_CONTACT_DISPLAY}
          </a>
        </p>
        <p>
          Amazon Now – TMK6 Employee Self-Service Portal · Website created by{' '}
          <strong className="text-slate-800">SHIVAM SONAR</strong>
        </p>
      </footer>

      {showQrScanner && (
        <EmployeeQrScannerModal
          employeeId={employeeId}
          displayName={displayName}
          todayRecord={todayRecord}
          qrConfig={qrConfig}
          onExecutePunchIn={executePunchIn}
          onExecutePunchOut={executePunchOut}
          onClose={() => setShowQrScanner(false)}
        />
      )}
    </div>
  );
}

function StatTile({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  icon: typeof CheckCircle2;
  tone: 'emerald' | 'amber' | 'red' | 'blue' | 'orange';
}) {
  const cls = {
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    red: 'bg-red-50 text-red-700',
    blue: 'bg-blue-50 text-blue-700',
    orange: 'bg-[#FF9900]/15 text-[#9a5700]',
  }[tone];
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-slate-600">{label}</p>
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${cls}`}>
          <Icon className="w-4 h-4" />
        </span>
      </div>
      <p className="font-display text-3xl font-extrabold text-[#131921] tabular-nums mt-2 leading-none">
        {value}
      </p>
    </div>
  );
}

function ProfileRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="py-3 flex items-center justify-between gap-4">
      <dt className="text-slate-500 font-medium">{label}</dt>
      <dd
        className={`text-slate-900 font-semibold text-right ${mono ? 'font-mono text-xs sm:text-sm' : ''}`}
      >
        {value}
      </dd>
    </div>
  );
}
