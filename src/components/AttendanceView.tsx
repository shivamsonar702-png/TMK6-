import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Moon,
  RotateCcw,
  Save,
  Search,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatUserFriendlyError } from '../lib/firebase';
import {
  calculateWorkDuration,
  formatDisplayDate,
  formatMinutesAsHours,
  getAutoStatusFromMinutes,
  getAutoStatusMessage,
  getCurrentTimeString,
  getTodayDateString,
  shiftDateByDays,
} from '../lib/time';
import {
  ATTENDANCE_STATUSES,
  AttendanceRecord,
  AttendanceStatus,
  DailyCounts,
  DEFAULT_STAFF_ROLE,
  Employee,
  NavTab,
  PRIMARY_ADMIN_EMAIL,
  STAFF_ROLES,
} from '../types/attendance';
import { DisplayStatus, STATUS_CONFIG, StatusText } from './StatusBadge';

interface AttendanceViewProps {
  selectedDate: string;
  onDateChange: (date: string) => void;
  employees: Employee[];
  dailyRecords: Record<string, AttendanceRecord>;
  counts: DailyCounts;
  loading: boolean;
  canOverrideStatus: boolean;
  initialStatusFilter: 'All' | DisplayStatus;
  onClearInitialFilter: () => void;
  onSaveAttendance: (params: {
    employee: Employee;
    date: string;
    status: AttendanceStatus;
    inTime: string;
    outTime: string;
    allowManualOverride?: boolean;
  }) => Promise<{ savedStatus: AttendanceStatus; autoApplied: boolean }>;
  onDeleteAttendance: (employeeDocId: string, date: string) => Promise<void>;
  onNavigateTab: (tab: NavTab) => void;
  onToast: (message: string, tone: 'success' | 'error') => void;
}

interface DraftState {
  status: AttendanceStatus;
  inTime: string;
  outTime: string;
  dirty: boolean;
  manualOverride?: boolean;
}

