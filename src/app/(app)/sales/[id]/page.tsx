"use client";
import Link from "next/link";
import { useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Ban, FileDown, HandCoins, Pencil, Printer, Undo2 } from "lucide-react";
import { act, useApp } from "@/lib/store";
import { can } from "@/lib/domain/core";
import { dueAmount, paidAmount, paymentStatus, refundValue } from "@/lib/domain/sales";
import { cancelSale, receiveCustomerPayment, refundSale } from "@/lib/api";
import { PAY_LABELS, type Invoice, type PayMode } from "@/lib/types";
import { fmtDateTime, money, round2, round3 } from "@/lib/utils";
import { Badge, Card, Empty, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { FormDialog } from "@/components/form-dialog";
import { printInvoice } from "@/components/receipt";
import { downloadInvoicePdf } from "@/lib/pdf";

const MODES = (["cash", "card", "bank", "upi"] as const).map((m) => ({ value: m, label: PAY_LABELS[m] }));

export default function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  const { db, user, isAdmin, currency } = useApp();
  const [dialog, setDialog] = useState<"refund" | "cancel" | "pay" | null>(null);
  const inv = db.invoices.find((i) => i.id === id && (can(db, user, "viewAllSales") || i.createdBy === user.id));
  if (!inv) return <Empty message="Invoice not found, or you are not allowed to view it."><Button asChild variant="outline"><Link href="/sales">Back to sales</Link></Button></Empty>;
  const open = inv.status === "completed";
  const due = dueAmount(db, inv);
  const payments = db.payments.filter((p) => p.invoiceId === inv.id);

  return (
    <>
      <PageHeader title={inv.number} description={`${fmtDateTime(inv.date)} · ${inv.customerName} ${inv.customerMobile ?? ""} · billed by ${db.users.find((u) => u.id === inv.createdBy)?.name ?? "—"}`}>
        <Button asChild variant="ghost"><Link href="/sales"><ArrowLeft /> Back</Link></Button>
        <Button onClick={() => printInvoice(db, inv)}><Printer /> Print</Button>
        <Button variant="outline" onClick={() => downloadInvoicePdf(db, inv)}><FileDown /> PDF</Button>
        {open && due > 0 && inv.customerId && <Button variant="success" onClick={() => setDialog("pay")}><HandCoins /> Receive payment</Button>}
        {isAdmin && open && !inv.refunds.length && <Button asChild variant="outline"><Link href={`/billing?edit=${inv.id}`}><Pencil /> Edit</Link></Button>}
        {isAdmin && open && <Button variant="outline" onClick={() => setDialog("refund")}><Undo2 /> Refund</Button>}
        {isAdmin && open && !inv.refunds.length && <Button variant="destructive" onClick={() => setDialog("cancel")}><Ban /> Cancel</Button>}
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="overflow-x-auto lg:col-span-2">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border text-left text-xs uppercase text-muted-foreground"><th className="py-2">Item</th><th>Qty</th><th>Returned</th><th className="text-right">Rate</th><th className="text-right">Discount</th><th className="text-right">Amount</th></tr></thead>
            <tbody>
              {inv.lines.map((l) => (
                <tr key={l.id} className="border-b border-border last:border-0">
                  <td className="py-2">{l.name}<span className="block text-xs text-muted-foreground">{l.sku}</span></td>
                  <td>{l.qty} {l.unit}</td>
                  <td>{l.returnedQty || "–"}</td>
                  <td className="text-right">{money(l.price, currency)}</td>
                  <td className="text-right">{money(l.discount, currency)}</td>
                  <td className="text-right">{money(round2(l.qty * l.price - l.discount), currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {inv.notes && <p className="mt-3 text-sm">Notes: {inv.notes}</p>}
          {inv.cancelReason && <p className="mt-3 text-sm text-red-700">Cancelled: {inv.cancelReason}</p>}
        </Card>
        <Card className="space-y-1 self-start text-sm">
          <div className="mb-2"><Badge value={paymentStatus(db, inv)} /></div>
          {[["Subtotal", inv.subtotal], ["Bill discount", inv.invoiceDiscount], [`${db.settings.taxName} ${inv.taxRate}%${inv.taxInclusive ? " (included)" : ""}`, inv.tax], ["Total", inv.total], ["Net paid", paidAmount(db, inv)], ["Due", due]].map(([label, value]) => (
            <div key={label as string} className="flex justify-between"><span>{label}</span><span className="tabular-nums">{money(value as number, currency)}</span></div>
          ))}
          <h2 className="pt-3 font-semibold">Payments</h2>
          {payments.map((p) => <div key={p.id} className="flex justify-between"><span>{fmtDateTime(p.date)} · {PAY_LABELS[p.method]}</span><span>{money(p.amount, currency)}</span></div>)}
          {!payments.length && <p className="text-muted-foreground">No payments recorded.</p>}
          {inv.refunds.length > 0 && <h2 className="pt-3 font-semibold">Refunds</h2>}
          {inv.refunds.map((r) => <div key={r.id} className="flex justify-between gap-2"><span>{fmtDateTime(r.date)} · {r.reason} ({r.by})</span><span>{money(r.amount, currency)}</span></div>)}
        </Card>
      </div>

      <RefundDialog inv={inv} open={dialog === "refund"} onClose={() => setDialog(null)} />
      <FormDialog open={dialog === "cancel"} onClose={() => setDialog(null)} title={`Cancel ${inv.number}? Stock is restored and payments reversed.`} submitLabel="Cancel invoice"
        fields={[{ name: "reason", label: "Reason", required: true, full: true }]}
        onSubmit={async (v) => (await act(() => cancelSale(inv.id, v.reason), "Invoice cancelled")).ok} />
      <FormDialog open={dialog === "pay"} onClose={() => setDialog(null)} title={`Receive payment from ${inv.customerName}`}
        initial={{ amount: due, method: "cash" }}
        fields={[{ name: "amount", label: "Amount", type: "number", required: true }, { name: "method", label: "Method", type: "select", options: MODES, required: true }]}
        onSubmit={async (v) => (await act(() => receiveCustomerPayment(inv.customerId!, v.amount, v.method), "Payment recorded. Oldest dues are cleared first.")).ok} />
    </>
  );
}

function RefundDialog({ inv, open, onClose }: { inv: Invoice; open: boolean; onClose: () => void }) {
  const { currency } = useApp();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [damaged, setDamaged] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<PayMode>("cash");
  const lines = inv.lines.map((l) => ({ lineId: l.id, qty: Math.min(qty[l.id] ?? 0, round3(l.qty - l.returnedQty)), restock: !damaged[l.id] })).filter((l) => l.qty > 0);
  const close = () => { setQty({}); setDamaged({}); setReason(""); onClose(); };
  return (
    <Modal open={open} onClose={close} title={`Refund items from ${inv.number}`} description="Any unpaid balance is reduced first; only money already paid is handed back." wide>
      <div className="space-y-2">
        {inv.lines.map((l) => (
          <div key={l.id} className="grid grid-cols-[1fr_6rem_auto] items-center gap-3 text-sm">
            <span>{l.name}<span className="block text-xs text-muted-foreground">{round3(l.qty - l.returnedQty)} {l.unit} can be returned</span></span>
            <Input type="number" min={0} max={l.qty - l.returnedQty} step="any" aria-label={`Return quantity of ${l.name}`} placeholder="0" value={qty[l.id] || ""} onChange={(e) => setQty({ ...qty, [l.id]: Number(e.target.value) })} />
            <label className="flex items-center gap-1"><input type="checkbox" checked={!!damaged[l.id]} onChange={(e) => setDamaged({ ...damaged, [l.id]: e.target.checked })} /> Damaged (don&apos;t restock)</label>
          </div>
        ))}
        <div className="grid gap-2 pt-2 sm:grid-cols-2">
          <Field label="Reason *"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <Field label="Pay back by"><Select value={method} onChange={(e) => setMethod(e.target.value as PayMode)}>{MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select></Field>
        </div>
        <div className="flex items-center justify-between pt-2">
          <span className="font-semibold">Refund value: {money(lines.length ? refundValue(inv, lines) : 0, currency)}</span>
          <Button variant="destructive" disabled={!lines.length || !reason.trim()} onClick={async () => (await act(() => refundSale(inv.id, lines, reason.trim(), method), "Refund recorded")).ok && close()}>Confirm refund</Button>
        </div>
      </div>
    </Modal>
  );
}
