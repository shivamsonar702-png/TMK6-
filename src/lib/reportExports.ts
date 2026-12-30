import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

export interface GenericSheetRow {
  [key: string]: string | number;
}

export function exportSheetToExcel(params: {
  filename: string;
  sheetName: string;
  rows: GenericSheetRow[];
  summarySheetName?: string;
  summaryRows?: GenericSheetRow[];
}): void {
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.json_to_sheet(params.rows);
  XLSX.utils.book_append_sheet(wb, sheet, params.sheetName.slice(0, 31));

  if (params.summaryRows && params.summaryRows.length > 0) {
    const summarySheet = XLSX.utils.json_to_sheet(params.summaryRows);
    XLSX.utils.book_append_sheet(
      wb,
      summarySheet,
      (params.summarySheetName || 'Summary').slice(0, 31),
    );
  }

  XLSX.writeFile(wb, `${params.filename}.xlsx`);
}

export function exportSheetToPdf(params: {
  filename: string;
  title: string;
  subtitle: string;
  columns: string[];
  rows: Array<Array<string | number>>;
}): void {
  const doc = new jsPDF({ orientation: params.columns.length > 6 ? 'landscape' : 'portrait' });

  doc.setFillColor(19, 25, 33);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 24, 'F');
  doc.setTextColor(255, 153, 0);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('AMAZON NOW – TMK6 EMPLOYEE MANAGEMENT PORTAL', 14, 10);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text(params.title, 14, 18);

  doc.setTextColor(71, 85, 105);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(params.subtitle, 14, 31);

  autoTable(doc, {
    startY: 36,
    head: [params.columns],
    body: params.rows.map((r) => r.map((v) => String(v))),
    headStyles: {
      fillColor: [35, 47, 62],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14 },
  });

  doc.save(`${params.filename}.pdf`);
}
