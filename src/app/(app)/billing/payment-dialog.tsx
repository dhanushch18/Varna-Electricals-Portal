"use client";
import { Banknote, CheckCircle2, CreditCard, Landmark, NotebookPen, Smartphone, type LucideIcon } from "lucide-react";
import { PAY_LABELS, type PayMode, type PaymentMethod } from "@/lib/types";
import { cn, money, round2 } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";

const METHODS: [PaymentMethod, LucideIcon][] = [["cash", Banknote], ["upi", Smartphone], ["card", CreditCard], ["bank", Landmark], ["credit", NotebookPen]];

export interface Payment { method: PaymentMethod; paidNow: number; paidVia: PayMode; tendered: string; notes: string }

/** Cash typed by the cashier that cannot be right: less than the bill, or a scanned barcode. */
export const cashProblem = (p: Payment, total: number) => {
  if (p.method !== "cash" || !p.tendered) return null;
  if (/^\d{8,}$/.test(p.tendered)) return "That looks like a barcode, not an amount.";
  return Number(p.tendered) < total ? "Less than the bill. For part payment choose Credit / Due." : null;
};

export function PaymentDialog({ open, onClose, total, currency, value, onChange, hasCustomer, customerName, onComplete, editing }: {
  open: boolean;
  onClose: () => void;
  total: number;
  currency: string;
  value: Payment;
  onChange: (patch: Partial<Payment>) => void;
  hasCustomer: boolean;
  customerName: string;
  onComplete: () => void;
  editing: boolean;
}) {
  const { method, tendered, paidNow } = value;
  const quick = [...new Set([total, ...[100, 500, 2000].map((n) => Math.ceil(total / n) * n)])];
  const change = round2(Number(tendered) - total);
  const due = Math.max(0, round2(total - paidNow));
  const problem =
    method === "credit" && !hasCustomer && due > 0 ? "Credit needs a saved customer. Close this and pick one (F4)."
    : method === "credit" && paidNow > total ? "Received amount is more than the bill."
    : cashProblem(value, total);

  return (
    <Modal open={open} onClose={onClose} title={editing ? "Save changes" : "Take payment"} description={customerName}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!problem) onComplete(); }}>
        <div className="rounded-xl bg-[#0b2f50] p-4 text-center text-white">
          <p className="text-xs uppercase tracking-wide text-slate-300">Amount payable</p>
          <p className="text-4xl font-bold tabular-nums">{money(total, currency)}</p>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" role="radiogroup" aria-label="Payment method">
          {METHODS.map(([key, Icon]) => (
            <button key={key} type="button" role="radio" aria-checked={method === key} onClick={() => onChange({ method: key })}
              className={cn("flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-border p-2 text-xs font-medium hover:border-primary", method === key && "border-primary bg-primary/10 text-primary ring-1 ring-primary")}>
              <Icon className="size-5" /> {key === "credit" ? "Credit" : PAY_LABELS[key]}
            </button>
          ))}
        </div>

        {method === "cash" && (
          <div className="space-y-2">
            <Field label="Cash received (leave empty if exact)">
              <Input autoFocus inputMode="decimal" className="h-11 text-lg" value={tendered} placeholder={String(total)} onChange={(e) => onChange({ tendered: e.target.value.replace(/[^\d.]/g, "") })} />
            </Field>
            <div className="flex flex-wrap gap-2">
              {quick.map((n, i) => <Button key={n} size="sm" variant="outline" onClick={() => onChange({ tendered: String(n) })}>{i === 0 ? "Exact" : money(n, currency)}</Button>)}
            </div>
            {change > 0 && !problem && (
              <p className="flex justify-between rounded-lg bg-emerald-50 px-3 py-2 font-semibold text-emerald-800"><span>Return to customer</span><span>{money(change, currency)}</span></p>
            )}
          </div>
        )}

        {method === "credit" && (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Received now">
              <Input autoFocus type="number" min={0} step="any" value={paidNow || ""} placeholder="0" onChange={(e) => onChange({ paidNow: Math.max(0, Number(e.target.value)) })} />
            </Field>
            <Field label="Received by">
              <Select value={value.paidVia} disabled={!paidNow} onChange={(e) => onChange({ paidVia: e.target.value as PayMode })}>
                {(["cash", "card", "bank", "upi"] as const).map((m) => <option key={m} value={m}>{PAY_LABELS[m]}</option>)}
              </Select>
            </Field>
            <p className="col-span-2 flex justify-between rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700"><span>Balance due</span><span>{money(due, currency)}</span></p>
          </div>
        )}

        <Textarea aria-label="Invoice notes" placeholder="Note on the invoice (optional)" className="min-h-10" value={value.notes} onChange={(e) => onChange({ notes: e.target.value })} />
        {problem && <p role="alert" className="text-sm text-red-600">{problem}</p>}
        <Button type="submit" variant="success" size="lg" className="w-full" autoFocus={method !== "cash" && method !== "credit"} disabled={!!problem}>
          <CheckCircle2 /> {editing ? "Save changes" : "Complete bill"} (Enter / F9)
        </Button>
      </form>
    </Modal>
  );
}
