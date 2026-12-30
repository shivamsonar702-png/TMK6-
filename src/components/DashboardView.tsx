import {
  ArrowRight,
  BarChart3,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Plus,
  Users,
} from 'lucide-react';
import { FormEvent, useState } from 'react';
import { formatUserFriendlyError } from '../lib/firebase';
import {
  buildQuickSheetEmployeeInput,
  formatMobileDisplay,
  normalizeMobileNumber,
} from '../lib/staffAuth';
import {
  formatDisplayDate,
  formatMinutesAsHours,
  formatTime12Hour,
  getTodayDateString,
  shiftDateByDays,
} from '../lib/time';
import {
  AttendanceRecord,
  DailyCounts,
  DEFAULT_STAFF_ROLE,
  Employee,
  EmployeeFormInput,
  FIELD_LIMITS,
  NavTab,
  STAFF_ROLES,
  StaffProfile,
  StaffRole,
} from '../types/attendance';
import { DisplayStatus, STATUS_CONFIG, StatusText } from './StatusBadge';

interface DashboardViewProps {
  profile: StaffProfile;
  isCloudAdmin: boolean;
  onConnectCloud: () => void;
  selectedDate: string;
  onDateChange: (date: string) => void;
  employees: Employee[];
  dailyRecords: Record<string, AttendanceRecord>;
  counts: DailyCounts;
  loading: boolean;
  onJumpToAttendance: (statusFilter: 'All' | DisplayStatus) => void;
  onNavigateTab: (tab: NavTab) => void;
  onQuickAddEmployee: (input: EmployeeFormInput) => Promise<void>;
  onToast: (message: string, tone: 'success' | 'error') => void;
}

