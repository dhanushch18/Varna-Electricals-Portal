"use client";
import { useState } from "react";
import { Ban, Eye, FileDown, HandCoins, PackageCheck, Pencil, Plus, Trash2 } from "lucide-react";
import { act, useApp } from "@/lib/store";
import { purchaseDue, purchasePayStatus, purchaseTotals } from "@/lib/domain/purchases";
import { cancelPurchase, payPurchase, receivePurchase, savePurchase } from "@/lib/api";
import { exportPdf } from "@/lib/export";
import { PAY_LABELS, type Purchase } from "@/lib/types";
import { dayKey, fmtDate, money, round2 } from "@/lib/utils";
import { Badge, DataTable, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Confirm, Modal } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { FormDialog } from "@/components/form-dialog";

export default function Purchases() {
  const { db, currency } = useApp();
  const [edit, setEdit] = useState<Purchase | "new" | null>(null);
  const [view, setView] = useState<Purchase | null>(null);
  const [pay, setPay] = useState<Purchase | null>(null);
  const [confirm, setConfirm] = useState<{ po: Purchase; type: "receive" | "cancel" } | null>(null);
  const supplier = (id: string) => db.suppliers.find((s) => s.id === id)?.name ?? "—";

  const receipt = (p: Purchase) => exportPdf(
    p.number, `${db.settings.shopName} - ${p.status === "draft" ? "Purchase order" : "Purchase receipt"} ${p.number}`,
    [{ key: "name", label: "Product" }, { key: "qty", label: "Qty" }, { key: "price", label: "Price", type: "money" }, { key: "discount", label: "Discount", type: "money" }, { key: "amount", label: "Amount", type: "money" }],
    p.lines.map((l) => ({ name: l.name, qty: `${l.qty} ${l.unit}`, price: l.price, discount: l.discount, amount: round2(l.qty * l.price - l.discount) })),
    [`Supplier: ${supplier(p.supplierId)}`, `Date: ${fmtDate(p.date)}${p.supplierRef ? `   Supplier ref: ${p.supplierRef}` : ""}`,
      `Subtotal ${p.subtotal.toFixed(2)}   Discount ${p.discount.toFixed(2)}   Tax ${p.tax.toFixed(2)}   Total ${db.settings.currency} ${p.total.toFixed(2)}`,
      ...(p.status === "received" ? [`Due: ${purchaseDue(db, p).toFixed(2)}`] : [])],
  );

  return (
    <>
      <PageHeader title="Purchases" description="Stock is added only when you confirm the goods are received.">
        <Button onClick={() => setEdit("new")}><Plus /> New purchase</Button>
      </PageHeader>
      <DataTable
        rows={db.purchases}
        search={(p) => `${p.number} ${supplier(p.supplierId)} ${p.supplierRef ?? ""}`}
        empty="No purchases yet."
        columns={[
          { header: "Number", sort: (p) => p.number, cell: (p) => <span className="font-medium">{p.number}</span> },
          { header: "Date", sort: (p) => p.date, cell: (p) => fmtDate(p.date) },
          { header: "Supplier", sort: (p) => supplier(p.supplierId), cell: (p) => supplier(p.supplierId) },
          { header: "Status", cell: (p) => <Badge value={p.status} /> },
          { header: "Payment", cell: (p) => (p.status === "received" ? <Badge value={purchasePayStatus(db, p)} /> : "—") },
          { header: "Total", right: true, sort: (p) => p.total, cell: (p) => money(p.total, currency) },
          { header: "Actions", right: true, cell: (p) => (
            <span className="flex justify-end gap-1">
              <Button size="icon" variant="ghost" aria-label="View" title="View" onClick={() => setView(p)}><Eye /></Button>
              <Button size="icon" variant="ghost" aria-label="Download receipt" title="Download PDF" onClick={() => receipt(p)}><FileDown /></Button>
              {p.status === "draft" && (
                <>
                  <Button size="icon" variant="ghost" aria-label="Edit" title="Edit" onClick={() => setEdit(p)}><Pencil /></Button>
                  <Button size="sm" variant="success" onClick={() => setConfirm({ po: p, type: "receive" })}><PackageCheck /> Receive</Button>
                </>
              )}
              {purchaseDue(db, p) > 0 && <Button size="sm" variant="outline" onClick={() => setPay(p)}><HandCoins /> Pay</Button>}
              {p.status !== "cancelled" && <Button size="icon" variant="ghost" aria-label="Cancel" title="Cancel" onClick={() => setConfirm({ po: p, type: "cancel" })}><Ban className="text-red-600" /></Button>}
            </span>
          ) },
        ]}
      />
      <Modal open={!!edit} onClose={() => setEdit(null)} wide title={edit === "new" ? "New purchase" : "Edit purchase"}>
        {edit && <PurchaseForm existing={edit === "new" ? undefined : edit} onDone={() => setEdit(null)} />}
      </Modal>
      <Modal open={!!view} onClose={() => setView(null)} wide title={view?.number ?? ""} description={view ? `${supplier(view.supplierId)} · ${fmtDate(view.date)}` : ""}>
        {view && (
          <div className="text-sm">
            {view.lines.map((l) => <div key={l.productId} className="flex justify-between border-b border-border py-1"><span>{l.name} × {l.qty} {l.unit} @ {money(l.price, currency)}</span><span>{money(round2(l.qty * l.price - l.discount), currency)}</span></div>)}
            <p className="mt-2 text-right">Discount {money(view.discount, currency)} · Tax {money(view.tax, currency)} · <b>Total {money(view.total, currency)}</b></p>
            {view.notes && <p className="mt-2">Notes: {view.notes}</p>}
            {db.payments.filter((x) => x.purchaseId === view.id).map((x) => <p key={x.id} className="text-muted-foreground">Paid {money(x.amount, currency)} by {PAY_LABELS[x.method]} on {fmtDate(x.date)}</p>)}
          </div>
        )}
      </Modal>
      <FormDialog open={!!pay} onClose={() => setPay(null)} title={`Pay supplier for ${pay?.number}`} initial={pay ? { amount: purchaseDue(db, pay), method: "cash" } : undefined}
        fields={[{ name: "amount", label: "Amount", type: "number", required: true }, { name: "method", label: "Method", type: "select", required: true, options: (["cash", "card", "bank", "upi"] as const).map((m) => ({ value: m, label: PAY_LABELS[m] })) }]}
        onSubmit={async (v) => (await act(() => payPurchase(pay!.id, v.amount, v.method), "Payment recorded")).ok} />
      <Confirm open={!!confirm} onClose={() => setConfirm(null)}
        title={confirm?.type === "receive" ? `Receive ${confirm.po.number}?` : `Cancel ${confirm?.po.number}?`}
        message={confirm?.type === "receive" ? "Stock will be added and product cost prices updated." : "If goods were already received, the stock is removed again."}
        action={confirm?.type === "receive" ? "Confirm received" : "Cancel purchase"}
        onConfirm={() => act(() => (confirm!.type === "receive" ? receivePurchase : cancelPurchase)(confirm!.po.id), confirm!.type === "receive" ? "Stock updated" : "Purchase cancelled")} />
    </>
  );
}

