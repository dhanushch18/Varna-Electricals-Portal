"use client";
import { useState } from "react";
import { Download } from "lucide-react";
import { useApp } from "@/lib/store";
import { buildReport, REPORTS, UNDATED, type ReportId } from "@/lib/domain/reports";
import { exportCsv, exportExcel, exportPdf } from "@/lib/export";
import { cn, dayKey, money } from "@/lib/utils";
import { DataTable, PageHeader, Stat } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function Reports() {
  const { db, currency } = useApp();
  const [id, setId] = useState<ReportId>("daily");
  const [from, setFrom] = useState(() => `${dayKey().slice(0, 4)}-01-01`);
  const [to, setTo] = useState(() => dayKey());
  const dated = !UNDATED.includes(id);
  const report = buildReport(db, id, dated ? from : undefined, dated ? to : undefined);
  const name = `${id}-report-${dayKey()}`;
  const title = `${db.settings.shopName} - ${REPORTS[id]}${dated ? ` (${from || "start"} to ${to || "today"})` : ""}`;
  return (
    <>
      <PageHeader title="Reports" description={REPORTS[id]}>
        <Button variant="outline" onClick={() => exportCsv(name, report.columns, report.rows)}><Download /> CSV</Button>
        <Button variant="outline" onClick={() => exportExcel(name, report.columns, report.rows)}><Download /> Excel</Button>
        <Button variant="outline" onClick={() => exportPdf(name, title, report.columns, report.rows, report.summary.map((s) => `${s.label}: ${s.value.toFixed(s.type === "money" ? 2 : 0)}`))}><Download /> PDF</Button>
      </PageHeader>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {(Object.entries(REPORTS) as [ReportId, string][]).map(([key, label]) => (
          <button key={key} onClick={() => setId(key)} className={cn("cursor-pointer rounded-full border border-border bg-white px-3 py-1 text-sm", key === id && "border-primary bg-primary text-white")}>{label}</button>
        ))}
      </div>
      {dated && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          From <Input type="date" aria-label="From date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} />
          to <Input type="date" aria-label="To date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      )}
      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {report.summary.map((s) => <Stat key={s.label} label={s.label} value={s.type === "money" ? money(s.value, currency) : s.value} />)}
      </div>
      <DataTable
        key={id}
        rows={report.rows}
        pageSize={20}
        rowKey={(_, i) => String(i)}
        search={(r) => Object.values(r).join(" ")}
        empty="No data for this period."
        columns={report.columns.map((c) => ({
          header: c.label,
          right: c.type === "money" || c.type === "number",
          sort: c.type ? (r: Record<string, string | number>) => r[c.key] : undefined,
          cell: (r: Record<string, string | number>) => (c.type === "money" ? money(Number(r[c.key]), currency) : r[c.key]),
        }))}
      />
      {id === "profit" && <p className="mt-2 text-xs text-muted-foreground">Cost of goods uses the average purchase cost recorded on each bill at the time of sale. Damaged returns still count as cost.</p>}
    </>
  );
}
