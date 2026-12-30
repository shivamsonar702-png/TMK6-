import * as XLSX from 'xlsx';
import { AttendanceRecord, AttendanceStatus } from '../types/attendance';
import { formatMinutesAsDecimal, formatMinutesAsHours } from './time';

export interface ReportExportRow {
  'Sr.': number;
  Date: string;
  'Employee ID': string;
  'Employee Name': string;
  Role: string;
  Department: string;
  Shift: string;
  Status: AttendanceStatus | 'Not Marked';
  'In Time': string;
  'Out Time': string;
  'Working Hours': string;
  'Decimal Hours': string;
}

export interface MonthlySummaryRow {
  'Sr.': number;
  'Employee ID': string;
  'Employee Name': string;
  Role: string;
  Department: string;
  Shift: string;
  Present: number;
  Absent: number;
  'Week Off': number;
  'Half Day': number;
  'Total Hours': string;
  'Decimal Hours': string;
}

export function buildDetailRows(records: AttendanceRecord[]): ReportExportRow[] {
  return records.map((r, idx) => ({
    'Sr.': idx + 1,
    Date: r.date,
    'Employee ID': r.employeeId,
    'Employee Name': r.employeeName,
    Role: r.role || 'Picker / Packer',
    Department: r.department,
    Shift: r.shift,
    Status: r.status,
    'In Time': r.inTime || '—',
    'Out Time': r.outTime || '—',
    'Working Hours':
      r.status === 'Week Off'
        ? '—'
        : r.totalMinutes > 0
          ? formatMinutesAsHours(r.totalMinutes)
          : r.inTime
            ? 'In Progress'
            : '—',
    'Decimal Hours':
      r.status === 'Week Off'
        ? '0.00'
        : formatMinutesAsDecimal(r.totalMinutes),
  }));
}

export function exportToExcel(params: {
  filename: string;
  sheetName: string;
  detailRows: ReportExportRow[];
  summaryRows?: MonthlySummaryRow[];
}): void {
  const wb = XLSX.utils.book_new();
  const detailSheet = XLSX.utils.json_to_sheet(params.detailRows);
  detailSheet['!cols'] = [
    { wch: 6 },
    { wch: 12 },
    { wch: 14 },
    { wch: 24 },
    { wch: 18 },
    { wch: 16 },
    { wch: 14 },
    { wch: 12 },
    { wch: 10 },
    { wch: 10 },
    { wch: 14 },
    { wch: 13 },
  ];
  XLSX.utils.book_append_sheet(wb, detailSheet, params.sheetName.slice(0, 31));

  if (params.summaryRows && params.summaryRows.length > 0) {
    const summarySheet = XLSX.utils.json_to_sheet(params.summaryRows);
    summarySheet['!cols'] = [
      { wch: 6 },
      { wch: 14 },
      { wch: 24 },
      { wch: 18 },
      { wch: 16 },
      { wch: 14 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 14 },
      { wch: 13 },
    ];
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Monthly Summary');
  }

  XLSX.writeFile(wb, `${params.filename}.xlsx`);
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportToCsv(filename: string, rows: Record<string, string | number>[]): void {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => headers.map((h) => escapeCsvCell(row[h] ?? '')).join(',')),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