function PurchaseForm({ existing, onDone }: { existing?: Purchase; onDone: () => void }) {
  const { db, currency } = useApp();
  const [supplierId, setSupplier] = useState(existing?.supplierId ?? "");
  const [date, setDate] = useState(existing?.date ?? dayKey());
  const [ref, setRef] = useState(existing?.supplierRef ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [discount, setDiscount] = useState(existing?.discount ?? 0);
  const [taxRate, setTax] = useState(existing?.taxRate ?? db.settings.taxRate);
  const [lines, setLines] = useState(existing?.lines.map(({ productId, qty, price, discount }) => ({ productId, qty, price, discount })) ?? []);
  const totals = purchaseTotals(lines, discount, taxRate);
  const num = (value: number, label: string, onChange: (n: number) => void) => <Input type="number" min={0} step="any" aria-label={label} placeholder={label} value={value || ""} onChange={(e) => onChange(Math.max(0, Number(e.target.value)))} />;
  const save = async () => (await act(() => savePurchase({ id: existing?.id, supplierId, date, supplierRef: ref || undefined, notes: notes || undefined, discount, taxRate, lines }), "Saved as draft. Press Receive when the goods arrive.")).ok && onDone();
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label="Supplier *"><Select value={supplierId} onChange={(e) => setSupplier(e.target.value)}><option value="">Select…</option>{db.suppliers.filter((s) => !s.archived).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Supplier bill no."><Input value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
      </div>
      <Select aria-label="Add product" value="" onChange={(e) => {
        const p = db.products.find((x) => x.id === e.target.value);
        if (p) setLines([...lines, { productId: p.id, qty: 1, price: p.purchasePrice, discount: 0 }]);
      }}>
        <option value="">+ Add product…</option>
        {db.products.filter((p) => !p.archived && !lines.some((l) => l.productId === p.id)).sort((a, b) => a.name.localeCompare(b.name)).map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku}) · stock {p.stock}</option>)}
      </Select>
      {lines.length > 0 && <div className="grid grid-cols-[1fr_5rem_6rem_6rem_2rem] gap-2 text-xs text-muted-foreground"><span>Product</span><span>Qty</span><span>Price</span><span>Discount</span></div>}
      {lines.map((l, i) => {
        const update = (patch: object) => setLines(lines.map((x, j) => (i === j ? { ...x, ...patch } : x)));
        return (
          <div key={l.productId} className="grid grid-cols-[1fr_5rem_6rem_6rem_2rem] items-center gap-2 text-sm">
            <span>{db.products.find((p) => p.id === l.productId)?.name}</span>
            {num(l.qty, "Qty", (qty) => update({ qty }))}
            {num(l.price, "Price", (price) => update({ price }))}
            {num(l.discount, "Discount", (d) => update({ discount: d }))}
            <Button size="icon" variant="ghost" aria-label="Remove line" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 className="text-red-600" /></Button>
          </div>
        );
      })}
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label="Bill discount">{num(discount, "0", setDiscount)}</Field>
        <Field label={`${db.settings.taxName} %`}>{num(taxRate, "0", setTax)}</Field>
        <Field label="Notes"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
      <div className="flex items-center justify-between">
        <span>Subtotal {money(totals.subtotal, currency)} · Tax {money(totals.tax, currency)} · <b>Total {money(totals.total, currency)}</b></span>
        <Button onClick={save}>Save draft</Button>
      </div>
    </div>
  );
}
