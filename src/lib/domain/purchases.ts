import type { DB, Purchase } from "@/lib/types";
import { round2, sum } from "@/lib/utils";

export function purchaseTotals(lines: { qty: number; price: number; discount: number }[], discount: number, taxRate: number) {
  const subtotal = sum(lines, (l) => round2(l.qty * l.price - l.discount));
  const tax = round2(((subtotal - discount) * taxRate) / 100);
  return { subtotal, tax, total: round2(subtotal - discount + tax) };
}

export const purchasePaid = (db: DB, p: Purchase) => sum(db.payments.filter((x) => x.purchaseId === p.id), (x) => x.amount);
export const purchaseDue = (db: DB, p: Purchase) => (p.status === "received" ? Math.max(0, round2(p.total - purchasePaid(db, p))) : 0);
export function purchasePayStatus(db: DB, p: Purchase): "paid" | "partial" | "unpaid" {
  const paid = purchasePaid(db, p);
  return paid >= p.total ? "paid" : paid > 0 ? "partial" : "unpaid";
}

