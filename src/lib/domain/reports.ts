import type { DB, Invoice } from "@/lib/types";
import { PAY_LABELS } from "@/lib/types";
import { dayKey, fmtDate, inRange, round2, round3, sum } from "@/lib/utils";
import { dueAmount, netTotal, paidAmount } from "./sales";
import { purchaseDue, purchasePaid } from "./purchases";
import { customerBalance, customerPurchases, supplierBalance } from "./parties";

export interface Column { key: string; label: string; type?: "money" | "number" | "text" }
export interface Report { columns: Column[]; rows: Record<string, string | number>[]; summary: { label: string; value: number; type: "money" | "number" }[] }

const col = (key: string, label: string, type: Column["type"] = "text"): Column => ({ key, label, type });
const money = (key: string, label: string) => col(key, label, "money");
const num = (key: string, label: string) => col(key, label, "number");

export const salesIn = (db: DB, from?: string, to?: string) => db.invoices.filter((i) => i.status !== "cancelled" && inRange(i.date, from, to));

/** Revenue without tax, net of refunds, and the recorded cost of goods not returned to stock. */
export function invoiceProfit(inv: Invoice) {
  if (inv.status === "cancelled") return { revenue: 0, cost: 0, profit: 0 };
  const net = netTotal(inv);
  const revenue = round2(inv.total ? net - (inv.tax * net) / inv.total : 0);
  const cost = sum(inv.lines, (l) => round2(l.costPrice * (l.qty - l.restockedQty)));
  return { revenue, cost, profit: round2(revenue - cost) };
}

export function productSales(db: DB, invoices: Invoice[]) {
  const map = new Map<string, { id: string; name: string; category: string; unit: string; qty: number; amount: number; cost: number }>();
  for (const inv of invoices) {
    const factor = inv.subtotal ? inv.total / inv.subtotal : 0;
    for (const l of inv.lines) {
      const p = db.products.find((x) => x.id === l.productId);
      const row = map.get(l.productId) ?? { id: l.productId, name: l.name, unit: l.unit, category: db.categories.find((c) => c.id === p?.categoryId)?.name ?? "—", qty: 0, amount: 0, cost: 0 };
      const qty = l.qty - l.returnedQty;
      row.qty = round3(row.qty + qty);
      row.amount = round2(row.amount + ((l.qty * l.price - l.discount) / l.qty) * qty * factor);
      row.cost = round2(row.cost + l.costPrice * (l.qty - l.restockedQty));
      map.set(l.productId, row);
    }
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount);
}

