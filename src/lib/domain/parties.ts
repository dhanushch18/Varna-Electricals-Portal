import type { Customer, DB } from "@/lib/types";
import { round2, sum } from "@/lib/utils";
import { netTotal } from "./sales";
import { purchaseDue } from "./purchases";

export const customerBalance = (db: DB, c: Customer) => db.balances[c.id] ?? c.openingBalance;

export const customerPurchases = (db: DB, id: string) => sum(db.invoices.filter((i) => i.customerId === id), netTotal);
export const supplierBalance = (db: DB, id: string) => sum(db.purchases.filter((p) => p.supplierId === id), (p) => purchaseDue(db, p));

export interface LedgerRow { date: string; detail: string; debit: number; credit: number; balance: number }

export function customerLedger(db: DB, c: Customer): LedgerRow[] {
  const rows: Omit<LedgerRow, "balance">[] = [];
  for (const i of db.invoices.filter((x) => x.customerId === c.id)) {
    rows.push({ date: i.date, detail: `Invoice ${i.number}`, debit: i.total, credit: 0 });
    for (const r of i.refunds) rows.push({ date: r.date, detail: `Return on ${i.number}`, debit: 0, credit: r.amount });
    if (i.status === "cancelled") rows.push({ date: i.date, detail: `Cancelled ${i.number}`, debit: 0, credit: i.total });
  }
  for (const p of db.payments.filter((x) => x.customerId === c.id)) {
    const number = db.invoices.find((i) => i.id === p.invoiceId)?.number;
    const detail = `${p.amount < 0 ? "Money returned" : "Payment"} (${p.method})${number ? ` · ${number}` : ""}`;
    rows.push({ date: p.date, detail, debit: p.amount < 0 ? -p.amount : 0, credit: p.amount > 0 ? p.amount : 0 });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  let balance = c.openingBalance;
  const out: LedgerRow[] = [{ date: c.createdAt, detail: "Opening balance", debit: c.openingBalance, credit: 0, balance }];
  for (const r of rows) {
    balance = round2(balance + r.debit - r.credit);
    out.push({ ...r, balance });
  }
  return out;
}
