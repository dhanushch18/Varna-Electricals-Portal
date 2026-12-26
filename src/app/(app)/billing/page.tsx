"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ClipboardList, FileDown, Minus, PauseCircle, Plus, Printer, ScanLine, ShoppingCart, SlidersHorizontal, Trash2, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { act, getDb, useApp } from "@/lib/store";
import { createSale, editSale, saveCustomer } from "@/lib/api";
import { can } from "@/lib/domain/core";
import { computeTotals, paidAmount, type CartLine } from "@/lib/domain/sales";
import { customerBalance } from "@/lib/domain/parties";
import type { Invoice, Product } from "@/lib/types";
import { cn, fmtDateTime, money, round2, round3, uid } from "@/lib/utils";
import { categoryStyle } from "@/components/category-style";
import { Card, Empty } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/dialog";
import { FormDialog } from "@/components/form-dialog";
import { printInvoice } from "@/components/receipt";
import { downloadInvoicePdf } from "@/lib/pdf";
import { cashProblem, PaymentDialog, type Payment } from "./payment-dialog";

export default function Page() {
  return <Suspense><Billing /></Suspense>;
}

function Billing() {
  const editId = useSearchParams().get("edit");
  return <Pos key={editId ?? "new"} editId={editId} />;
}

interface Held { id: string; at: string; cart: CartLine[]; customerId: string; walkIn: string; billDiscount: number; notes: string }