export function categorySales(db: DB, invoices: Invoice[]) {
  const map = new Map<string, number>();
  for (const p of productSales(db, invoices)) map.set(p.category, round2((map.get(p.category) ?? 0) + p.amount));
  return [...map].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

export const lowStock = (db: DB) => db.products.filter((p) => !p.archived && p.stock <= p.minStock).sort((a, b) => a.stock - b.stock);
export const inventoryValue = (db: DB) => sum(db.products.filter((p) => !p.archived), (p) => Math.max(0, p.stock) * p.purchasePrice);

function periodKey(date: string, period: "day" | "week" | "month" | "year") {
  const d = new Date(date);
  if (period === "year") return { key: String(d.getFullYear()), label: String(d.getFullYear()) };
  if (period === "month") return { key: dayKey(d).slice(0, 7), label: d.toLocaleDateString("en-GB", { month: "short", year: "numeric" }) };
  if (period === "week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return { key: dayKey(d), label: `${period === "week" ? "Week of " : ""}${fmtDate(d.toISOString())}` };
}

function byPeriod(db: DB, period: "day" | "week" | "month" | "year", from?: string, to?: string): Report {
  const map = new Map<string, { period: string; bills: number; sales: number; tax: number; due: number }>();
  for (const inv of salesIn(db, from, to)) {
    const { key, label } = periodKey(inv.date, period);
    const row = map.get(key) ?? { period: label, bills: 0, sales: 0, tax: 0, due: 0 };
    const net = netTotal(inv);
    row.bills++;
    row.sales = round2(row.sales + net);
    row.tax = round2(row.tax + (inv.total ? (inv.tax * net) / inv.total : 0));
    row.due = round2(row.due + dueAmount(db, inv));
    map.set(key, row);
  }
  const rows = [...map].sort((a, b) => b[0].localeCompare(a[0])).map(([, v]) => v);
  return {
    columns: [col("period", "Period"), num("bills", "Bills"), money("sales", "Net sales"), money("tax", "Tax"), money("due", "Still due")],
    rows,
    summary: [{ label: "Net sales", value: sum(rows, (r) => r.sales), type: "money" }, { label: "Bills", value: sum(rows, (r) => r.bills), type: "number" }],
  };
}

export const REPORTS = {
  daily: "Daily sales", weekly: "Weekly sales", monthly: "Monthly sales", yearly: "Yearly sales", product: "Product-wise sales",
  category: "Category-wise sales", profit: "Profit estimate", purchase: "Purchases", valuation: "Inventory valuation", lowstock: "Low stock",
  customerDue: "Customer outstanding", supplierDue: "Supplier outstanding", expense: "Expenses", payments: "Payment methods",
} as const;
export type ReportId = keyof typeof REPORTS;
export const UNDATED: ReportId[] = ["valuation", "lowstock", "customerDue", "supplierDue"];

export function buildReport(db: DB, id: ReportId, from?: string, to?: string): Report {
  const total = (label: string, rows: Record<string, string | number>[], key: string, type: "money" | "number" = "money") => ({ label, value: sum(rows, (r) => Number(r[key])), type });
  switch (id) {
    case "daily": return byPeriod(db, "day", from, to);
    case "weekly": return byPeriod(db, "week", from, to);
    case "monthly": return byPeriod(db, "month", from, to);
    case "yearly": return byPeriod(db, "year", from, to);
    case "product": {
      const rows = productSales(db, salesIn(db, from, to)).map((p) => ({ name: p.name, category: p.category, qty: p.qty, unit: p.unit, amount: p.amount }));
      return { columns: [col("name", "Product"), col("category", "Category"), num("qty", "Qty sold"), col("unit", "Unit"), money("amount", "Sales")], rows, summary: [total("Sales", rows, "amount")] };
    }
    case "category": {
      const rows = categorySales(db, salesIn(db, from, to)).map((c) => ({ name: c.name, amount: c.value }));
      return { columns: [col("name", "Category"), money("amount", "Sales")], rows, summary: [total("Sales", rows, "amount")] };
    }
    case "profit": {
      const rows = salesIn(db, from, to).map((i) => ({ number: i.number, date: fmtDate(i.date), ...invoiceProfit(i) }));
      const gross = total("Gross profit", rows, "profit");
      const expenses = sum(db.expenses.filter((e) => inRange(e.date, from, to)), (e) => e.amount);
      return {
        columns: [col("number", "Invoice"), col("date", "Date"), money("revenue", "Revenue (ex tax)"), money("cost", "Cost of goods"), money("profit", "Gross profit")],
        rows,
        summary: [total("Revenue (ex tax)", rows, "revenue"), total("Cost of goods", rows, "cost"), gross, { label: "Expenses", value: expenses, type: "money" }, { label: "Net profit", value: round2(gross.value - expenses), type: "money" }],
      };
    }
    case "purchase": {
      const rows = db.purchases.filter((p) => p.status === "received" && inRange(p.date, from, to)).map((p) => ({
        number: p.number, date: fmtDate(p.date), supplier: db.suppliers.find((s) => s.id === p.supplierId)?.name ?? "—", total: p.total, paid: purchasePaid(db, p), due: purchaseDue(db, p),
      }));
      return { columns: [col("number", "Purchase"), col("date", "Date"), col("supplier", "Supplier"), money("total", "Total"), money("paid", "Paid"), money("due", "Due")], rows, summary: [total("Purchased", rows, "total"), total("Due", rows, "due")] };
    }
    case "valuation": {
      const rows = db.products.filter((p) => !p.archived).map((p) => ({ name: p.name, sku: p.sku, stock: p.stock, unit: p.unit, cost: p.purchasePrice, value: round2(Math.max(0, p.stock) * p.purchasePrice), retail: round2(Math.max(0, p.stock) * p.sellingPrice) }));
      return { columns: [col("name", "Product"), col("sku", "SKU"), num("stock", "Stock"), col("unit", "Unit"), money("cost", "Avg cost"), money("value", "Cost value"), money("retail", "Selling value")], rows, summary: [total("Cost value", rows, "value"), total("Selling value", rows, "retail")] };
    }
    case "lowstock": {
      const rows = lowStock(db).map((p) => ({ name: p.name, sku: p.sku, stock: p.stock, min: p.minStock, unit: p.unit, status: p.stock <= 0 ? "Out of stock" : "Low" }));
      return { columns: [col("name", "Product"), col("sku", "SKU"), num("stock", "Stock"), num("min", "Minimum"), col("unit", "Unit"), col("status", "Status")], rows, summary: [{ label: "Items to reorder", value: rows.length, type: "number" }] };
    }
    case "customerDue": {
      const rows = db.customers.map((c) => ({ name: c.name, mobile: c.mobile, purchases: customerPurchases(db, c.id), due: customerBalance(db, c) })).filter((r) => r.due > 0);
      return { columns: [col("name", "Customer"), col("mobile", "Mobile"), money("purchases", "Total purchases"), money("due", "Outstanding")], rows, summary: [total("Outstanding", rows, "due")] };
    }
    case "supplierDue": {
      const rows = db.suppliers.map((s) => ({ name: s.name, mobile: s.mobile, due: supplierBalance(db, s.id) })).filter((r) => r.due > 0);
      return { columns: [col("name", "Supplier"), col("mobile", "Mobile"), money("due", "We owe")], rows, summary: [total("Payable", rows, "due")] };
    }
    case "expense": {
      const rows = db.expenses.filter((e) => inRange(e.date, from, to)).sort((a, b) => b.date.localeCompare(a.date)).map((e) => ({ date: fmtDate(e.date), title: e.title, category: e.category, method: PAY_LABELS[e.method], amount: e.amount }));
      return { columns: [col("date", "Date"), col("title", "Title"), col("category", "Category"), col("method", "Paid by"), money("amount", "Amount")], rows, summary: [total("Expenses", rows, "amount")] };
    }
    case "payments": {
      const list = db.payments.filter((p) => !p.purchaseId && inRange(p.date, from, to));
      const rows = (["cash", "card", "bank", "upi"] as const).map((m) => ({ method: PAY_LABELS[m], count: list.filter((p) => p.method === m).length, amount: sum(list.filter((p) => p.method === m), (p) => p.amount) }));
      return { columns: [col("method", "Method"), num("count", "Entries"), money("amount", "Net received")], rows, summary: [total("Received", rows, "amount")] };
    }
  }
}

export { paidAmount };
