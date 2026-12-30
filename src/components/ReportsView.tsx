import { Download, FileSpreadsheet, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildDetailRows,
  exportToCsv,
  exportToExcel,
  MonthlySummaryRow,
  ReportExportRow,
} from '../lib/exportReports';
import { formatUserFriendlyError } from '../lib/firebase';
import {
  formatDisplayDate,
  formatDisplayMonth,
  formatMinutesAsDecimal,
  formatMinutesAsHours,
  formatTime12Hour,
  getCurrentMonthString,
} from '../lib/time';
import {
  ATTENDANCE_STATUSES,
  AttendanceRecord,
  AttendanceStatus,
  DEFAULT_STAFF_ROLE,
  Employee,
} from '../types/attendance';
import { DisplayStatus, StatusText } from './StatusBadge';

interface ReportsViewProps {
  selectedDate: string;
  onDateChange: (date: string) => void;
  employees: Employee[];
  onFetchDailyReport: (date: string) => Promise<AttendanceRecord[]>;
  onFetchMonthlyReport: (month: string) => Promise<AttendanceRecord[]>;
  onToast: (message: string, tone: 'success' | 'error') => void;
}

type ReportMode = 'daily' | 'monthly';

export function ReportsView({
  selectedDate,
  onDateChange,
  employees,
  onFetchDailyReport,
  onFetchMonthlyReport,
  onToast,
}: ReportsViewProps) {
  const [mode, setMode] = useState<ReportMode>('daily');
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthString());
  const [employeeFilter, setEmployeeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | DisplayStatus>('All');

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === 'daily') {
        const rows = await onFetchDailyReport(selectedDate);
        setRecords(rows);
      } else {
        const rows = await onFetchMonthlyReport(selectedMonth);
        setRecords(rows);
      }
    } catch (err) {
      const msg = formatUserFriendlyError(err);
      setError(msg);
      onToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [mode, selectedDate, selectedMonth, onFetchDailyReport, onFetchMonthlyReport, onToast]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  // Keep status filter valid when switching from Daily to Monthly
  useEffect(() => {
    if (mode === 'monthly' && statusFilter === 'Not Marked') {
      setStatusFilter('All');
    }
  }, [mode, statusFilter]);

  const employeeOptions = useMemo(() => {
    const map = new Map<string, string>();
    employees.forEach((e) => map.set(e.employeeId, e.name));
    records.forEach((r) => {
      if (!map.has(r.employeeId)) map.set(r.employeeId, r.employeeName);
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [employees, records]);

  // Combined rows for Daily report (includes unmarked employees!)
  const dailyCombinedRows = useMemo(() => {
    const recMap = new Map<string, AttendanceRecord>();
    records.forEach((r) => recMap.set(r.employeeDocId, r));

    const combined: {
      key: string;
      date: string;
      employeeId: string;
      employeeName: string;
      role: string;
      department: string;
      shift: string;
      status: DisplayStatus;
      inTime: string;
      outTime: string;
      totalMinutes: number;
    }[] = [];

    employees.forEach((emp) => {
      const rec = recMap.get(emp.employeeId);
      if (rec) {
        recMap.delete(emp.employeeId);
        combined.push({
          key: rec.id,
          date: rec.date,
          employeeId: rec.employeeId,
          employeeName: rec.employeeName,
          role: rec.role || emp.role || DEFAULT_STAFF_ROLE,
          department: rec.department,
          shift: rec.shift,
          status: rec.status,
          inTime: rec.inTime,
          outTime: rec.outTime,
          totalMinutes: rec.totalMinutes,
        });
      } else {
        combined.push({
          key: `${emp.employeeId}_unmarked`,
          date: selectedDate,
          employeeId: emp.employeeId,
          employeeName: emp.name,
          role: emp.role || DEFAULT_STAFF_ROLE,
          department: emp.department,
          shift: emp.shift,
          status: 'Not Marked',
          inTime: '',
          outTime: '',
          totalMinutes: 0,
        });
      }
    });

    // Include historical records for deleted employees if any
    recMap.forEach((rec) => {
      combined.push({
        key: rec.id,
        date: rec.date,
        employeeId: rec.employeeId,
        employeeName: rec.employeeName,
        role: rec.role || DEFAULT_STAFF_ROLE,
        department: rec.department,
        shift: rec.shift,
        status: rec.status,
        inTime: rec.inTime,
        outTime: rec.outTime,
        totalMinutes: rec.totalMinutes,
      });
    });

    return combined.filter((row) => {
      if (employeeFilter !== 'All' && row.employeeId !== employeeFilter) return false;
      if (statusFilter !== 'All' && row.status !== statusFilter) return false;
      return true;
    });
  }, [employees, records, selectedDate, employeeFilter, statusFilter]);

  // Filtered records for Monthly report
  const filteredMonthlyRecords = useMemo(() => {
    return records.filter((rec) => {
      if (employeeFilter !== 'All' && rec.employeeId !== employeeFilter) return false;
      if (statusFilter !== 'All' && rec.status !== statusFilter) return false;
      return true;
    });
  }, [records, employeeFilter, statusFilter]);

  const monthlySummary = useMemo<MonthlySummaryRow[]>(() => {
    const map = new Map<
      string,
      {
        employeeId: string;
        employeeName: string;
        role: string;
        department: string;
        shift: string;
        present: number;
        absent: number;
        weekOff: number;
        halfDay: number;
        totalMinutes: number;
      }
    >();

    filteredMonthlyRecords.forEach((rec) => {
      const existing = map.get(rec.employeeId) || {
        employeeId: rec.employeeId,
        employeeName: rec.employeeName,
        role: rec.role || DEFAULT_STAFF_ROLE,
        department: rec.department,
        shift: rec.shift,
        present: 0,
        absent: 0,
        weekOff: 0,
        halfDay: 0,
        totalMinutes: 0,
      };
      if (rec.status === 'Present') existing.present += 1;
      if (rec.status === 'Absent') existing.absent += 1;
      if (rec.status === 'Week Off') existing.weekOff += 1;
      if (rec.status === 'Half Day') existing.halfDay += 1;
      existing.totalMinutes += rec.totalMinutes;
      map.set(rec.employeeId, existing);
    });

    return Array.from(map.values()).map((s, idx) => ({
      'Sr.': idx + 1,
      'Employee ID': s.employeeId,
      'Employee Name': s.employeeName,
      Role: s.role,
      Department: s.department,
      Shift: s.shift,
      Present: s.present,
      Absent: s.absent,
      'Week Off': s.weekOff,
      'Half Day': s.halfDay,
      'Total Hours': formatMinutesAsHours(s.totalMinutes),
      'Decimal Hours': formatMinutesAsDecimal(s.totalMinutes),
    }));
  }, [filteredMonthlyRecords]);

  const totals = useMemo(() => {
    const activeRows = mode === 'daily' ? dailyCombinedRows : filteredMonthlyRecords;
    let present = 0;
    let absent = 0;
    let weekOff = 0;
    let halfDay = 0;
    let notMarked = 0;
    let totalMinutes = 0;

    activeRows.forEach((r) => {
      if (r.status === 'Present') present += 1;
      else if (r.status === 'Absent') absent += 1;
      else if (r.status === 'Week Off') weekOff += 1;
      else if (r.status === 'Half Day') halfDay += 1;
      else notMarked += 1;
      totalMinutes += r.totalMinutes;
    });

    return { present, absent, weekOff, halfDay, notMarked, totalMinutes, count: activeRows.length };
  }, [mode, dailyCombinedRows, filteredMonthlyRecords]);

  const getExportDetailRows = (): ReportExportRow[] => {
    if (mode === 'daily') {
      return dailyCombinedRows.map((r, idx) => ({
        'Sr.': idx + 1,
        Date: r.date,
        'Employee ID': r.employeeId,
        'Employee Name': r.employeeName,
        Role: r.role,
        Department: r.department,
        Shift: r.shift,
        Status: r.status,
        'In Time': r.inTime || '—',
        'Out Time': r.outTime || '—',
        'Working Hours':
          r.status === 'Week Off' || r.status === 'Not Marked'
            ? '—'
            : r.totalMinutes > 0
              ? formatMinutesAsHours(r.totalMinutes)
              : r.inTime
                ? 'In Progress'
                : '—',
        'Decimal Hours':
          r.status === 'Week Off' || r.status === 'Not Marked'
            ? '0.00'
            : formatMinutesAsDecimal(r.totalMinutes),
      }));
    }
    return buildDetailRows(filteredMonthlyRecords);
  };

  const handleExportExcel = () => {
    const rows = getExportDetailRows();
    if (rows.length === 0) {
      onToast('No records to export for the selected filters.', 'error');
      return;
    }
    const baseName =
      mode === 'daily'
        ? `AMAZON_TMK6_Daily_${selectedDate}`
        : `AMAZON_TMK6_Monthly_${selectedMonth}`;
    exportToExcel({
      filename: baseName,
      sheetName: mode === 'daily' ? selectedDate : `${selectedMonth} Entries`,
      detailRows: rows,
      summaryRows: mode === 'monthly' ? monthlySummary : undefined,
    });
    onToast(`Downloaded ${baseName}.xlsx`, 'success');
  };

  const handleExportCsv = () => {
    const rows = getExportDetailRows();
    if (rows.length === 0) {
      onToast('No records to export for the selected filters.', 'error');
      return;
    }
    const baseName =
      mode === 'daily'
        ? `AMAZON_TMK6_Daily_${selectedDate}`
        : `AMAZON_TMK6_Monthly_${selectedMonth}`;
    exportToCsv(baseName, rows as unknown as Record<string, string | number>[]);
    onToast(`Downloaded ${baseName}.csv`, 'success');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            Reports
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {mode === 'daily'
              ? formatDisplayDate(selectedDate)
              : formatDisplayMonth(selectedMonth)}
            <span aria-hidden="true" className="mx-2 text-slate-400">·</span>
            <span className="tabular-nums">
              {totals.count} {totals.count === 1 ? 'row' : 'rows'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={loading || totals.count === 0}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 px-4 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || totals.count === 0}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Mode toggle + filters */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Segmented Daily / Monthly control */}
          <div className="inline-flex p-1 bg-slate-100 rounded-xl w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setMode('daily')}
              className={`flex-1 sm:flex-none min-h-[42px] px-5 text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'daily'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daily Report
            </button>
            <button
              type="button"
              onClick={() => setMode('monthly')}
              className={`flex-1 sm:flex-none min-h-[42px] px-5 text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'monthly'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly Report
            </button>
          </div>

          <div className="flex items-center gap-2">
            {mode === 'daily' ? (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => e.target.value && onDateChange(e.target.value)}
                aria-label="Report date"
                className="flex-1 sm:flex-none min-h-[44px] px-3.5 text-sm font-semibold bg-white border border-slate-300 rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            ) : (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                aria-label="Report month"
                className="flex-1 sm:flex-none min-h-[44px] px-3.5 text-sm font-semibold bg-white border border-slate-300 rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            )}
            <button
              type="button"
              onClick={() => void loadReport()}
              disabled={loading}
              aria-label="Refresh report"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center bg-white border border-slate-300 hover:bg-slate-100 rounded-xl cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 text-slate-700 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label
              htmlFor="report-emp-filter"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Filter by Employee
            </label>
            <select
              id="report-emp-filter"
              value={employeeFilter}
              onChange={(e) => setEmployeeFilter(e.target.value)}
              className="w-full min-h-[44px] px-3.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              <option value="All">All Employees</option>
              {employeeOptions.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.id})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="report-status-filter"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Filter by Status
            </label>
            <select
              id="report-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | DisplayStatus)}
              className="w-full min-h-[44px] px-3.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              <option value="All">All Statuses</option>
              {ATTENDANCE_STATUSES.map((st: AttendanceStatus) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
              {mode === 'daily' && <option value="Not Marked">Not Marked</option>}
            </select>
          </div>
        </div>
      </section>

      {/* Summary metric row */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3.5">
          <p className="text-xs font-semibold text-emerald-700">Present</p>
          <p className="font-display text-3xl font-extrabold text-emerald-700 tabular-nums mt-1">
            {totals.present}
          </p>
        </div>
        <div className="bg-red-50/70 border border-red-200 rounded-2xl p-3.5">
          <p className="text-xs font-semibold text-red-700">Absent</p>
          <p className="font-display text-3xl font-extrabold text-red-700 tabular-nums mt-1">
            {totals.absent}
          </p>
        </div>
        <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-3.5">
          <p className="text-xs font-semibold text-blue-700">Week Off</p>
          <p className="font-display text-3xl font-extrabold text-blue-700 tabular-nums mt-1">
            {totals.weekOff}
          </p>
        </div>
        <div className="bg-orange-50/70 border border-orange-200 rounded-2xl p-3.5">
          <p className="text-xs font-semibold text-orange-700">Half Day</p>
          <p className="font-display text-3xl font-extrabold text-orange-700 tabular-nums mt-1">
            {totals.halfDay}
          </p>
        </div>
        {mode === 'daily' ? (
          <div className="bg-slate-100 border border-slate-300 rounded-2xl p-3.5">
            <p className="text-xs font-semibold text-slate-700">Not Marked</p>
            <p className="font-display text-3xl font-extrabold text-slate-700 tabular-nums mt-1">
              {totals.notMarked}
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
            <p className="text-xs font-semibold text-slate-600">Employees</p>
            <p className="font-display text-3xl font-extrabold text-slate-900 tabular-nums mt-1">
              {monthlySummary.length}
            </p>
          </div>
        )}
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
          <p className="text-xs font-semibold text-slate-600">Total Hours</p>
          <p className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums mt-1 whitespace-nowrap">
            {formatMinutesAsHours(totals.totalMinutes)}
          </p>
        </div>
      </section>

      {error && (
        <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-2xl text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Monthly Employee Summary Table */}
      {mode === 'monthly' && !loading && monthlySummary.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">
              Employee Summary — {formatDisplayMonth(selectedMonth)}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-5">Employee</th>
                  <th className="py-3 px-3 text-right text-emerald-700">P</th>
                  <th className="py-3 px-3 text-right text-red-700">A</th>
                  <th className="py-3 px-3 text-right text-blue-700">WO</th>
                  <th className="py-3 px-3 text-right text-orange-700">HD</th>
                  <th className="py-3 px-5 text-right">Total Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlySummary.map((s) => (
                  <tr key={s['Employee ID']} className="hover:bg-slate-50/80">
                    <td className="py-3 px-5">
                      <p className="text-sm font-semibold text-slate-900">{s['Employee Name']}</p>
                      <p className="font-mono text-xs text-slate-500">
                        {s['Employee ID']}
                        <span className="font-sans"> · {s.Role} · {s.Shift}</span>
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                      {s.Present}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-sm font-semibold text-red-700 tabular-nums">
                      {s.Absent}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-sm font-semibold text-blue-700 tabular-nums">
                      {s['Week Off']}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-sm font-semibold text-orange-700 tabular-nums">
                      {s['Half Day']}
                    </td>
                    <td className="py-3 px-5 text-right font-mono text-sm font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {s['Total Hours']}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Detailed Entries Table */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">
            {mode === 'daily'
              ? `Daily Report — ${formatDisplayDate(selectedDate)}`
              : `Detailed Entries — ${formatDisplayMonth(selectedMonth)}`}
          </h2>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : (mode === 'daily' ? dailyCombinedRows : filteredMonthlyRecords).length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-600">
            No attendance records found for the selected period and filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-5 pr-2 w-12">#</th>
                  {mode === 'monthly' && <th className="py-3 px-4">Date</th>}
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4 hidden sm:table-cell">Role / Shift</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 hidden md:table-cell">In / Out</th>
                  <th className="py-3 px-5 text-right">Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(mode === 'daily' ? dailyCombinedRows : filteredMonthlyRecords).map((row, idx) => {
                  const rowKey = 'key' in row ? row.key : row.id;
                  const hasTimes =
                    row.status !== 'Week Off' &&
                    row.status !== 'Not Marked' &&
                    Boolean(row.inTime);
                  return (
                    <tr key={rowKey} className="hover:bg-slate-50/80">
                      <td className="py-3 pl-5 pr-2 font-mono text-xs font-semibold text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      {mode === 'monthly' && (
                        <td className="py-3 px-4 font-mono text-xs sm:text-sm text-slate-700 tabular-nums whitespace-nowrap">
                          {row.date}
                        </td>
                      )}
                      <td className="py-3 px-4">
                        <p className="text-sm font-semibold text-slate-900">{row.employeeName}</p>
                        <p className="font-mono text-xs text-slate-500">{row.employeeId}</p>
                      </td>
                      <td className="py-3 px-4 hidden sm:table-cell text-sm text-slate-600">
                        {row.role || DEFAULT_STAFF_ROLE}
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                        {row.shift}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={row.status} />
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell text-sm text-slate-600 tabular-nums whitespace-nowrap">
                        {hasTimes ? (
                          <>
                            {formatTime12Hour(row.inTime)}
                            <span className="mx-1 text-slate-400">–</span>
                            {row.outTime ? formatTime12Hour(row.outTime) : 'Active'}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-5 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {hasTimes && row.totalMinutes > 0
                          ? formatMinutesAsHours(row.totalMinutes)
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
