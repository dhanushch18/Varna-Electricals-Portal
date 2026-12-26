import type { DB, Invoice } from "@/lib/types";
import { PAY_LABELS } from "@/lib/types";
import { fmtDateTime, round2 } from "@/lib/utils";
import { dueAmount, paidAmount, refundedAmount } from "@/lib/domain/sales";

/** Vector PDF of an invoice. The currency code is used because built-in PDF fonts lack symbols like ₹. */
export async function downloadInvoicePdf(db: DB, inv: Invoice) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const s = db.settings;
  const narrow = s.receiptSize === "80mm";
  const doc = narrow ? new jsPDF({ unit: "mm", format: [80, 140 + inv.lines.length * 14] }) : new jsPDF({ unit: "mm", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const margin = narrow ? 4 : 14;
  let y = narrow ? 8 : 18;
  const center = (text: string, size: number, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size);
    for (const line of doc.splitTextToSize(text, width - margin * 2) as string[]) {
      doc.text(line, width / 2, y, { align: "center" });
      y += size * 0.45;
    }
  };
  if (s.logo) {
    try {
      const size = narrow ? 14 : 22;
      const blob = await (await fetch(s.logo)).blob();
      const data = await new Promise<string>((resolve) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.readAsDataURL(blob); });
      const props = doc.getImageProperties(data);
      const w = (size * props.width) / props.height;
      doc.addImage(data, (width - w) / 2, y - 4, w, size);
      y += size + 1;
    } catch { /* an unreadable logo must not block the invoice */ }
  }
  center(s.shopName, narrow ? 11 : 16, true);
  if (s.address) center(s.address, 8);
  const contact = [s.phone && `Ph: ${s.phone}`, s.email].filter(Boolean).join("  ");
  if (contact) center(contact, 8);
  if (s.taxNumber) center(`${s.taxName} No: ${s.taxNumber}`, 8);
  y += 2;
  center(inv.status === "cancelled" ? "CANCELLED INVOICE" : "INVOICE", 10, true);
  doc.setFont("helvetica", "normal").setFontSize(8);
  for (const line of [`No: ${inv.number}`, `Date: ${fmtDateTime(inv.date)}`, `Customer: ${inv.customerName}${inv.customerMobile ? ` (${inv.customerMobile})` : ""}`]) {
    doc.text(line, margin, y);
    y += 4;
  }
  const f = (n: number) => n.toFixed(2);
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [narrow ? ["Item", "Qty", "Amount"] : ["#", "Item", "SKU", "Qty", "Rate", "Discount", "Amount"]],
    body: inv.lines.map((l, i) => {
      const amount = f(round2(l.qty * l.price - l.discount));
      return narrow ? [`${l.name}\n@ ${f(l.price)}${l.discount ? ` less ${f(l.discount)}` : ""}`, `${l.qty} ${l.unit}`, amount] : [i + 1, l.name, l.sku, `${l.qty} ${l.unit}`, f(l.price), f(l.discount), amount];
    }),
    styles: { fontSize: narrow ? 7 : 9, cellPadding: narrow ? 1 : 2 },
    headStyles: { fillColor: [15, 76, 129] },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  const rows: [string, number, boolean?][] = [["Subtotal", inv.subtotal]];
  if (inv.invoiceDiscount) rows.push(["Bill discount", -inv.invoiceDiscount]);
  rows.push([`${s.taxName} ${inv.taxRate}%${inv.taxInclusive ? " (included)" : ""}`, inv.tax]);
  rows.push([`Total (${s.currency})`, inv.total, true], ["Paid", paidAmount(db, inv)]);
  if (refundedAmount(inv)) rows.push(["Refunded", refundedAmount(inv)]);
  if (dueAmount(db, inv)) rows.push(["Balance due", dueAmount(db, inv), true]);
  for (const [label, value, bold] of rows) {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(bold ? 10 : 8);
    doc.text(label, width - margin - (narrow ? 45 : 70), y);
    doc.text(f(value), width - margin, y, { align: "right" });
    y += bold ? 5 : 4;
  }
  doc.setFont("helvetica", "normal").setFontSize(8);
  doc.text(`Payment: ${PAY_LABELS[inv.method]}`, margin, (y += 2));
  if (inv.notes) doc.text(doc.splitTextToSize(`Notes: ${inv.notes}`, width - margin * 2), margin, (y += 4));
  y += 8;
  if (s.invoiceFooter) center(s.invoiceFooter, 8);
  doc.save(`${inv.number}.pdf`);
}