export function DashboardView({
  profile,
  isCloudAdmin,
  onConnectCloud,
  selectedDate,
  onDateChange,
  employees,
  dailyRecords,
  counts,
  loading,
  onJumpToAttendance,
  onNavigateTab,
  onQuickAddEmployee,
  onToast,
}: DashboardViewProps) {
  const [quickMobile, setQuickMobile] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickRole, setQuickRole] = useState<StaffRole>(DEFAULT_STAFF_ROLE);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickSaving, setQuickSaving] = useState(false);

  const handleQuickAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setQuickError(null);
    const cleanName = quickName.trim();
    const cleanMobile = normalizeMobileNumber(quickMobile);

    if (!cleanName) {
      setQuickError('Enter a name to fill a new row below.');
      return;
    }
    if (quickMobile.trim() && !FIELD_LIMITS.mobilePattern.test(cleanMobile)) {
      setQuickError('Mobile number must be 10 digits (or leave blank).');
      return;
    }

    setQuickSaving(true);
    try {
      const input = buildQuickSheetEmployeeInput(
        { mobile: cleanMobile, name: cleanName, role: quickRole },
        employees,
      );
      await onQuickAddEmployee(input);
      setQuickMobile('');
      setQuickName('');
      onToast(`Row #${employees.length + 1} added: ${input.name} (${input.role})`, 'success');
    } catch (err) {
      const msg = formatUserFriendlyError(err);
      setQuickError(msg);
      onToast(msg, 'error');
    } finally {
      setQuickSaving(false);
    }
  };

  const today = getTodayDateString();
  const isToday = selectedDate === today;
  const markedCount = counts.totalEmployees - counts.notMarked;
  const completionPct =
    counts.totalEmployees > 0 ? Math.round((markedCount / counts.totalEmployees) * 100) : 0;

  const statCards: {
    status: DisplayStatus;
    count: number;
    label: string;
    valueColor: string;
    surfaceClass: string;
  }[] = [
    {
      status: 'Present',
      count: counts.present,
      label: 'Present',
      valueColor: 'text-emerald-700',
      surfaceClass: 'bg-emerald-50/70 border-emerald-200 hover:border-emerald-400',
    },
    {
      status: 'Absent',
      count: counts.absent,
      label: 'Absent',
      valueColor: 'text-red-700',
      surfaceClass: 'bg-red-50/70 border-red-200 hover:border-red-400',
    },
    {
      status: 'Week Off',
      count: counts.weekOff,
      label: 'Week Off',
      valueColor: 'text-blue-700',
      surfaceClass: 'bg-blue-50/70 border-blue-200 hover:border-blue-400',
    },
    {
      status: 'Half Day',
      count: counts.halfDay,
      label: 'Half Day',
      valueColor: 'text-orange-700',
      surfaceClass: 'bg-orange-50/70 border-orange-200 hover:border-orange-400',
    },
    {
      status: 'Not Marked',
      count: counts.notMarked,
      label: 'Not Marked',
      valueColor: 'text-slate-700',
      surfaceClass: 'bg-slate-100/80 border-slate-300 hover:border-slate-500',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Greeting + Date selector */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs sm:text-sm font-medium text-slate-600 mb-1 tabular-nums">
            <span className="font-semibold text-slate-900">{profile.name}</span>
            <span aria-hidden="true" className="mx-1.5 text-slate-400">·</span>
            <span>{profile.role}</span>
            <span aria-hidden="true" className="mx-1.5 text-slate-400">·</span>
            <span>{formatMobileDisplay(profile.mobile)}</span>
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            Daily Overview
          </h1>
          <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
            {formatDisplayDate(selectedDate)}
            <span aria-hidden="true" className="mx-2 text-slate-400">·</span>
            <span>
              {counts.totalEmployees} {counts.totalEmployees === 1 ? 'employee' : 'employees'}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onDateChange(shiftDateByDays(selectedDate, -1))}
            aria-label="Previous day"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5 text-slate-700" />
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => e.target.value && onDateChange(e.target.value)}
            aria-label="Select dashboard date"
            className="flex-1 sm:flex-none min-h-[44px] px-3.5 text-sm font-semibold bg-white border border-slate-300 rounded-xl text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
          <button
            type="button"
            onClick={() => onDateChange(shiftDateByDays(selectedDate, 1))}
            aria-label="Next day"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-5 h-5 text-slate-700" />
          </button>
          {!isToday && (
            <button
              type="button"
              onClick={() => onDateChange(today)}
              className="min-h-[44px] px-3.5 text-sm font-semibold bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Today
            </button>
          )}
        </div>
      </div>

      {/* Subtle cloud sync notice when in device mode */}
      {!isCloudAdmin && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 bg-white border border-slate-200 rounded-xl">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-600">
            <Cloud className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            <span>
              Saving on this device. Connect Google Admin login to sync across all phones.
            </span>
          </div>
          <button
            type="button"
            onClick={onConnectCloud}
            className="min-h-[38px] px-3.5 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            Connect Cloud Sync
          </button>
        </div>
      )}

      {/* 5 daily count cards */}
      <section aria-label="Daily attendance counts">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          {statCards.map((card, idx) => {
            const Icon = STATUS_CONFIG[card.status].icon;
            const spanLastOnMobile = idx === 4 ? 'col-span-2 sm:col-span-1' : '';
            return (
              <button
                key={card.status}
                type="button"
                onClick={() => onJumpToAttendance(card.status)}
                className={`text-left border rounded-2xl p-4 sm:p-5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${card.surfaceClass} ${spanLastOnMobile}`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className={`text-xs sm:text-sm font-semibold ${card.valueColor}`}>
                    {card.label}
                  </span>
                  <Icon className={`w-4 h-4 shrink-0 ${card.valueColor}`} aria-hidden="true" />
                </div>
                <p className={`font-display text-4xl sm:text-5xl font-extrabold leading-none tabular-nums ${card.valueColor}`}>
                  {loading ? '—' : card.count}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Completion bar + Quick Actions */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Marking Progress</h2>
            <p className="text-xs text-slate-600 tabular-nums mt-0.5">
              {markedCount} of {counts.totalEmployees} employees marked ({completionPct}%)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('attendance')}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <CheckSquare className="w-4 h-4" />
              Mark Attendance
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('employees')}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <Users className="w-4 h-4" />
              Employees
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <BarChart3 className="w-4 h-4" />
              Reports &amp; Export
            </button>
          </div>
        </div>
        <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex">
          {counts.totalEmployees > 0 && (
            <>
              <div
                className="bg-emerald-600 h-full transition-all"
                style={{ width: `${(counts.present / counts.totalEmployees) * 100}%` }}
                title={`Present: ${counts.present}`}
              />
              <div
                className="bg-orange-500 h-full transition-all"
                style={{ width: `${(counts.halfDay / counts.totalEmployees) * 100}%` }}
                title={`Half Day: ${counts.halfDay}`}
              />
              <div
                className="bg-blue-600 h-full transition-all"
                style={{ width: `${(counts.weekOff / counts.totalEmployees) * 100}%` }}
                title={`Week Off: ${counts.weekOff}`}
              />
              <div
                className="bg-red-600 h-full transition-all"
                style={{ width: `${(counts.absent / counts.totalEmployees) * 100}%` }}
                title={`Absent: ${counts.absent}`}
              />
            </>
          )}
        </div>
      </section>

      {/* Roster snapshot */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">
            Attendance Summary for {formatDisplayDate(selectedDate)}
          </h2>
          {employees.length > 0 && (
            <button
              type="button"
              onClick={() => onJumpToAttendance('All')}
              className="inline-flex items-center gap-1 text-sm font-semibold text-amber-700 hover:text-amber-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Edit all
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : employees.length === 0 ? (
          <div className="p-8 sm:p-10 text-center">
            <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" aria-hidden="true" />
            <h3 className="text-base font-bold text-slate-900 mb-1">No employees added yet</h3>
            <p className="text-sm text-slate-600 mb-5 max-w-sm mx-auto">
              Add your AMAZON TMK6 team members with their role and shift to start marking
              attendance in one tap.
            </p>
            <button
              type="button"
              onClick={() => onNavigateTab('employees')}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
            >
              <Users className="w-4 h-4" />
              Add First Employee
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-5 pr-2 w-12">#</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4 hidden sm:table-cell">Role / Shift</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 hidden md:table-cell">In / Out</th>
                  <th className="py-3 px-5 text-right">Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((emp, idx) => {
                  const rec = dailyRecords[emp.employeeId];
                  const status: DisplayStatus = rec ? rec.status : 'Not Marked';
                  const hasTimes = Boolean(rec && status !== 'Week Off' && rec.inTime);
                  const roleLabel = emp.role || DEFAULT_STAFF_ROLE;
                  return (
                    <tr
                      key={emp.employeeId}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3.5 pl-5 pr-2 font-mono text-xs font-semibold text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-sm font-semibold text-slate-900">{emp.name}</p>
                        <p className="font-mono text-xs text-slate-500">
                          {emp.employeeId}
                          <span className="sm:hidden font-sans"> · {roleLabel}</span>
                        </p>
                      </td>
                      <td className="py-3.5 px-4 hidden sm:table-cell text-sm text-slate-600">
                        {roleLabel}
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                        {emp.shift}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusText status={status} />
                      </td>
                      <td className="py-3.5 px-4 hidden md:table-cell text-sm text-slate-600 tabular-nums whitespace-nowrap">
                        {hasTimes && rec ? (
                          <>
                            {formatTime12Hour(rec.inTime)}
                            <span className="mx-1 text-slate-400">–</span>
                            {rec.outTime ? formatTime12Hour(rec.outTime) : 'Active'}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono text-sm font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {hasTimes && rec && rec.totalMinutes > 0
                          ? formatMinutesAsHours(rec.totalMinutes)
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Quick inline "Fill Row Below" form */}
        <form
          onSubmit={handleQuickAddSubmit}
          className="border-t border-slate-200 bg-slate-50/80 pl-5 pr-4 sm:pr-5 py-3.5 space-y-2.5"
        >
          <div className="flex flex-col md:flex-row md:items-center gap-2.5">
            <span className="hidden md:inline-flex items-center justify-start w-7 font-mono text-xs font-semibold text-slate-400 tabular-nums shrink-0">
              {employees.length + 1}
            </span>
            <input
              type="tel"
              inputMode="numeric"
              placeholder="Mobile (optional)"
              aria-label="Quick add mobile number"
              value={quickMobile}
              onChange={(e) => {
                setQuickMobile(normalizeMobileNumber(e.target.value));
                setQuickError(null);
              }}
              maxLength={10}
              className="md:w-40 min-h-[42px] px-3 font-mono text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <input
              type="text"
              placeholder="Add staff name to fill row below..."
              aria-label="Quick add staff name"
              value={quickName}
              onChange={(e) => {
                setQuickName(e.target.value);
                setQuickError(null);
              }}
              maxLength={FIELD_LIMITS.nameMax}
              className="flex-1 min-h-[42px] px-3 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <select
              value={quickRole}
              onChange={(e) => setQuickRole(e.target.value as StaffRole)}
              aria-label="Quick add role"
              className="md:w-48 min-h-[42px] px-3 text-sm font-medium bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={quickSaving}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              {quickSaving ? 'Adding...' : 'Add Row'}
            </button>
          </div>
          {quickError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {quickError}
            </p>
          )}
        </form>
      </section>
    </div>
  );
}
