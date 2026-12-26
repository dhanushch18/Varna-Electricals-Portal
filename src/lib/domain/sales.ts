import type { Invoice, DB } from "@/lib/types";
import { round2, round3, sum } from "@/lib/utils";

export interface CartLine { productId: string; qty: number; price: number; discount: number }

export function computeTotals(lines: { qty: number; price: number; discount: number }[], invoiceDiscount: number, taxRate: number, inclusive: boolean) {
  const subtotal = sum(lines, (l) => round2(l.qty * l.price - l.discount));
  const net = round2(subtotal - invoiceDiscount);
  const tax = round2(inclusive ? (net * taxRate) / (100 + taxRate) : (net * taxRate) / 100);
  return { subtotal, tax, total: inclusive ? net : round2(net + tax) };
}

export const refundedAmount = (inv: Invoice) => sum(inv.refunds, (r) => r.amount);
export const netTotal = (inv: Invoice) => (inv.status === "cancelled" ? 0 : round2(inv.total - refundedAmount(inv)));
export const paidAmount = (db: DB, inv: Invoice) => sum(db.payments.filter((p) => p.invoiceId === inv.id), (p) => p.amount);
export const dueAmount = (db: DB, inv: Invoice) => (inv.status === "cancelled" ? 0 : Math.max(0, round2(netTotal(inv) - paidAmount(db, inv))));

export function paymentStatus(db: DB, inv: Invoice): "paid" | "partial" | "unpaid" | "cancelled" | "refunded" {
  if (inv.status !== "completed") return inv.status;
  if (dueAmount(db, inv) <= 0) return "paid";
  return paidAmount(db, inv) > 0 ? "partial" : "unpaid";
}

/** Value of returning these quantities, after line and bill discounts, including tax. */
export function refundValue(inv: Invoice, lines: { lineId: string; qty: number }[]) {
  const returningAll = inv.lines.every((l) => {
    const r = lines.find((x) => x.lineId === l.id)?.qty ?? 0;
    return round3(l.returnedQty + r) >= l.qty;
  });
  if (returningAll) return round2(inv.total - refundedAmount(inv));
  const gross = lines.reduce((a, r) => {
    const l = inv.lines.find((x) => x.id === r.lineId)!;
    return a + ((l.qty * l.price - l.discount) / l.qty) * r.qty;
  }, 0);
  return inv.subtotal ? round2((gross / inv.subtotal) * inv.total) : 0;
}

