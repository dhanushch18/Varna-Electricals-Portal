"use client";
import { useState } from "react";
import { Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import { act, useApp } from "@/lib/store";
import { deleteExpense, saveExpense } from "@/lib/api";
import { PAY_LABELS, type Expense } from "@/lib/types";
import { dayKey, fmtDate, inRange, money, sum } from "@/lib/utils";
import { Card, DataTable, PageHeader, Stat } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Confirm, Modal } from "@/components/ui/dialog";
import { FormDialog } from "@/components/form-dialog";

const CATEGORIES = ["Rent", "Utilities", "Salary", "Transport", "Maintenance", "Staff welfare", "Other"];

export default function Expenses() {
  const { db, currency } = useApp();
  const [edit, setEdit] = useState<Expense | "new" | null>(null);
  const [remove, setRemove] = useState<Expense | null>(null);
  const [attachment, setAttachment] = useState<string | null>(null);
  const [f, setF] = useState({ month: "", category: "" });
  const rows = db.expenses.filter((e) => (!f.month || e.date.startsWith(f.month)) && (!f.category || e.category === f.category)).sort((a, b) => b.date.localeCompare(a.date));
  const today = dayKey();
  const total = sum(rows, (e) => e.amount);
  const byCategory = [...new Set(rows.map((e) => e.category))].map((name) => ({ name, value: sum(rows.filter((e) => e.category === name), (e) => e.amount) })).sort((a, b) => b.value - a.value);
  return (
    <>
      <PageHeader title="Expenses"><Button onClick={() => setEdit("new")}><Plus /> Add expense</Button></PageHeader>
      <div className="mb-4 grid gap-3 md:grid-cols-3">
        <div className="space-y-3">
          <Stat label="Today" value={money(sum(db.expenses.filter((e) => e.date === today), (e) => e.amount), currency)} />
          <Stat label="This month" value={money(sum(db.expenses.filter((e) => inRange(e.date, `${today.slice(0, 7)}-01`, today)), (e) => e.amount), currency)} tone="amber" />
        </div>
        <Card className="md:col-span-2">
          <h2 className="mb-2 text-sm font-semibold">By category ({f.month || "all time"})</h2>
          {byCategory.map((c) => (
            <div key={c.name} className="mb-2 text-sm">
              <div className="flex justify-between"><span>{c.name}</span><span>{money(c.value, currency)}</span></div>
              <div className="h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${(c.value / total) * 100}%` }} /></div>
            </div>
          ))}
        </Card>
      </div>
      <DataTable
        rows={rows}
        search={(e) => `${e.title} ${e.category} ${e.description ?? ""}`}
        empty="No expenses recorded."
        filters={
          <>
            <Input type="month" aria-label="Month" className="w-44" value={f.month} onChange={(e) => setF({ ...f, month: e.target.value })} />
            <Select aria-label="Category" className="w-44" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              <option value="">All categories</option>
              {[...new Set([...CATEGORIES, ...db.expenses.map((e) => e.category)])].map((c) => <option key={c}>{c}</option>)}
            </Select>
          </>
        }
        columns={[
          { header: "Date", sort: (e) => e.date, cell: (e) => fmtDate(e.date) },
          { header: "Title", sort: (e) => e.title, cell: (e) => <span className="font-medium">{e.title}<span className="block text-xs font-normal text-muted-foreground">{e.description}</span></span> },
          { header: "Category", cell: (e) => e.category },
          { header: "Paid by", cell: (e) => PAY_LABELS[e.method] },
          { header: "Amount", right: true, sort: (e) => e.amount, cell: (e) => money(e.amount, currency) },
          { header: "Actions", right: true, cell: (e) => (
            <span className="flex justify-end gap-1">
              {e.attachment && <Button size="icon" variant="ghost" aria-label="View attachment" onClick={() => setAttachment(e.attachment!)}><Paperclip /></Button>}
              <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEdit(e)}><Pencil /></Button>
              <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => setRemove(e)}><Trash2 className="text-red-600" /></Button>
            </span>
          ) },
        ]}
      />
      <FormDialog open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Add expense" : "Edit expense"}
        initial={edit === "new" ? { date: today, method: "cash" } : (edit ?? undefined)}
        fields={[
          { name: "title", label: "Title", required: true, full: true }, { name: "category", label: "Category", required: true, suggestions: CATEGORIES },
          { name: "amount", label: "Amount", type: "number", required: true }, { name: "date", label: "Date", type: "date", required: true },
          { name: "method", label: "Payment method", type: "select", required: true, options: (["cash", "card", "bank", "upi"] as const).map((m) => ({ value: m, label: PAY_LABELS[m] })) },
          { name: "description", label: "Description", type: "textarea" }, { name: "attachment", label: "Bill photo (optional)", type: "image" },
        ]}
        onSubmit={async (v) => (await act(() => saveExpense({ ...v, id: edit !== "new" ? edit!.id : undefined }, edit !== "new" ? edit!.attachment : undefined), "Expense saved")).ok} />
      <Confirm open={!!remove} onClose={() => setRemove(null)} title={`Delete "${remove?.title}"?`} message="The deletion is recorded in the audit log."
        onConfirm={() => act(() => deleteExpense(remove!), "Expense deleted")} />
      <Modal open={!!attachment} onClose={() => setAttachment(null)} title="Attachment">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {attachment && <img src={attachment} alt="Expense bill" className="w-full rounded" />}
      </Modal>
    </>
  );
}