export function AttendanceView({
  selectedDate,
  onDateChange,
  employees,
  dailyRecords,
  counts,
  loading,
  canOverrideStatus,
  initialStatusFilter,
  onClearInitialFilter,
  onSaveAttendance,
  onDeleteAttendance,
  onNavigateTab,
  onToast,
}: AttendanceViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | DisplayStatus>(initialStatusFilter);
  const [drafts, setDrafts] = useState<Record<string, DraftState>>({});
  const [savingMap, setSavingMap] = useState<Record<string, boolean>>({});
  const [bulkSaving, setBulkSaving] = useState(false);
  const [rowErrorMap, setRowErrorMap] = useState<Record<string, string>>({});

  useEffect(() => {
    setStatusFilter(initialStatusFilter);
    onClearInitialFilter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialStatusFilter]);

  // Reset local drafts when changing date so stale times never leak across dates
  useEffect(() => {
    setDrafts({});
    setRowErrorMap({});
  }, [selectedDate]);

  const today = getTodayDateString();
  const isToday = selectedDate === today;

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      const rec = dailyRecords[emp.employeeId];
      const currentStatus: DisplayStatus = rec ? rec.status : 'Not Marked';
      const empRole = emp.role || DEFAULT_STAFF_ROLE;
      if (statusFilter !== 'All' && currentStatus !== statusFilter) {
        return false;
      }
      if (roleFilter !== 'All' && empRole !== roleFilter) {
        return false;
      }
      if (!q) return true;
      return (
        emp.employeeId.toLowerCase().includes(q) ||
        emp.name.toLowerCase().includes(q) ||
        empRole.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q) ||
        emp.shift.toLowerCase().includes(q)
      );
    });
  }, [employees, dailyRecords, searchQuery, roleFilter, statusFilter]);

  const getEmployeeDraft = (empId: string): DraftState | null => {
    if (drafts[empId]) return drafts[empId];
    const rec = dailyRecords[empId];
    if (!rec) return null;
    return {
      status: rec.status,
      inTime: rec.inTime,
      outTime: rec.outTime,
      dirty: false,
    };
  };

  const persistRecord = async (
    emp: Employee,
    status: AttendanceStatus,
    inTime: string,
    outTime: string,
    allowManualOverride = false,
  ) => {
    const isWeekOff = status === 'Week Off';
    const nextIn = isWeekOff ? '' : inTime;
    const nextOut = isWeekOff ? '' : outTime;

    if (!nextIn && nextOut) {
      setRowErrorMap((prev) => ({
        ...prev,
        [emp.employeeId]: 'Please enter In Time before saving Out Time.',
      }));
      return;
    }

    setRowErrorMap((prev) => {
      const next = { ...prev };
      delete next[emp.employeeId];
      return next;
    });
    setSavingMap((prev) => ({ ...prev, [emp.employeeId]: true }));

    try {
      const result = await onSaveAttendance({
        employee: emp,
        date: selectedDate,
        status,
        inTime: nextIn,
        outTime: nextOut,
        allowManualOverride,
      });
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[emp.employeeId];
        return next;
      });
      onToast(
        result.autoApplied
          ? `${emp.name} auto-marked ${result.savedStatus} by hours`
          : `Saved ${emp.name} (${result.savedStatus})`,
        'success',
      );
    } catch (err) {
      const msg = formatUserFriendlyError(err);
      setRowErrorMap((prev) => ({ ...prev, [emp.employeeId]: msg }));
      onToast(msg, 'error');
    } finally {
      setSavingMap((prev) => ({ ...prev, [emp.employeeId]: false }));
    }
  };

  const handleStatusTap = (emp: Employee, status: AttendanceStatus) => {
    const current = getEmployeeDraft(emp.employeeId);
    const isWeekOff = status === 'Week Off';
    const isManualAbsent = status === 'Absent' && !(current?.inTime && current?.outTime);
    const clearTimes = isWeekOff || (isManualAbsent && !canOverrideStatus);
    const nextIn = clearTimes ? '' : isWeekOff ? '' : current?.inTime || '';
    const nextOut = clearTimes ? '' : isWeekOff ? '' : current?.outTime || '';
    const { minutes } = isWeekOff ? { minutes: 0 } : calculateWorkDuration(nextIn, nextOut);
    const autoStatus = !isWeekOff ? getAutoStatusFromMinutes(minutes) : null;

    // Non-primary admins cannot override an automatic status when hours are filled
    if (!canOverrideStatus && autoStatus && !isWeekOff) {
      setDrafts((prev) => ({
        ...prev,
        [emp.employeeId]: {
          status: autoStatus,
          inTime: nextIn,
          outTime: nextOut,
          dirty: false,
        },
      }));
      onToast(`Status is automatic. Only ${PRIMARY_ADMIN_EMAIL} can change it.`, 'error');
      return;
    }

    const isOverride = Boolean(canOverrideStatus && autoStatus && status !== autoStatus && !isWeekOff);
    // If primary admin taps Absent/Week Off explicitly without keeping hours, keep Week Off cleared
    const saveIn = isWeekOff ? '' : nextIn;
    const saveOut = isWeekOff ? '' : nextOut;

    setDrafts((prev) => ({
      ...prev,
      [emp.employeeId]: {
        status,
        inTime: saveIn,
        outTime: saveOut,
        dirty: true,
        manualOverride: isOverride,
      },
    }));
    void persistRecord(emp, status, saveIn, saveOut, isOverride);
  };

  const handleTimeChange = (
    emp: Employee,
    field: 'inTime' | 'outTime',
    value: string,
  ) => {
    const current = getEmployeeDraft(emp.employeeId);
    const baseStatus: AttendanceStatus =
      current && current.status !== 'Week Off' ? current.status : 'Present';
    const nextIn = field === 'inTime' ? value : current?.inTime || '';
    const nextOut = field === 'outTime' ? value : current?.outTime || '';
    const { minutes } = calculateWorkDuration(nextIn, nextOut);
    const autoStatus = getAutoStatusFromMinutes(minutes);
    const status: AttendanceStatus = autoStatus ?? baseStatus;

    setRowErrorMap((prev) => {
      const next = { ...prev };
      delete next[emp.employeeId];
      return next;
    });
    setDrafts((prev) => ({
      ...prev,
      [emp.employeeId]: {
        status,
        inTime: nextIn,
        outTime: nextOut,
        dirty: true,
        manualOverride: false,
      },
    }));
  };

  const handleNowClick = (emp: Employee, field: 'inTime' | 'outTime') => {
    const nowTime = getCurrentTimeString();
    const current = getEmployeeDraft(emp.employeeId);
    const baseStatus: AttendanceStatus =
      current && current.status !== 'Week Off' ? current.status : 'Present';
    const nextIn = field === 'inTime' ? nowTime : current?.inTime || '';
    const nextOut = field === 'outTime' ? nowTime : current?.outTime || '';
    const { minutes } = calculateWorkDuration(nextIn, nextOut);
    const autoStatus = getAutoStatusFromMinutes(minutes);
    const status: AttendanceStatus = autoStatus ?? baseStatus;

    if (field === 'outTime' && !nextIn) {
      setDrafts((prev) => ({
        ...prev,
        [emp.employeeId]: { status, inTime: '', outTime: nowTime, dirty: true },
      }));
      setRowErrorMap((prev) => ({
        ...prev,
        [emp.employeeId]: 'Enter In Time before saving Out Time.',
      }));
      return;
    }

    setDrafts((prev) => ({
      ...prev,
      [emp.employeeId]: {
        status,
        inTime: nextIn,
        outTime: nextOut,
        dirty: true,
        manualOverride: false,
      },
    }));
    void persistRecord(emp, status, nextIn, nextOut, false);
  };

  const handleClearRecord = async (emp: Employee) => {
    setSavingMap((prev) => ({ ...prev, [emp.employeeId]: true }));
    setRowErrorMap((prev) => {
      const next = { ...prev };
      delete next[emp.employeeId];
      return next;
    });
    try {
      await onDeleteAttendance(emp.employeeId, selectedDate);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[emp.employeeId];
        return next;
      });
      onToast(`Cleared attendance for ${emp.name}`, 'success');
    } catch (err) {
      const msg = formatUserFriendlyError(err);
      setRowErrorMap((prev) => ({ ...prev, [emp.employeeId]: msg }));
      onToast(msg, 'error');
    } finally {
      setSavingMap((prev) => ({ ...prev, [emp.employeeId]: false }));
    }
  };

  const handleMarkUnmarkedPresent = async () => {
    const targets = filteredEmployees.filter((emp) => !dailyRecords[emp.employeeId]);
    if (targets.length === 0) return;
    setBulkSaving(true);
    let savedCount = 0;
    try {
      for (const emp of targets) {
        await onSaveAttendance({
          employee: emp,
          date: selectedDate,
          status: 'Present',
          inTime: '',
          outTime: '',
          allowManualOverride: false,
        });
        savedCount += 1;
      }
      onToast(`Marked ${savedCount} unmarked employee${savedCount === 1 ? '' : 's'} Present`, 'success');
    } catch (err) {
      onToast(formatUserFriendlyError(err), 'error');
    } finally {
      setBulkSaving(false);
    }
  };

  const filterTabs: { id: 'All' | DisplayStatus; label: string; count: number }[] = [
    { id: 'All', label: 'All', count: counts.totalEmployees },
    { id: 'Not Marked', label: 'Not Marked', count: counts.notMarked },
    { id: 'Present', label: 'Present', count: counts.present },
    { id: 'Absent', label: 'Absent', count: counts.absent },
    { id: 'Week Off', label: 'Week Off', count: counts.weekOff },
    { id: 'Half Day', label: 'Half Day', count: counts.halfDay },
  ];

  return (
    <div className="space-y-5">
      {/* Header + Date picker */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            Mark Attendance
          </h1>
          <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
            {formatDisplayDate(selectedDate)}
            <span aria-hidden="true" className="mx-2 text-slate-400">·</span>
            <span>Auto: &lt;4h Absent · 4–5h+ Half Day · 9h+ Present</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onDateChange(shiftDateByDays(selectedDate, -1))}
            aria-label="Previous day"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center bg-white border border-slate-300 rounded-xl hover:bg-slate-100 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5 text-slate-700" />
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => e.target.value && onDateChange(e.target.value)}
            aria-label="Attendance date"
            className="flex-1 sm:flex-none min-h-[44px] px-3.5 text-sm font-semibold bg-white border border-slate-300 rounded-xl text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
          <button
            type="button"
            onClick={() => onDateChange(shiftDateByDays(selectedDate, 1))}
            aria-label="Next day"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center bg-white border border-slate-300 rounded-xl hover:bg-slate-100 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5 text-slate-700" />
          </button>
          {!isToday && (
            <button
              type="button"
              onClick={() => onDateChange(today)}
              className="min-h-[44px] px-3.5 text-sm font-semibold bg-slate-900 text-white rounded-xl hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Today
            </button>
          )}
        </div>
      </div>

      {/* Search + Role Filter + Status filters */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="relative sm:col-span-8">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              placeholder="Search by ID, name, role, department, or shift..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-h-[46px] pl-10 pr-4 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
          <div className="sm:col-span-4">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filter by role"
              className="w-full min-h-[46px] px-3.5 text-sm font-medium bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              <option value="All">All Roles</option>
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 max-w-full">
            {filterTabs.map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-[40px] px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl border whitespace-nowrap shrink-0 transition-colors cursor-pointer tabular-nums ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>

          {!loading && filteredEmployees.some((e) => !dailyRecords[e.employeeId]) && (
            <button
              type="button"
              onClick={() => void handleMarkUnmarkedPresent()}
              disabled={bulkSaving}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 text-xs sm:text-sm font-semibold bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white rounded-xl whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Check className="w-4 h-4" />
              {bulkSaving ? 'Marking...' : 'Mark Unmarked Present'}
            </button>
          )}
        </div>
      </div>

      {/* Employee Attendance List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : employees.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-bold text-slate-900 mb-1">No employees yet</h2>
          <p className="text-sm text-slate-600 mb-5">
            Add employees in the Employees tab before marking attendance.
          </p>
          <button
            type="button"
            onClick={() => onNavigateTab('employees')}
            className="min-h-[48px] inline-flex items-center gap-2 px-6 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer"
          >
            Go to Employees
          </button>
        </div>
      ) : filteredEmployees.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <p className="text-sm font-semibold text-slate-700">
            No employees match the current search or status filter.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredEmployees.map((emp) => {
            const savedRecord = dailyRecords[emp.employeeId];
            const draft = getEmployeeDraft(emp.employeeId);
            const activeStatus: AttendanceStatus | null = draft?.status ?? null;
            const inTime = draft?.inTime ?? '';
            const outTime = draft?.outTime ?? '';
            const hasRecordedHours = Boolean(inTime && outTime);
            const duration =
              activeStatus !== 'Week Off'
                ? calculateWorkDuration(inTime, outTime)
                : { minutes: 0, crossesMidnight: false };
            const autoStatus =
              activeStatus !== 'Week Off' ? getAutoStatusFromMinutes(duration.minutes) : null;
            const autoMessage =
              activeStatus !== 'Week Off' ? getAutoStatusMessage(duration.minutes) : null;
            const isOverridden = Boolean(
              autoStatus && activeStatus && activeStatus !== autoStatus,
            );
            const isManualAbsent = activeStatus === 'Absent' && !inTime && !outTime;
            const isTimeDisabled = activeStatus === 'Week Off' || isManualAbsent;
            const showSaveButton = !isTimeDisabled;
            const statusLockedForUser = Boolean(!canOverrideStatus && autoStatus && hasRecordedHours);
            const isDirty = Boolean(draft?.dirty);
            const isSaving = Boolean(savingMap[emp.employeeId]);
            const rowError = rowErrorMap[emp.employeeId];
            const roleLabel = emp.role || DEFAULT_STAFF_ROLE;

            return (
              <article
                key={emp.employeeId}
                className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4"
              >
                {/* Row 1: Identity & current saved status */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                      {emp.name}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                      <span className="font-mono font-medium text-slate-700">
                        {emp.employeeId}
                      </span>
                      <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                      <span className="font-medium text-slate-700">{roleLabel}</span>
                      <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                      <span>{emp.department}</span>
                      <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                      <span>{emp.shift}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <StatusText status={savedRecord ? savedRecord.status : 'Not Marked'} />
                    {savedRecord && (
                      <button
                        type="button"
                        onClick={() => handleClearRecord(emp)}
                        disabled={isSaving}
                        title="Clear attendance record"
                        aria-label={`Clear attendance for ${emp.name}`}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Row 2: 4 large easy-to-tap status buttons */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {ATTENDANCE_STATUSES.map((statusOption) => {
                    const cfg = STATUS_CONFIG[statusOption];
                    const Icon = cfg.icon;
                    const isSelected = activeStatus === statusOption;
                    const locked = statusLockedForUser && !isSelected;
                    return (
                      <button
                        key={statusOption}
                        type="button"
                        onClick={() => handleStatusTap(emp, statusOption)}
                        disabled={isSaving || locked}
                        aria-pressed={isSelected}
                        className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 ${cfg.activeRingClass} ${
                          isSelected
                            ? cfg.activeBgClass
                            : `bg-white border-slate-300 text-slate-700 hover:bg-slate-50`
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{cfg.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Row 3: In Time, Out Time, Now buttons & Auto Working Hours */}
                <div
                  className={`pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-3 items-end ${
                    isTimeDisabled ? 'opacity-60' : ''
                  }`}
                >
                  {/* In Time */}
                  <div className="md:col-span-4 space-y-1.5">
                    <label
                      htmlFor={`in-${emp.employeeId}`}
                      className="block text-xs font-semibold text-slate-600"
                    >
                      In Time
                    </label>
                    <div className="flex gap-2">
                      <input
                        id={`in-${emp.employeeId}`}
                        type="time"
                        value={isTimeDisabled ? '' : inTime}
                        disabled={isTimeDisabled || isSaving}
                        onChange={(e) => handleTimeChange(emp, 'inTime', e.target.value)}
                        className="flex-1 min-h-[46px] px-3 text-sm font-mono bg-white disabled:bg-slate-100 border border-slate-300 rounded-xl text-slate-900 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                      <button
                        type="button"
                        disabled={isTimeDisabled || isSaving}
                        onClick={() => handleNowClick(emp, 'inTime')}
                        className="min-h-[46px] px-3.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 disabled:bg-slate-100 disabled:text-slate-400 text-slate-900 border border-slate-300 rounded-xl whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed transition-colors"
                      >
                        Now
                      </button>
                    </div>
                  </div>

                  {/* Out Time */}
                  <div className="md:col-span-4 space-y-1.5">
                    <label
                      htmlFor={`out-${emp.employeeId}`}
                      className="block text-xs font-semibold text-slate-600"
                    >
                      Out Time
                    </label>
                    <div className="flex gap-2">
                      <input
                        id={`out-${emp.employeeId}`}
                        type="time"
                        value={isTimeDisabled ? '' : outTime}
                        disabled={isTimeDisabled || isSaving}
                        onChange={(e) => handleTimeChange(emp, 'outTime', e.target.value)}
                        className="flex-1 min-h-[46px] px-3 text-sm font-mono bg-white disabled:bg-slate-100 border border-slate-300 rounded-xl text-slate-900 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                      <button
                        type="button"
                        disabled={isTimeDisabled || isSaving}
                        onClick={() => handleNowClick(emp, 'outTime')}
                        className="min-h-[46px] px-3.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 disabled:bg-slate-100 disabled:text-slate-400 text-slate-900 border border-slate-300 rounded-xl whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed transition-colors"
                      >
                        Now
                      </button>
                    </div>
                  </div>

                  {/* Working Hours + Save */}
                  <div className="md:col-span-4 flex items-center justify-between md:justify-end gap-3 pt-1 md:pt-0">
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold text-slate-500">
                        Total Hours
                      </span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <Clock className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                        <span className="font-mono text-sm sm:text-base font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {isTimeDisabled
                            ? 'Disabled'
                            : duration.minutes > 0
                              ? formatMinutesAsHours(duration.minutes)
                              : inTime && !outTime
                                ? 'In progress'
                                : '—'}
                        </span>
                        {!isTimeDisabled && duration.crossesMidnight && (
                          <span
                            title="Night shift crossing midnight"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 whitespace-nowrap"
                          >
                            <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                            +1d
                          </span>
                        )}
                      </div>
                    </div>

                    {showSaveButton && (
                      <button
                        type="button"
                        disabled={isSaving || (!isDirty && Boolean(savedRecord))}
                        onClick={() =>
                          activeStatus &&
                          persistRecord(
                            emp,
                            activeStatus,
                            inTime,
                            outTime,
                            Boolean(isOverridden && canOverrideStatus),
                          )
                        }
                        className={`min-h-[46px] px-4 inline-flex items-center justify-center gap-1.5 text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-default ${
                          isDirty || !savedRecord
                            ? 'bg-slate-900 hover:bg-slate-800 text-white'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {isSaving ? (
                          <span>Saving...</span>
                        ) : isDirty || !savedRecord ? (
                          <>
                            <Save className="w-4 h-4" />
                            Save
                          </>
                        ) : (
                          <>
                            <Check className="w-4 h-4" />
                            Saved
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {isTimeDisabled && activeStatus && (
                  <p className="text-xs text-slate-500">
                    In Time and Out Time are disabled for {activeStatus}.
                  </p>
                )}

                {!isTimeDisabled && autoMessage && (
                  <p
                    className={`text-xs font-medium ${
                      isOverridden
                        ? 'text-slate-600'
                        : autoStatus === 'Present'
                          ? 'text-emerald-700'
                          : autoStatus === 'Absent'
                            ? 'text-red-700'
                            : 'text-orange-700'
                    }`}
                  >
                    {isOverridden
                      ? `Admin override active (auto suggestion from hours: ${autoStatus}).`
                      : autoMessage}
                    {!canOverrideStatus && hasRecordedHours && !isOverridden && (
                      <span className="text-slate-500">
                        {' '}
                        Only {PRIMARY_ADMIN_EMAIL} can change this status.
                      </span>
                    )}
                  </p>
                )}

                {rowError && (
                  <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {rowError}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
