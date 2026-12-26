"use client";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import type { DB, Invoice } from "@/lib/types";
import { PAY_LABELS } from "@/lib/types";
import { fmtDateTime, money, round2 } from "@/lib/utils";
import { dueAmount, paidAmount, refundedAmount } from "@/lib/domain/sales";

function Receipt({ db, inv }: { db: DB; inv: Invoice }) {
  const s = db.settings;
  const narrow = s.receiptSize === "80mm";
  const m = (n: number) => money(n, s.currency);
  const line = (label: string, value: string, bold = false) => (
    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: bold ? 700 : 400 }}><span>{label}</span><span>{value}</span></div>
  );
  const cell = { padding: "2px 3px", borderBottom: "1px solid #ddd" } as const;
  return (
    <div style={{ width: narrow ? "72mm" : "100%", fontSize: narrow ? 11 : 13, lineHeight: 1.4, margin: "0 auto" }}>
      <div style={{ textAlign: "center" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {s.logo && <img src={s.logo} alt="" style={{ height: narrow ? 48 : 72, margin: "0 auto" }} />}
        <div style={{ fontSize: narrow ? 15 : 22, fontWeight: 700 }}>{s.shopName}</div>
        <div>{s.address}</div>
        <div>{[s.phone && `Ph: ${s.phone}`, s.email].filter(Boolean).join(" · ")}</div>
        {s.taxNumber && <div>{s.taxName} No: {s.taxNumber}</div>}
        <div style={{ fontWeight: 700, margin: "6px 0" }}>{inv.status === "cancelled" ? "CANCELLED INVOICE" : "INVOICE"}</div>
      </div>
      {line(`No: ${inv.number}`, fmtDateTime(inv.date))}
      <div>Customer: {inv.customerName} {inv.customerMobile}</div>
      <table style={{ width: "100%", borderCollapse: "collapse", margin: "6px 0" }}>
        <thead>
          <tr style={{ textAlign: "left" }}>
            <th style={cell}>Item</th><th style={cell}>Qty</th>{!narrow && <><th style={cell}>Rate</th><th style={cell}>Disc.</th></>}<th style={{ ...cell, textAlign: "right" }}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {inv.lines.map((l) => (
            <tr key={l.id}>
              <td style={cell}>{l.name}{narrow && <div>@ {m(l.price)}{l.discount ? ` less ${m(l.discount)}` : ""}</div>}</td>
              <td style={cell}>{l.qty} {l.unit}</td>
              {!narrow && <><td style={cell}>{m(l.price)}</td><td style={cell}>{l.discount ? m(l.discount) : "–"}</td></>}
              <td style={{ ...cell, textAlign: "right" }}>{m(round2(l.qty * l.price - l.discount))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ marginLeft: "auto", maxWidth: narrow ? "100%" : 300 }}>
        {line("Subtotal", m(inv.subtotal))}
        {inv.invoiceDiscount > 0 && line("Bill discount", `-${m(inv.invoiceDiscount)}`)}
        {line(`${s.taxName} ${inv.taxRate}%${inv.taxInclusive ? " (incl.)" : ""}`, m(inv.tax))}
        {line("Total", m(inv.total), true)}
        {line("Paid", m(paidAmount(db, inv)))}
        {refundedAmount(inv) > 0 && line("Refunded", m(refundedAmount(inv)))}
        {dueAmount(db, inv) > 0 && line("Balance due", m(dueAmount(db, inv)), true)}
      </div>
      <div>Payment: {PAY_LABELS[inv.method]}</div>
      {inv.notes && <div>Notes: {inv.notes}</div>}
      <div style={{ textAlign: "center", marginTop: 10 }}>{s.invoiceFooter}</div>
    </div>
  );
}

/** Prints only the receipt. Printing never changes data or stock. */
export function printInvoice(db: DB, inv: Invoice) {
  document.getElementById("print-area")?.remove();
  document.getElementById("print-page")?.remove();
  const area = document.body.appendChild(Object.assign(document.createElement("div"), { id: "print-area" }));
  const style = document.head.appendChild(Object.assign(document.createElement("style"), { id: "print-page" }));
  style.textContent = db.settings.receiptSize === "80mm" ? "@page { size: 80mm auto; margin: 3mm; }" : "@page { size: A4; margin: 12mm; }";
  const root = createRoot(area);
  queueMicrotask(() => {
    flushSync(() => root.render(<Receipt db={db} inv={inv} />));
    const images = Array.from(area.querySelectorAll("img"), (img) => img.decode().catch(() => {}));
    Promise.all(images).then(() => window.print());
  });
}
