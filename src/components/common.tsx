"use client";
import * as React from "react";
import { ChevronDown, ChevronUp, ImagePlus, Inbox, Package, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { compressImage, formatBytes } from "@/lib/image";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export function PageHeader({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export const Card = ({ className, ...p }: React.ComponentProps<"div">) => <div className={cn("rounded-xl border border-border bg-white p-4 shadow-xs", className)} {...p} />;

export function Stat({ label, value, icon: Icon, tone = "blue" }: { label: string; value: string | number; icon?: React.ElementType; tone?: "blue" | "green" | "amber" | "red" }) {
  const tones = { blue: "bg-blue-50 text-blue-700", green: "bg-emerald-50 text-emerald-700", amber: "bg-amber-50 text-amber-700", red: "bg-red-50 text-red-700" };
  return (
    <Card className="flex items-center gap-3">
      {Icon && <span className={cn("rounded-lg p-2.5", tones[tone])}><Icon className="size-5" /></span>}
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="truncate text-xl font-semibold tabular-nums">{value}</p>
      </div>
    </Card>
  );
}

const BADGES: Record<string, string> = {
  paid: "bg-emerald-100 text-emerald-800", received: "bg-emerald-100 text-emerald-800", active: "bg-emerald-100 text-emerald-800", "in stock": "bg-emerald-100 text-emerald-800",
  partial: "bg-amber-100 text-amber-800", "low stock": "bg-amber-100 text-amber-800", draft: "bg-amber-100 text-amber-800",
  unpaid: "bg-red-100 text-red-800", "out of stock": "bg-red-100 text-red-800", cancelled: "bg-slate-200 text-slate-700", refunded: "bg-violet-100 text-violet-800",
  archived: "bg-slate-200 text-slate-700", disabled: "bg-slate-200 text-slate-700", admin: "bg-blue-100 text-blue-800", staff: "bg-slate-100 text-slate-700",
};
export const Badge = ({ value }: { value: string }) => (
  <span className={cn("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium capitalize", BADGES[value] ?? "bg-slate-100 text-slate-700")}>{value}</span>
);

export function Empty({ message = "Nothing here yet.", children }: { message?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
      <Inbox className="size-8 opacity-40" />
      {message}
      {children}
    </div>
  );
}

export function Thumb({ src, alt, className }: { src?: string; alt: string; className?: string }) {
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt={alt} className="size-full object-cover" loading="lazy" /> : <Package className="size-4 text-slate-400" aria-hidden />}
    </span>
  );
}

export function ImageUpload({ value, onChange, label = "Upload photo" }: { value?: string; onChange: (v: string | undefined) => void; label?: string }) {
  const [info, setInfo] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  async function pick(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      const r = await compressImage(file);
      onChange(r.dataUrl);
      setInfo(`Reduced from ${formatBytes(r.before)} to ${formatBytes(r.after)}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div className="flex items-center gap-3">
      <Thumb src={value} alt="Selected image" className="size-20" />
      <div className="space-y-1">
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}><ImagePlus /> {busy ? "Compressing…" : label}</Button>
          {value && <Button variant="ghost" size="icon" aria-label="Remove image" onClick={() => { onChange(undefined); setInfo(""); }}><Trash2 /></Button>}
        </div>
        <p className="text-xs text-muted-foreground">{info || "Large photos are compressed automatically."}</p>
      </div>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}

export interface Col<T> {
  header: string;
  cell: (row: T) => React.ReactNode;
  sort?: (row: T) => string | number;
  right?: boolean;
  className?: string;
}

export function DataTable<T>({ rows, columns, search, placeholder = "Search…", filters, onRow, empty, pageSize = 10, rowKey }: {
  rows: T[];
  columns: Col<T>[];
  search?: (row: T) => string;
  placeholder?: string;
  filters?: React.ReactNode;
  onRow?: (row: T) => void;
  empty?: string;
  pageSize?: number;
  rowKey?: (row: T, index: number) => string;
}) {
  const [q, setQ] = React.useState("");
  const [sort, setSort] = React.useState<{ i: number; dir: 1 | -1 } | null>(null);
  const [page, setPage] = React.useState(0);
  let list = search && q ? rows.filter((r) => search(r).toLowerCase().includes(q.toLowerCase().trim())) : rows;
  const by = sort && columns[sort.i]?.sort;
  if (by) {
    list = [...list].sort((a, b) => {
      const x = by(a);
      const y = by(b);
      return sort!.dir * (typeof x === "number" ? x - (y as number) : String(x).localeCompare(String(y)));
    });
  }
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  const current = Math.min(page, pages - 1);
  return (
    <Card className="p-0">
      {(search || filters) && (
        <div className="flex flex-wrap gap-2 border-b border-border p-3">
          {search && <Input aria-label="Search" className="max-w-xs" placeholder={placeholder} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />}
          {filters}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              {columns.map((c, i) => (
                <th key={i} className={cn("whitespace-nowrap px-3 py-2.5 font-medium", c.right && "text-right", c.className)}>
                  {c.sort ? (
                    <button className="inline-flex cursor-pointer items-center gap-1 uppercase" onClick={() => setSort(sort?.i === i ? { i, dir: sort.dir === 1 ? -1 : 1 } : { i, dir: 1 })}>
                      {c.header}
                      {sort?.i === i && (sort.dir === 1 ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />)}
                    </button>
                  ) : c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.slice(current * pageSize, (current + 1) * pageSize).map((row, i) => (
              <tr key={rowKey?.(row, i) ?? (row as { id?: string }).id ?? i} onClick={onRow ? () => onRow(row) : undefined} className={cn("border-b border-border last:border-0 hover:bg-muted/40", onRow && "cursor-pointer")}>
                {columns.map((c, j) => <td key={j} className={cn("px-3 py-2", c.right && "text-right tabular-nums", c.className)}>{c.cell(row)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && <Empty message={q ? "No matches for your search." : empty} />}
      {pages > 1 && (
        <div className="flex items-center justify-between border-t border-border px-3 py-2 text-sm text-muted-foreground">
          <span>{list.length} records · page {current + 1} of {pages}</span>
          <span className="flex gap-2">
            <Button size="sm" variant="outline" disabled={!current} onClick={() => setPage(current - 1)}>Previous</Button>
            <Button size="sm" variant="outline" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</Button>
          </span>
        </div>
      )}
    </Card>
  );
}
