import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock3,
  Eraser,
  Search,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  AttendanceDoc,
  EmployeeDoc,
  PortalAttendanceStatus,
  ShiftDoc,
  ShiftScheduleDoc,
} from '../../types/workforce';
import { formatUserFriendlyError } from '../../lib/firebase';
import {
  formatTime12Hr,
  formatWorkedDuration,
  getDayAndMonthLabels,
  resolveEmployeeShiftForDate,
} from '../../lib/workforce';
import {
  bulkMarkAttendance,
  clearAttendanceRecord,
  markAttendanceRecord,
} from '../../lib/workforceService';
import { EmployeeMascot } from '../EmployeeMascot';
import { AttendanceStatusBadge, DisplayAttendanceStatus } from '../PortalBadges';

interface AdminAttendanceViewProps {
  selectedDate: string;
  onDateChange: (date: string) => void;
  employees: EmployeeDoc[];
  shifts: ShiftDoc[];
  dailyRecords: Record<string, AttendanceDoc>;
  dailySchedules: Record<string, ShiftScheduleDoc>;
  onToast: (type: 'success' | 'error', message: string) => void;
}

export function AdminAttendanceView({
  selectedDate,
  onDateChange,
  employees,
  shifts,
  dailyRecords,
  dailySchedules,
  onToast,
}: AdminAttendanceViewProps) {
  const [search, setSearch] = useState('');
  const [shiftFilter, setShiftFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DisplayAttendanceStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmBulk, setConfirmBulk] = useState<PortalAttendanceStatus | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const dateMeta = getDayAndMonthLabels(selectedDate);
  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeEmployees.filter((emp) => {
      const effectiveShift = resolveEmployeeShiftForDate({
        employee: emp,
        date: selectedDate,
        schedulesByKey: dailySchedules,
        shifts,
      });
      if (shiftFilter !== 'all' && effectiveShift.shiftId !== shiftFilter) return false;
      const rec = dailyRecords[emp.employeeId];
      const displayStatus: DisplayAttendanceStatus = rec ? rec.status : 'Not Marked';
      if (statusFilter !== 'all' && displayStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        emp.employeeId.toLowerCase().includes(q) ||
        emp.name.toLowerCase().includes(q) ||
        emp.designation.toLowerCase().includes(q)
      );
    });
  }, [activeEmployees, dailyRecords, dailySchedules, shifts, selectedDate, search, shiftFilter, statusFilter]);

  const handleMarkOne = async (emp: EmployeeDoc, status: PortalAttendanceStatus) => {
    setBusyId(emp.employeeId);
    try {
      await markAttendanceRecord({ employee: emp, date: selectedDate, status });
      onToast('success', `${emp.employeeId} marked ${status} for ${selectedDate}.`);
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleClearOne = async (emp: EmployeeDoc) => {
    if (!dailyRecords[emp.employeeId]) return;
    setBusyId(emp.employeeId);
    try {
      await clearAttendanceRecord(emp.employeeId, selectedDate);
      onToast('success', `Cleared attendance for ${emp.employeeId} on ${selectedDate}.`);
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmBulk = async () => {
    if (!confirmBulk) return;
    setBulkBusy(true);
    try {
      const count = await bulkMarkAttendance({
        employees: filtered,
        date: selectedDate,
        status: confirmBulk,
      });
      onToast('success', `Bulk marked ${count} employees as ${confirmBulk} on ${selectedDate}.`);
      setConfirmBulk(null);
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Date & Filters */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end gap-4 justify-between">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div>
              <label
                htmlFor="att-date-picker"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Select Attendance Date
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="att-date-picker"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => e.target.value && onDateChange(e.target.value)}
                  className="min-h-[44px] pl-9 pr-3 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                />
              </div>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                Day &amp; Month
              </p>
              <p className="text-sm font-bold text-[#131921]">
                {dateMeta.dayName} · {dateMeta.monthName}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={() => setConfirmBulk('Present')}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              Mark Filtered Present
            </button>
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={() => setConfirmBulk('Absent')}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              Mark Filtered Absent
            </button>
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={() => setConfirmBulk('Weekoff')}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
            >
              <Clock3 className="w-4 h-4" />
              Mark Filtered Weekoff
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search employee name or ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full min-h-[42px] pl-10 pr-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
            />
          </div>
          <select
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value)}
            aria-label="Filter by shift"
            className="min-h-[42px] px-3 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
          >
            <option value="all">All Shifts</option>
            {shifts.map((s) => (
              <option key={s.shiftId} value={s.shiftId}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | DisplayAttendanceStatus)}
            aria-label="Filter by attendance status"
            className="min-h-[42px] px-3 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
          >
            <option value="all">All Statuses</option>
            <option value="Present">Present</option>
            <option value="Half Day">Half Day</option>
            <option value="Absent">Absent</option>
            <option value="Weekoff">Weekoff</option>
            <option value="Not Marked">Not Marked</option>
          </select>
        </div>
      </section>

      {/* Attendance Table */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#232F3E] text-white text-[11px] uppercase tracking-wider">
                <th className="py-3.5 px-4 font-bold">Employee ID</th>
                <th className="py-3.5 px-4 font-bold">Name</th>
                <th className="py-3.5 px-4 font-bold">Designation</th>
                <th className="py-3.5 px-4 font-bold">Status</th>
                <th className="py-3.5 px-4 font-bold">Shift</th>
                <th className="py-3.5 px-4 font-bold text-right">Quick Mark</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((emp) => {
                const rec = dailyRecords[emp.employeeId];
                const effectiveShift = resolveEmployeeShiftForDate({
                  employee: emp,
                  date: selectedDate,
                  schedulesByKey: dailySchedules,
                  shifts,
                });
                const isOpenPunch = Boolean(rec?.punchInTime && !rec?.punchOutTime);
                const status: DisplayAttendanceStatus = isOpenPunch
                  ? 'Punched In'
                  : rec
                    ? rec.status
                    : 'Not Marked';
                const isBusy = busyId === emp.employeeId;

                return (
                  <tr key={emp.employeeId} className="hover:bg-slate-50">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <EmployeeMascot employeeId={emp.employeeId} size="sm" />
                        <span className="font-mono font-semibold text-[#131921]">
                          {emp.employeeId}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-slate-900">{emp.name}</p>
                      {(rec?.punchInTime || rec?.punchOutTime) && (
                        <p className="text-[11px] font-mono text-slate-600 mt-0.5">
                          In: {formatTime12Hr(rec.punchInTime)} · Out: {formatTime12Hr(rec.punchOutTime)}
                          {rec.workedMinutes ? ` (${formatWorkedDuration(rec.workedMinutes)})` : ''}
                        </p>
                      )}
                      {rec?.markedByEmail && (
                        <p className="text-[11px] text-slate-500">
                          Updated by {rec.markedByEmail}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">{emp.designation}</td>
                    <td className="py-3.5 px-4">
                      <AttendanceStatusBadge status={status} />
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-medium text-slate-800">{effectiveShift.shiftName}</span>
                      {effectiveShift.isOverride && (
                        <span className="ml-1.5 text-[10px] font-bold text-[#9a5700] bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                          Scheduled
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        {(['Present', 'Half Day', 'Absent', 'Weekoff'] as PortalAttendanceStatus[]).map(
                          (opt) => {
                            const active = rec?.status === opt && !isOpenPunch;
                            const activeStyle =
                              opt === 'Present'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : opt === 'Half Day'
                                  ? 'bg-amber-500 text-white border-amber-500'
                                  : opt === 'Absent'
                                    ? 'bg-red-600 text-white border-red-600'
                                    : 'bg-blue-600 text-white border-blue-600';
                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleMarkOne(emp, opt)}
                                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                                  active
                                    ? activeStyle
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          },
                        )}
                        {rec && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleClearOne(emp)}
                            title="Clear to Not Marked"
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                          >
                            <Eraser className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    No active employees match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bulk Confirmation Modal */}
      {confirmBulk && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Confirm Bulk Update</h3>
                <p className="text-sm text-slate-600 mt-1">
                  This will mark <strong>{filtered.length}</strong> active employees as{' '}
                  <strong>{confirmBulk}</strong> for <strong>{selectedDate}</strong> ({dateMeta.dayName}).
                  Every change is recorded in the audit log with your admin ID.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setConfirmBulk(null)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleConfirmBulk()}
                className="min-h-[42px] px-5 rounded-xl bg-[#232F3E] hover:bg-[#131921] disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
              >
                {bulkBusy ? 'Updating...' : `Confirm Mark ${confirmBulk}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