/** Bills parked at the counter. They stay on this computer and do not reserve stock. */
function useHeldBills(userId: string) {
  const key = `varna-held-${userId}`;
  const [held, setHeld] = useState<Held[]>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? "[]"); } catch { return []; }
  });
  const save = (next: Held[]) => {
    setHeld(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  return [held, save] as const;
}

function NumberBox({ value, onChange, label, disabled, className }: { value: number; onChange: (n: number) => void; label: string; disabled?: boolean; className?: string }) {
  return (
    <Input type="number" min={0} step="any" aria-label={label} disabled={disabled} className={cn("h-8 px-2 text-right", className)} value={value || ""} placeholder="0"
      onFocus={(e) => e.target.select()} onChange={(e) => onChange(Math.max(0, Number(e.target.value)))} />
  );
}

function Pos({ editId }: { editId: string | null }) {
  const { db, user, isAdmin, currency } = useApp();
  const router = useRouter();
  const editing = isAdmin && editId ? db.invoices.find((i) => i.id === editId && i.status === "completed" && !i.refunds.length) : undefined;
  const emptyPayment = (): Payment => ({ method: db.settings.defaultPayment, paidNow: 0, paidVia: "cash", tendered: "", notes: "" });

  const [cart, setCart] = useState<CartLine[]>(() => editing?.lines.map((l) => ({ productId: l.productId, qty: l.qty, price: l.price, discount: l.discount })) ?? []);
  const [customerId, setCustomerId] = useState(editing?.customerId ?? "");
  const [walkIn, setWalkIn] = useState(editing && !editing.customerId ? editing.customerName : "");
  const [billDiscount, setBillDiscount] = useState(editing?.invoiceDiscount ?? 0);
  const [payment, setPayment] = useState<Payment>(() => (editing ? { ...emptyPayment(), method: editing.method, paidNow: paidAmount(db, editing), notes: editing.notes ?? "" } : emptyPayment()));
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [active, setActive] = useState(0);
  const [expanded, setExpanded] = useState("");
  const [paying, setPaying] = useState(false);
  const [adding, setAdding] = useState(false);
  const [recalling, setRecalling] = useState(false);
  const [done, setDone] = useState<{ invoice: Invoice; change: number } | null>(null);
  const [requestId, setRequestId] = useState(uid);
  const [held, setHeld] = useHeldBills(user.id);
  const search = useRef<HTMLInputElement>(null);
  const customerSelect = useRef<HTMLSelectElement>(null);

  const q = query.trim().toLowerCase();
  const results = db.products
    .filter((p) => !p.archived && (!category || p.categoryId === category) && (!q || `${p.name} ${p.sku} ${p.barcode ?? ""} ${p.brand ?? ""}`.toLowerCase().includes(q)))
    .slice(0, 60);
  const categoryName = (id: string) => db.categories.find((c) => c.id === id)?.name;
  const taxRate = editing?.taxRate ?? db.settings.taxRate;
  const inclusive = editing?.taxInclusive ?? db.settings.pricesIncludeTax;
  const totals = computeTotals(cart, billDiscount, taxRate, inclusive);
  const discounts = can(db, user, "giveDiscount");
  const customer = db.customers.find((c) => c.id === customerId);
  const outstanding = customer ? customerBalance(db, customer) : 0;
  const itemCount = round3(cart.reduce((a, l) => a + l.qty, 0));
  /** Stock that can go on this bill (an edited invoice gets its own quantity back). */
  const available = (p: Product) => round3(p.stock + (editing?.lines.find((l) => l.productId === p.id)?.qty ?? 0));
  const short = db.settings.allowNegativeStock ? [] : cart.filter((l) => l.qty > available(db.products.find((p) => p.id === l.productId)!));
  const invalid = !cart.length || cart.some((l) => !(l.qty > 0)) || short.length > 0 || totals.total < 0;

  function add(p: Product) {
    setCart((c) => (c.some((l) => l.productId === p.id) ? c.map((l) => (l.productId === p.id ? { ...l, qty: round3(l.qty + 1) } : l)) : [...c, { productId: p.id, qty: 1, price: p.sellingPrice, discount: 0 }]));
    setQuery("");
    setActive(0);
    search.current?.focus();
  }
  const update = (id: string, patch: Partial<CartLine>) => setCart((c) => c.map((l) => (l.productId === id ? { ...l, ...patch } : l)));

  function onSearchKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowRight") { if (q) { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); } }
    if (e.key === "ArrowUp" || e.key === "ArrowLeft") { if (q) { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); } }
    if (e.key === "Escape") setQuery("");
    if (e.key !== "Enter" || !q) return;
    e.preventDefault();
    // A barcode scanner types the code and presses Enter: exact codes win over the highlighted result.
    const exact = db.products.find((p) => !p.archived && (p.barcode?.toLowerCase() === q || p.sku.toLowerCase() === q));
    const pick = exact ?? results[active];
    if (pick) add(pick);
    else toast.error(`No product matches "${query}".`);
  }

  function clearBill() {
    setCart([]); setCustomerId(""); setWalkIn(""); setBillDiscount(0); setExpanded("");
    setPayment(emptyPayment());
    setRequestId(uid());
  }

  function nextBill() {
    setDone(null);
    clearBill();
    if (editing) router.replace("/billing");
    setTimeout(() => search.current?.focus());
  }

  function openPayment() {
    if (done || adding || recalling) return;
    if (invalid) return void toast.error(short.length ? "Some quantities are more than the stock available." : "Add a product and quantity first.");
    setPaying(true);
  }

  async function complete() {
    if (done || invalid || cashProblem(payment, totals.total)) return;
    const { method, paidVia, notes, tendered } = payment;
    const paid = method === "credit" ? payment.paidNow : totals.total;
    const input = { requestId, customerId: customerId || undefined, customerName: walkIn, lines: cart, invoiceDiscount: billDiscount, method, paid, paidVia, notes: notes.trim() || undefined };
    const result = await act(() => (editing ? editSale(editing.id, input) : createSale(input)), editing ? "Invoice updated" : "Bill saved");
    if (!result.ok) return;
    setPaying(false);
    const invoice = getDb().invoices.find((i) => i.id === result.value);
    if (!invoice) return void clearBill();
    setDone({ invoice, change: method === "cash" && tendered ? round2(Number(tendered) - totals.total) : 0 });
  }

  function hold() {
    if (!cart.length) return;
    setHeld([{ id: uid(), at: new Date().toISOString(), cart, customerId, walkIn, billDiscount, notes: payment.notes }, ...held]);
    clearBill();
    toast.success("Bill held. Recall it when the customer is ready.");
    search.current?.focus();
  }

  function recall(bill: Held) {
    const lines = bill.cart.filter((l) => db.products.some((p) => p.id === l.productId && !p.archived));
    if (lines.length < bill.cart.length) toast.warning("Some products are no longer available and were left out.");
    const parked = cart.length ? [{ id: uid(), at: new Date().toISOString(), cart, customerId, walkIn, billDiscount, notes: payment.notes }] : [];
    setHeld([...parked, ...held.filter((h) => h.id !== bill.id)]);
    clearBill();
    setCart(lines);
    setCustomerId(db.customers.some((c) => c.id === bill.customerId) ? bill.customerId : "");
    setWalkIn(bill.walkIn);
    setBillDiscount(bill.billDiscount);
    setPayment({ ...emptyPayment(), notes: bill.notes });
    setRecalling(false);
  }

  const keys = useRef({ pay: openPayment, complete, paying });
  keys.current = { pay: openPayment, complete, paying };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!["F2", "F4", "F9"].includes(e.key)) return;
      e.preventDefault();
      if (e.repeat) return;
      if (e.key === "F9") return keys.current.paying ? keys.current.complete() : keys.current.pay();
      if (keys.current.paying) return;
      (e.key === "F2" ? search : customerSelect).current?.focus();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const chip = (id: string, label: string, Icon?: React.ElementType) => (
    <button key={id} onClick={() => { setCategory(id); setActive(0); }} aria-pressed={category === id}
      className={cn("flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-white px-3 py-1.5 text-sm hover:border-primary", category === id && "border-primary bg-primary text-white")}>
      {Icon && <Icon className="size-3.5" />} {label}
    </button>
  );

  return (
    <>
      <h1 className="sr-only">{editing ? `Edit ${editing.number}` : "Billing / POS"}</h1>
      {/* On wide screens the counter fits the window: only the product list and the bill lines scroll. */}
      <div className="grid grid-cols-1 gap-4 pb-16 *:min-w-0 xl:h-[calc(100dvh-6.25rem)] xl:grid-cols-[1fr_minmax(400px,440px)] xl:grid-rows-1 xl:pb-0">
        <section className="flex min-h-0 flex-col gap-3" aria-label="Products">
          <div className="relative">
            <ScanLine className="absolute left-3.5 top-3.5 size-5 text-primary" />
            <Input ref={search} autoFocus aria-label="Search or scan product" className="h-12 rounded-lg pl-11 pr-24 text-base shadow-xs" placeholder="Scan barcode, or type name / SKU / brand" value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onSearchKey} />
            <kbd className="absolute right-3 top-3 rounded border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground">F2</kbd>
          </div>
          <div className="flex shrink-0 gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
            {chip("", "All items")}
            {db.categories.filter((c) => db.products.some((p) => !p.archived && p.categoryId === c.id)).map((c) => chip(c.id, c.name, categoryStyle(c.name).Icon))}
          </div>
          <div className="max-h-[60vh] min-h-0 flex-1 overflow-y-auto xl:max-h-none">
            <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5 p-0.5">
              {results.map((p, i) => {
                const { Icon, tone } = categoryStyle(categoryName(p.categoryId));
                const inCart = cart.find((l) => l.productId === p.id)?.qty;
                const out = available(p) <= 0;
                return (
                  <button key={p.id} onClick={() => add(p)} disabled={out && !db.settings.allowNegativeStock}
                    className={cn("relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-border bg-white text-left transition hover:border-primary hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:shadow-none",
                      inCart && "border-primary", q && i === active && "ring-2 ring-primary")}>
                    <span className={cn("flex h-20 items-center justify-center [@media(max-height:760px)]:h-14", p.image ? "bg-white" : tone)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p.image ? <img src={p.image} alt="" className="size-full object-contain" loading="lazy" /> : <Icon className="size-8" aria-hidden />}
                    </span>
                    {inCart !== undefined && <span className="absolute right-1.5 top-1.5 min-w-6 rounded-full bg-primary px-1.5 py-0.5 text-center text-xs font-bold text-white">{inCart}</span>}
                    <span className="flex flex-1 flex-col gap-1 p-2.5">
                      <span className="line-clamp-2 min-h-9 text-[13px] font-medium leading-tight">{p.name}</span>
                      <span className="text-base font-bold tabular-nums text-primary">{money(p.sellingPrice, currency)}</span>
                      <span className={cn("text-xs", out ? "font-medium text-red-600" : p.stock <= p.minStock ? "font-medium text-amber-600" : "text-muted-foreground")}>
                        {out ? "Out of stock" : `${p.stock} ${p.unit} in stock`}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            {!results.length && <Empty message="No products found." />}
          </div>
        </section>

        <Card id="bill" className="flex min-h-0 scroll-mt-16 flex-col overflow-hidden p-0">
          <div className="space-y-2 border-b border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-semibold">
                <ShoppingCart className="size-4 text-primary" /> {editing ? `Editing ${editing.number}` : "Current bill"}
                {cart.length > 0 && <span className="rounded-full bg-muted px-2 text-xs font-medium">{cart.length} item(s) · {itemCount} qty</span>}
              </h2>
              <span className="flex gap-1">
                {!editing && held.length > 0 && <Button size="sm" variant="outline" onClick={() => setRecalling(true)}><ClipboardList /> Held ({held.length})</Button>}
                {!editing && <Button size="sm" variant="ghost" onClick={hold} disabled={!cart.length} title="Park this bill and serve the next customer"><PauseCircle /> Hold</Button>}
                <Button size="sm" variant="ghost" onClick={editing ? nextBill : clearBill} disabled={!cart.length && !editing} className="text-red-600">{editing ? "Stop editing" : "Clear"}</Button>
              </span>
            </div>
            <div className="flex gap-2">
              <Select ref={customerSelect} aria-label="Customer (F4)" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                <option value="">Walk-in customer</option>
                {db.customers.filter((c) => !c.archived || c.id === customerId).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.mobile}</option>)}
              </Select>
              {!customerId && <Input aria-label="Walk-in name" placeholder="Name (optional)" value={walkIn} onChange={(e) => setWalkIn(e.target.value)} />}
              {can(db, user, "addCustomers") && <Button variant="outline" size="icon" className="size-9 shrink-0" aria-label="Add customer" title="New customer" onClick={() => setAdding(true)}><UserPlus /></Button>}
            </div>
            {outstanding > 0 && <p className="rounded bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">Previous balance: {money(outstanding, currency)}</p>}
          </div>

          <div className="max-h-[55vh] min-h-32 flex-1 overflow-y-auto xl:max-h-none">
            {cart.map((l, index) => {
              const p = db.products.find((x) => x.id === l.productId)!;
              const open = expanded === l.productId;
              const tooMany = short.includes(l);
              return (
                <div key={l.productId} className={cn("border-b border-border px-3 py-2", tooMany && "bg-red-50")}>
                  <div className="flex items-start gap-2 text-sm">
                    <span className="w-4 pt-px text-xs text-muted-foreground">{index + 1}</span>
                    <span className="min-w-0 flex-1 font-medium leading-snug">{p.name}</span>
                    <span className="font-semibold tabular-nums">{money(round2(l.qty * l.price - l.discount), currency)}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 pl-6">
                    <span className="flex items-center">
                      <Button size="icon" variant="outline" className="rounded-r-none" aria-label={`Less ${p.name}`} onClick={() => update(l.productId, { qty: Math.max(1, round3(l.qty - 1)) })}><Minus /></Button>
                      <NumberBox value={l.qty} onChange={(qty) => update(l.productId, { qty })} label={`Quantity of ${p.name}`} className="w-16 rounded-none border-x-0 text-center font-semibold" />
                      <Button size="icon" variant="outline" className="rounded-l-none" aria-label={`More ${p.name}`} onClick={() => update(l.productId, { qty: round3(l.qty + 1) })}><Plus /></Button>
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                      {p.unit} × {money(l.price, currency)}
                      {l.discount > 0 && <span className="text-emerald-700"> · less {money(l.discount, currency)}</span>}
                    </span>
                    {(isAdmin || discounts) && (
                      <Button size="icon" variant={open ? "default" : "ghost"} aria-expanded={open} aria-label={`Rate and discount for ${p.name}`} title="Rate / discount" onClick={() => setExpanded(open ? "" : l.productId)}><SlidersHorizontal /></Button>
                    )}
                    <Button size="icon" variant="ghost" aria-label={`Remove ${p.name}`} title="Remove" onClick={() => setCart((c) => c.filter((x) => x.productId !== l.productId))}><Trash2 className="text-red-600" /></Button>
                  </div>
                  {open && (
                    <div className="mt-2 grid grid-cols-2 gap-2 pl-6">
                      <Field label="Rate"><NumberBox value={l.price} onChange={(price) => update(l.productId, { price })} label="Rate" disabled={!isAdmin} /></Field>
                      <Field label="Item discount (amount)"><NumberBox value={l.discount} onChange={(discount) => update(l.productId, { discount })} label="Item discount" disabled={!discounts} /></Field>
                    </div>
                  )}
                  {tooMany && <p className="mt-1 pl-6 text-xs font-medium text-red-700">Only {available(p)} {p.unit} in stock.</p>}
                </div>
              );
            })}
            {!cart.length && <Empty message="Scan a barcode or tap a product to start the bill." />}
          </div>

          <div className="space-y-1 border-t border-border bg-slate-50 p-3 text-sm tabular-nums [@media(max-height:760px)]:py-2">
            <div className="flex justify-between"><span>Subtotal</span><span>{money(totals.subtotal, currency)}</span></div>
            {discounts && (
              <label className="flex items-center justify-between"><span>Bill discount</span><NumberBox value={billDiscount} onChange={setBillDiscount} label="Bill discount" className="h-7 w-28" /></label>
            )}
            <div className="flex justify-between text-muted-foreground"><span>{db.settings.taxName} {taxRate}% {inclusive ? "(included)" : ""}</span><span>{money(totals.tax, currency)}</span></div>
            <div className="flex items-baseline justify-between pt-1 [@media(max-height:760px)]:hidden"><span className="text-base font-semibold">Total</span><span className="text-3xl font-bold text-[#0b2f50]">{money(totals.total, currency)}</span></div>
            <Button variant="success" size="lg" className="mt-1 h-13 w-full text-lg" disabled={invalid || !!done} onClick={openPayment}>
              {editing ? "Review & save" : "Pay"} {cart.length > 0 && money(totals.total, currency)} <kbd className="rounded bg-white/20 px-1.5 text-xs">F9</kbd>
            </Button>
          </div>
        </Card>
      </div>

      {cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-white p-2 lg:left-60 xl:hidden">
          <Button size="lg" className="w-full" onClick={() => document.getElementById("bill")?.scrollIntoView({ behavior: "smooth" })}>
            View bill · {cart.length} item(s) · {money(totals.total, currency)}
          </Button>
        </div>
      )}

      <PaymentDialog
        open={paying} onClose={() => setPaying(false)} total={totals.total} currency={currency} value={payment} editing={!!editing}
        onChange={(patch) => setPayment((p) => ({ ...p, ...patch }))} hasCustomer={!!customerId}
        customerName={customer?.name ?? (walkIn || "Walk-in customer")} onComplete={complete}
      />

      <Modal open={!!done} onClose={nextBill} title={`${done?.invoice.number ?? ""} saved`} description={done ? `${money(done.invoice.total, currency)} · ${done.invoice.customerName}` : ""}>
        {done && (
          <div className="space-y-3">
            {done.change > 0 && <p className="rounded-lg bg-emerald-50 p-3 text-center text-lg font-bold text-emerald-800">Return {money(done.change, currency)}</p>}
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => printInvoice(db, done.invoice)}><Printer /> Print</Button>
              <Button variant="outline" onClick={() => downloadInvoicePdf(db, done.invoice)}><FileDown /> PDF</Button>
              <Button variant="outline" onClick={() => router.push(`/sales/${done.invoice.id}`)}>View invoice</Button>
              <Button variant="success" autoFocus onClick={nextBill}>Next bill</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={recalling} onClose={() => setRecalling(false)} title="Held bills" description="Stock is not reserved for held bills.">
        {held.map((h) => (
          <div key={h.id} className="flex items-center justify-between gap-2 border-b border-border py-2 text-sm">
            <span>
              <b>{db.customers.find((c) => c.id === h.customerId)?.name ?? (h.walkIn || "Walk-in customer")}</b>
              <span className="block text-xs text-muted-foreground">{fmtDateTime(h.at)} · {h.cart.length} item(s) · {money(computeTotals(h.cart, h.billDiscount, taxRate, inclusive).total, currency)}</span>
            </span>
            <span className="flex gap-1">
              <Button size="sm" onClick={() => recall(h)}>Recall</Button>
              <Button size="icon" variant="ghost" aria-label="Discard held bill" onClick={() => { setHeld(held.filter((x) => x.id !== h.id)); if (held.length === 1) setRecalling(false); }}><X /></Button>
            </span>
          </div>
        ))}
      </Modal>

      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        title="Add customer"
        fields={[{ name: "name", label: "Name", required: true }, { name: "mobile", label: "Mobile", required: true }, { name: "address", label: "Address", full: true }]}
        onSubmit={async (v) => {
          const r = await act(() => saveCustomer({ ...v, openingBalance: 0 }), "Customer added");
          if (r.ok) setCustomerId(r.value);
          return r.ok;
        }}
      />
    </>
  );
}
