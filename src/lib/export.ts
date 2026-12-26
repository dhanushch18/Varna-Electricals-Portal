import type { Column } from "@/lib/domain/reports";

type Row = Record<string, string | number>;

function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const downloadText = (text: string, name: string, type = "application/json") => download(new Blob([text], { type }), name);

/** Text starting with = + - @ would run as a formula when opened in Excel. */
const safe = (v: string | number) => (typeof v === "string" && /^[=+\-@\t]/.test(v) ? `'${v}` : (v ?? ""));
const table = (columns: Column[], rows: Row[]) => [columns.map((c) => c.label), ...rows.map((r) => columns.map((c) => safe(r[c.key])))];

export function exportCsv(name: string, columns: Column[], rows: Row[]) {
  const csv = table(columns, rows).map((line) => line.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\r\n");
  download(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }), `${name}.csv`);
}

export async function exportExcel(name: string, columns: Column[], rows: Row[]) {
  const ExcelJS = (await import("exceljs")).default;
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Report");
  sheet.addRows(table(columns, rows));
  sheet.getRow(1).font = { bold: true };
  columns.forEach((c, i) => {
    sheet.getColumn(i + 1).width = c.type ? 16 : 26;
    if (c.type === "money") sheet.getColumn(i + 1).numFmt = "#,##0.00";
  });
  download(new Blob([await book.xlsx.writeBuffer()]), `${name}.xlsx`);
}

export async function exportPdf(name: string, title: string, columns: Column[], rows: Row[], summary: string[]) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: columns.length > 5 ? "landscape" : "portrait" });
  doc.setFontSize(14).text(title, 14, 16);
  doc.setFontSize(10);
  summary.forEach((line, i) => doc.text(line, 14, 24 + i * 5));
  autoTable(doc, {
    startY: 26 + summary.length * 5,
    head: [columns.map((c) => c.label)],
    body: rows.map((r) => columns.map((c) => (c.type === "money" ? Number(r[c.key]).toFixed(2) : String(r[c.key] ?? "")))),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [15, 76, 129] },
  });
  doc.save(`${name}.pdf`);
}

/** Reads the first sheet of a CSV or Excel file into rows keyed by the header line. */
export async function readSheet(file: File): Promise<Record<string, string>[]> {
  if (file.name.toLowerCase().endsWith(".csv")) {
    const Papa = (await import("papaparse")).default;
    return Papa.parse<Record<string, string>>(await file.text(), { header: true, skipEmptyLines: true, transformHeader: (h) => h.replace("\uFEFF", "").trim() }).data;
  }
  const ExcelJS = (await import("exceljs")).default;
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  const sheet = book.worksheets[0];
  if (!sheet) return [];
  const headers: string[] = [];
  sheet.getRow(1).eachCell((c, i) => (headers[i] = c.text.trim()));
  const rows: Record<string, string>[] = [];
  sheet.eachRow((row, n) => {
    if (n === 1) return;
    const record: Record<string, string> = {};
    headers.forEach((h, i) => h && (record[h] = row.getCell(i).text));
    rows.push(record);
  });
  return rows;
}
