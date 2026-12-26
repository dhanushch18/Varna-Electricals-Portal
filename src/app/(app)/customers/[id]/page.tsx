"use client";
import Link from "next/link";
import { useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Download, HandCoins } from "lucide-react";
import { act, useApp } from "@/lib/store";
import { can } from "@/lib/domain/core";
import { customerBalance, customerLedger, customerPurchases } from "@/lib/domain/parties";
import { receiveCustomerPayment } from "@/lib/api";
import { paymentStatus } from "@/lib/domain/sales";
import { exportPdf } from "@/lib/export";
import { PAY_LABELS } from "@/lib/types";
import { fmtDate, money } from "@/lib/utils";
import { Badge, Card, DataTable, Empty, PageHeader, Stat } from "@/components/common";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog";

export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  const { db, user, currency } = useApp();
  const [paying, setPaying] = useState(false);
  const c = db.customers.find((x) => x.id === id);
  if (!c) return <Empty message="Customer not found." />;
  const balance = customerBalance(db, c);
  const seeAll = can(db, user, "viewAllSales");
  const invoices = db.invoices.filter((i) => i.customerId === c.id && (seeAll || i.createdBy === user.id));
  const ledger = customerLedger(db, c);
  return (
    <>
      <PageHeader title={c.name} description={[c.mobile, c.email, c.address, c.taxNumber].filter(Boolean).join(" · ")}>
        <Button asChild variant="ghost"><Link href="/customers"><ArrowLeft /> Back</Link></Button>
        {seeAll && <Button variant="outline" onClick={() => exportPdf(`ledger-${c.name}`, `Ledger - ${c.name}`,
          [{ key: "date", label: "Date" }, { key: "detail", label: "Detail" }, { key: "debit", label: "Debit", type: "money" }, { key: "credit", label: "Credit", type: "money" }, { key: "balance", label: "Balance", type: "money" }],
          ledger.map((r) => ({ ...r, date: fmtDate(r.date) })), [`Outstanding: ${db.settings.currency} ${balance.toFixed(2)}`])}><Download /> Ledger PDF</Button>}
        {balance > 0 && <Button variant="success" onClick={() => setPaying(true)}><HandCoins /> Receive payment</Button>}
      </PageHeader>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Total purchases" value={money(customerPurchases(db, c.id), currency)} />
        <Stat label="Outstanding" value={money(balance, currency)} tone={balance ? "red" : "green"} />
        <Stat label="Bills" value={db.invoices.filter((i) => i.customerId === c.id).length} />
      </div>
      <h2 className="mb-2 font-semibold">Purchase history</h2>
      <DataTable rows={invoices} empty="No bills yet." columns={[
        { header: "Invoice", cell: (i) => <Link className="text-primary hover:underline" href={`/sales/${i.id}`}>{i.number}</Link> },
        { header: "Date", cell: (i) => fmtDate(i.date) },
        { header: "Status", cell: (i) => <Badge value={paymentStatus(db, i)} /> },
        { header: "Total", right: true, cell: (i) => money(i.total, currency) },
      ]} />
      {seeAll && (
        <Card className="mt-4 overflow-x-auto">
          <h2 className="mb-2 font-semibold">Ledger</h2>
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border text-left text-xs uppercase text-muted-foreground"><th className="py-2">Date</th><th>Detail</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th className="text-right">Balance</th></tr></thead>
            <tbody>
              {ledger.map((r, i) => (
                <tr key={i} className="border-b border-border last:border-0">
                  <td className="py-1.5">{fmtDate(r.date)}</td><td>{r.detail}</td>
                  <td className="text-right">{r.debit ? money(r.debit, currency) : ""}</td>
                  <td className="text-right">{r.credit ? money(r.credit, currency) : ""}</td>
                  <td className="text-right font-medium">{money(r.balance, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <FormDialog open={paying} onClose={() => setPaying(false)} title={`Receive payment (outstanding ${money(balance, currency)})`} initial={{ amount: balance, method: "cash" }}
        fields={[
          { name: "amount", label: "Amount", type: "number", required: true },
          { name: "method", label: "Method", type: "select", required: true, options: (["cash", "card", "bank", "upi"] as const).map((m) => ({ value: m, label: PAY_LABELS[m] })) },
        ]}
        onSubmit={async (v) => (await act(() => receiveCustomerPayment(c.id, v.amount, v.method), "Payment recorded")).ok} />
    </>
  );
}
