import { Copy, Download, FileSpreadsheet, FileText, Printer, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AttendanceDoc, EmployeeDoc } from '../../types/workforce';
import { formatUserFriendlyError } from '../../lib/firebase';
import { exportSheetToExcel, exportSheetToPdf } from '../../lib/reportExports';
import {
  calculateAttendancePercentage,
  formatCopyableAttendanceReport,
  getCurrentMonthIso,
  getTodayIso,
  summarizeAttendanceByEmployee,
} from '../../lib/workforce';
import { fetchAttendanceByDateRange, fetchAttendanceByMonth } from '../../lib/workforceService';
import { AttendanceStatusBadge } from '../PortalBadges';

interface AdminReportsViewProps {
  mode: 'daily' | 'monthly';
  employees: EmployeeDoc[];
  onToast: (type: 'success' | 'error', message: string) => void;
}

type RangePreset = 'daily' | 'weekly' | 'custom';

function subtractDays(dateIso: string, days: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function AdminReportsView({ mode, employees, onToast }: AdminReportsViewProps) {
  const today = getTodayIso();
  const [preset, setPreset] = useState<RangePreset>('daily');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthIso());
  const [employeeFilter, setEmployeeFilter] = useState('all');
  const [records, setRecords] = useState<AttendanceDoc[]>([]);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data =
        mode === 'monthly'
          ? await fetchAttendanceByMonth(selectedMonth)
          : await fetchAttendanceByDateRange(startDate, endDate);
      setRecords(data);
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [mode, selectedMonth, startDate, endDate, onToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handlePreset = (next: RangePreset) => {
    setPreset(next);
    if (next === 'daily') {
      setStartDate(today);
      setEndDate(today);
    } else if (next === 'weekly') {
      setStartDate(subtractDays(today, 6));
      setEndDate(today);
    }
  };

  const filteredRecords = useMemo(() => {
    if (employeeFilter === 'all') return records;
    return records.filter((r) => r.employeeId === employeeFilter);
  }, [records, employeeFilter]);

  const employeeSummaries = useMemo(() => {
    const scopeEmps =
      employeeFilter === 'all'
        ? employees
        : employees.filter((e) => e.employeeId === employeeFilter);
    return summarizeAttendanceByEmployee(filteredRecords, scopeEmps);
  }, [filteredRecords, employees, employeeFilter]);

  const totals = useMemo(() => {
    const present = filteredRecords.filter((r) => r.status === 'Present').length;
    const absent = filteredRecords.filter((r) => r.status === 'Absent').length;
    const weekoff = filteredRecords.filter((r) => r.status === 'Weekoff').length;
    const pct = calculateAttendancePercentage(present, absent);
    return { present, absent, weekoff, pct, total: filteredRecords.length };
  }, [filteredRecords]);

  const reportTitle =
    mode === 'monthly' ? `Monthly Attendance Report (${selectedMonth})` : `Attendance Report`;
  const reportSubtitle =
    mode === 'monthly'
      ? `Month: ${selectedMonth} · Facility: TMK6`
      : `Range: ${startDate} to ${endDate} · Facility: TMK6`;

  const handleExcel = () => {
    if (mode === 'monthly') {
      exportSheetToExcel({
        filename: `TMK6_Monthly_Attendance_${selectedMonth}`,
        sheetName: 'Monthly Summary',
        rows: employeeSummaries.map((s) => ({
          'Employee ID': s.employeeId,
          'Employee Name': s.employeeName,
          Designation: s.designation,
          Shift: s.shiftName,
          Present: s.present,
          Absent: s.absent,
          Weekoff: s.weekoff,
          'Total Marked': s.totalMarked,
          'Attendance %': `${s.attendancePct}%`,
        })),
        summarySheetName: 'Raw Logs',
        summaryRows: filteredRecords.map((r) => ({
          Date: r.date,
          'Employee ID': r.employeeId,
          Name: r.employeeName,
          Designation: r.designation,
          Status: r.status,
          Shift: r.shiftName,
          'Marked By': r.markedByEmail || r.markedBy,
        })),
      });
    } else {
      exportSheetToExcel({
        filename: `TMK6_Attendance_${startDate}_to_${endDate}`,
        sheetName: 'Attendance',
        rows: filteredRecords.map((r) => ({
          Date: r.date,
          'Employee ID': r.employeeId,
          Name: r.employeeName,
          Designation: r.designation,
          Status: r.status,
          Shift: r.shiftName,
          'Marked By': r.markedByEmail || r.markedBy,
        })),
        summarySheetName: 'Summary',
        summaryRows: employeeSummaries.map((s) => ({
          'Employee ID': s.employeeId,
          Name: s.employeeName,
          Present: s.present,
          Absent: s.absent,
          Weekoff: s.weekoff,
          'Attendance %': `${s.attendancePct}%`,
        })),
      });
    }
    onToast('success', 'Excel report downloaded.');
  };

  const handlePdf = () => {
    if (mode === 'monthly') {
      exportSheetToPdf({
        filename: `TMK6_Monthly_Attendance_${selectedMonth}`,
        title: reportTitle,
        subtitle: reportSubtitle,
        columns: ['ID', 'Name', 'Designation', 'Shift', 'Present', 'Absent', 'Weekoff', '%'],
        rows: employeeSummaries.map((s) => [
          s.employeeId,
          s.employeeName,
          s.designation,
          s.shiftName,
          s.present,
          s.absent,
          s.weekoff,
          `${s.attendancePct}%`,
        ]),
      });
    } else {
      exportSheetToPdf({
        filename: `TMK6_Attendance_${startDate}_to_${endDate}`,
        title: reportTitle,
        subtitle: reportSubtitle,
        columns: ['Date', 'ID', 'Name', 'Designation', 'Status', 'Shift'],
        rows: filteredRecords.map((r) => [
          r.date,
          r.employeeId,
          r.employeeName,
          r.designation,
          r.status,
          r.shiftName,
        ]),
      });
    }
    onToast('success', 'PDF report downloaded.');
  };

  const handleCopy = async () => {
    const text =
      mode === 'monthly'
        ? [
            `*${reportTitle}*`,
            reportSubtitle,
            `Overall: Present ${totals.present} | Absent ${totals.absent} | Weekoff ${totals.weekoff} | ${totals.pct}%`,
            '----------------------------------------',
            ...employeeSummaries.map(
              (s) =>
                `${s.employeeId} | ${s.employeeName} | P:${s.present} A:${s.absent} WO:${s.weekoff} | ${s.attendancePct}%`,
            ),
          ].join('\n')
        : formatCopyableAttendanceReport({
            title: reportTitle,
            subtitle: reportSubtitle,
            rows: filteredRecords.map((r) => ({
              date: r.date,
              employeeId: r.employeeId,
              employeeName: r.employeeName,
              designation: r.designation,
              status: r.status,
              shiftName: r.shiftName,
            })),
          });
    try {
      await navigator.clipboard.writeText(text);
      onToast('success', 'Attendance report copied to clipboard.');
    } catch {
      onToast('error', 'Could not access clipboard. Try PDF or Excel export.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Filters & Export Toolbar */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            {mode === 'monthly' ? (
              <div>
                <label
                  htmlFor="report-month"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Select Month
                </label>
                <input
                  id="report-month"
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                  className="min-h-[42px] px-3 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                />
              </div>
            ) : (
              <>
                <div className="flex gap-1.5">
                  {(['daily', 'weekly', 'custom'] as RangePreset[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handlePreset(p)}
                      className={`min-h-[42px] px-3 rounded-xl text-xs font-bold border capitalize cursor-pointer ${
                        preset === p
                          ? 'bg-[#232F3E] text-white border-[#232F3E]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">From</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setPreset('custom');
                      setStartDate(e.target.value);
                    }}
                    className="min-h-[42px] px-3 text-sm font-mono border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">To</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => {
                      setPreset('custom');
                      setEndDate(e.target.value);
                    }}
                    className="min-h-[42px] px-3 text-sm font-mono border border-slate-300 rounded-xl"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Employee</label>
              <select
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="min-h-[42px] px-3 text-sm border border-slate-300 rounded-xl bg-white"
              >
                <option value="all">All Employees</option>
                {employees.map((e) => (
                  <option key={e.employeeId} value={e.employeeId}>
                    {e.employeeId} – {e.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="min-h-[42px] px-3 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={handleExcel}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Download Excel
          </button>
          <button
            type="button"
            onClick={handlePdf}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#232F3E] hover:bg-[#131921] text-white text-xs font-bold cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print Report
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#FF9900] hover:bg-[#e68a00] text-[#131921] text-xs font-bold cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            Copy Report
          </button>
        </div>
      </section>

      {/* Print Header */}
      <div className="hidden print:block mb-4">
        <h2 className="text-xl font-bold text-[#131921]">
          Amazon Now – TMK6 Employee Management Portal
        </h2>
        <p className="text-sm text-slate-700">
          {reportTitle} · {reportSubtitle}
        </p>
      </div>

      {/* Summary KPIs */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <SummaryCard label="Present" value={totals.present} color="text-emerald-700" />
        <SummaryCard label="Absent" value={totals.absent} color="text-red-700" />
        <SummaryCard label="Weekoff" value={totals.weekoff} color="text-blue-700" />
        <SummaryCard label="Attendance %" value={`${totals.pct}%`} color="text-[#c26d00]" />
      </section>

      {/* Data Table */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">{reportTitle}</h3>
          <span className="text-xs text-slate-500 inline-flex items-center gap-1">
            <Download className="w-3.5 h-3.5" />
            {mode === 'monthly' ? `${employeeSummaries.length} employees` : `${filteredRecords.length} records`}
          </span>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-10 text-center text-sm text-slate-500">Loading attendance data...</div>
          ) : mode === 'monthly' ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                  <th className="py-3 px-4 font-bold">Employee ID</th>
                  <th className="py-3 px-4 font-bold">Name</th>
                  <th className="py-3 px-4 font-bold">Designation</th>
                  <th className="py-3 px-4 font-bold">Shift</th>
                  <th className="py-3 px-4 font-bold text-right">Present</th>
                  <th className="py-3 px-4 font-bold text-right">Absent</th>
                  <th className="py-3 px-4 font-bold text-right">Weekoff</th>
                  <th className="py-3 px-4 font-bold text-right">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {employeeSummaries.map((s) => (
                  <tr key={s.employeeId} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-[#131921]">
                      {s.employeeId}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{s.employeeName}</td>
                    <td className="py-3 px-4 text-slate-600">{s.designation}</td>
                    <td className="py-3 px-4 text-slate-700">{s.shiftName}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700">
                      {s.present}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-red-700">
                      {s.absent}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-blue-700">
                      {s.weekoff}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-[#131921]">
                      {s.attendancePct}%
                    </td>
                  </tr>
                ))}
                {employeeSummaries.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                      No monthly attendance data found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                  <th className="py-3 px-4 font-bold">Date</th>
                  <th className="py-3 px-4 font-bold">Employee ID</th>
                  <th className="py-3 px-4 font-bold">Name</th>
                  <th className="py-3 px-4 font-bold">Designation</th>
                  <th className="py-3 px-4 font-bold">Status</th>
                  <th className="py-3 px-4 font-bold">Shift</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredRecords.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">{r.date}</td>
                    <td className="py-3 px-4 font-mono font-semibold text-[#131921]">
                      {r.employeeId}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{r.employeeName}</td>
                    <td className="py-3 px-4 text-slate-600">{r.designation}</td>
                    <td className="py-3 px-4">
                      <AttendanceStatusBadge status={r.status} />
                    </td>
                    <td className="py-3 px-4 text-slate-700">{r.shiftName}</td>
                  </tr>
                ))}
                {filteredRecords.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                      No attendance records found for this range.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}

function SummaryCard({ label, value, color }: { label: string; value: string | number; color: string }) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4">
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className={`font-display text-3xl font-extrabold tabular-nums mt-1 ${color}`}>{value}</p>
    </div>
  );
}
