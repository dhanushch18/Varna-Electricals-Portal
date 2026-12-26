"use client";
import { useState } from "react";
import { toast } from "sonner";
import { act, getDb, useApp } from "@/lib/store";
import { saveSettings } from "@/lib/api";
import { downloadText } from "@/lib/export";
import { PAY_LABELS, type Settings } from "@/lib/types";
import { dayKey } from "@/lib/utils";
import { Card, ImageUpload, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";

export default function SettingsPage() {
  const { db } = useApp();
  const [s, setS] = useState<Settings>(db.settings);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setS((prev) => ({ ...prev, [key]: value }));
  const text = (key: "shopName" | "address" | "phone" | "email" | "taxNumber" | "invoicePrefix" | "taxName", label: string) => (
    <Field label={label}><Input value={s[key] ?? ""} onChange={(e) => set(key, e.target.value)} /></Field>
  );

  return (
    <>
      <PageHeader title="Settings" />
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!s.shopName.trim()) return void toast.error("Shop name is required.");
          setSaving(true);
          const r = await act(() => saveSettings({ ...s, staff: db.settings.staff }, db.settings.logo), "Settings saved");
          if (r.ok) setS(getDb().settings);
          setSaving(false);
        }}
      >
        <Card className="grid gap-3 md:grid-cols-2">
          <h2 className="font-semibold md:col-span-2">Shop details</h2>
          <div className="md:col-span-2"><ImageUpload label="Upload logo" value={s.logo} onChange={(v) => set("logo", v)} /></div>
          {text("shopName", "Shop name")}{text("phone", "Contact number")}{text("email", "Email")}{text("taxNumber", "Tax registration number")}
          <Field label="Address" className="md:col-span-2"><Textarea value={s.address} onChange={(e) => set("address", e.target.value)} /></Field>
        </Card>
        <Card className="grid gap-3 md:grid-cols-3">
          <h2 className="font-semibold md:col-span-3">Billing</h2>
          {text("invoicePrefix", "Invoice prefix")}
          <Field label="Currency">
            <Select value={s.currency} onChange={(e) => set("currency", e.target.value)}>
              {["INR", "SAR", "AED", "USD", "EUR", "GBP", "QAR", "OMR", "KWD", "BHD"].map((c) => <option key={c}>{c}</option>)}
            </Select>
          </Field>
          {text("taxName", "Tax name (GST / VAT)")}
          <Field label="Tax percentage"><Input type="number" min={0} max={100} step="any" value={s.taxRate} onChange={(e) => set("taxRate", Number(e.target.value))} /></Field>
          <Field label="Default payment">
            <Select value={s.defaultPayment} onChange={(e) => set("defaultPayment", e.target.value as Settings["defaultPayment"])}>
              {Object.entries(PAY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Receipt paper">
            <Select value={s.receiptSize} onChange={(e) => set("receiptSize", e.target.value as Settings["receiptSize"])}><option>80mm</option><option>A4</option></Select>
          </Field>
          <label className="flex items-center gap-2 text-sm md:col-span-3"><input type="checkbox" checked={s.pricesIncludeTax} onChange={(e) => set("pricesIncludeTax", e.target.checked)} /> Selling prices already include tax</label>
          <label className="flex items-center gap-2 text-sm md:col-span-3"><input type="checkbox" checked={s.allowNegativeStock} onChange={(e) => set("allowNegativeStock", e.target.checked)} /> Allow selling more than available stock</label>
          <Field label="Invoice footer text" className="md:col-span-3"><Textarea value={s.invoiceFooter} onChange={(e) => set("invoiceFooter", e.target.value)} /></Field>
        </Card>
        <Button type="submit" size="lg" disabled={saving}>{saving ? "Saving…" : "Save settings"}</Button>
      </form>
      <Card className="mt-6 space-y-2">
        <h2 className="font-semibold">Backup</h2>
        <p className="text-sm text-muted-foreground">Downloads a copy of the records loaded on this screen. For full database backups, use your Supabase plan&apos;s backups.</p>
        <Button variant="outline" onClick={() => downloadText(JSON.stringify(db), `varna-backup-${dayKey()}.json`)}>Download backup</Button>
      </Card>
    </>
  );
}
