// Screen-side calculations. The rules that change data live in the database and are tested in sql.test.ts.
import { describe, expect, it } from "vitest";
import { computeTotals, refundValue, netTotal } from "@/lib/domain/sales";
import { purchaseTotals } from "@/lib/domain/purchases";
import { buildReport, invoiceProfit, REPORTS, type ReportId } from "@/lib/domain/reports";
import type { DB, Invoice } from "@/lib/types";

const invoice: Invoice = {
  id: "i1", number: "VEP-00001", requestId: "r", date: "2026-03-10T10:00:00Z", customerName: "Walk-in", invoiceDiscount: 0,
  subtotal: 400, taxRate: 10, taxInclusive: false, tax: 40, total: 440, method: "cash", status: "completed", createdBy: "u",
  lines: [{ id: "l1", productId: "p1", name: "Pipe", sku: "P1", unit: "piece", qty: 4, price: 100, costPrice: 60, discount: 0, returnedQty: 2, restockedQty: 1 }],
  refunds: [{ id: "f", date: "2026-03-10T11:00:00Z", reason: "x", amount: 220, cashBack: 220, method: "cash", by: "a", lines: [] }],
};

const empty: DB = {
  users: [], categories: [], products: [], customers: [], balances: {}, suppliers: [], invoices: [], payments: [], purchases: [], expenses: [], movements: [], audit: [],
  settings: { shopName: "S", address: "", phone: "", email: "", invoicePrefix: "V", currency: "INR", taxName: "GST", taxRate: 18, pricesIncludeTax: true, invoiceFooter: "", defaultPayment: "cash", receiptSize: "80mm", allowNegativeStock: false, staff: { viewAllSales: false, giveDiscount: true, addCustomers: true } },
};

describe("calculations", () => {
  it("handles exclusive and inclusive tax with discounts", () => {
    const lines = [{ qty: 2, price: 100, discount: 20 }];
    expect(computeTotals(lines, 70, 10, false)).toEqual({ subtotal: 180, tax: 11, total: 121 });
    expect(computeTotals(lines, 70, 10, true)).toEqual({ subtotal: 180, tax: 10, total: 110 });
    expect(purchaseTotals(lines, 30, 10)).toEqual({ subtotal: 180, tax: 15, total: 165 });
  });

  it("values refunds and profit after returns", () => {
    expect(netTotal(invoice)).toBe(220);
    expect(refundValue(invoice, [{ lineId: "l1", qty: 1 }])).toBe(110);
    expect(refundValue(invoice, [{ lineId: "l1", qty: 2 }])).toBe(220);
    expect(invoiceProfit(invoice)).toEqual({ revenue: 200, cost: 180, profit: 20 });
  });

  it("builds every report, with data or without", () => {
    for (const id of Object.keys(REPORTS) as ReportId[]) {
      expect(() => buildReport(empty, id)).not.toThrow();
      expect(() => buildReport({ ...empty, invoices: [invoice] }, id)).not.toThrow();
    }
  });
});
