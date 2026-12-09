import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

export interface ReportTableExportConfig {
  fileNameBase: string;
  title: string;
  subtitle?: string;
  columns: string[];
  rows: (string | number)[][];
  footerNotes?: string[];
}

const SCHOOL_HEADER = 'PEMERINTAH KABUPATEN SUMEDANG · DINAS PENDIDIKAN';
const SCHOOL_NAME = 'SMP NEGERI 2 DARMARAJA';
const SCHOOL_ADDRESS =
  'Jalan Pataruman, Desa Neglasari, Kecamatan Darmaraja, Kabupaten Sumedang, Provinsi Jawa Barat';

export function exportReportToXlsx(config: ReportTableExportConfig) {
  const aoa: (string | number)[][] = [
    [SCHOOL_HEADER],
    [SCHOOL_NAME],
    [SCHOOL_ADDRESS],
    [],
    [config.title],
    ...(config.subtitle ? [[config.subtitle]] : []),
    [],
    config.columns,
    ...config.rows,
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Laporan');
  XLSX.writeFile(wb, `${config.fileNameBase}.xlsx`);
}

export function exportReportToPdf(config: ReportTableExportConfig) {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text(SCHOOL_HEADER, 105, 14, { align: 'center' });
  pdf.setFontSize(14);
  pdf.text(SCHOOL_NAME, 105, 20, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.text(SCHOOL_ADDRESS, 105, 25, { align: 'center' });
  pdf.setLineWidth(0.6);
  pdf.line(14, 28, 196, 28);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.text(config.title, 14, 36);
  if (config.subtitle) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.text(config.subtitle, 14, 42);
  }

  autoTable(pdf, {
    startY: config.subtitle ? 47 : 42,
    head: [config.columns],
    body: config.rows.map((r) => r.map((c) => String(c))),
    theme: 'grid',
    headStyles: { fillColor: [11, 31, 58], textColor: 255, fontSize: 9 },
    styles: { fontSize: 8.5, cellPadding: 2.5 },
  });

  const finalY = (pdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120;
  let y = finalY + 10;
  if (config.footerNotes && config.footerNotes.length > 0) {
    pdf.setFontSize(9);
    for (const line of config.footerNotes) {
      pdf.text(line, 14, y);
      y += 5;
    }
  }

  // Blank signature area (never invent principal/teacher name or NIP)
  if (y < 255) {
    pdf.setFontSize(9);
    pdf.text('Darmaraja, ............................ 20....', 135, y + 6);
    pdf.text('Mengetahui / Pengawas Asesmen,', 135, y + 12);
    pdf.text('( ........................................ )', 135, y + 30);
    pdf.text('NIP. .....................................', 135, y + 35);
  }

  pdf.save(`${config.fileNameBase}.pdf`);
}

export async function exportReportToDocx(config: ReportTableExportConfig) {
  const headerRow = new TableRow({
    children: config.columns.map(
      (col) =>
        new TableCell({
          children: [new Paragraph({ children: [new TextRun({ text: col, bold: true, size: 18 })] })],
        })
    ),
  });

  const dataRows = config.rows.map(
    (row) =>
      new TableRow({
        children: row.map(
          (cell) =>
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: String(cell), size: 18 })] })],
            })
        ),
      })
  );

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ children: [new TextRun({ text: SCHOOL_HEADER, bold: true, size: 20 })] }),
          new Paragraph({ children: [new TextRun({ text: SCHOOL_NAME, bold: true, size: 28 })] }),
          new Paragraph({ children: [new TextRun({ text: SCHOOL_ADDRESS, size: 18 })] }),
          new Paragraph({ text: '' }),
          new Paragraph({ children: [new TextRun({ text: config.title, bold: true, size: 24 })] }),
          ...(config.subtitle
            ? [new Paragraph({ children: [new TextRun({ text: config.subtitle, size: 20 })] })]
            : []),
          new Paragraph({ text: '' }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [headerRow, ...dataRows],
          }),
          new Paragraph({ text: '' }),
          ...(config.footerNotes || []).map(
            (line) => new Paragraph({ children: [new TextRun({ text: line, size: 18 })] })
          ),
          new Paragraph({ text: '' }),
          new Paragraph({
            children: [new TextRun({ text: 'Darmaraja, ............................ 20....', size: 18 })],
          }),
          new Paragraph({
            children: [new TextRun({ text: '( ........................................ )   NIP. .....................................', size: 18 })],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${config.fileNameBase}.docx`;
  a.click();
  URL.revokeObjectURL(url);
}
