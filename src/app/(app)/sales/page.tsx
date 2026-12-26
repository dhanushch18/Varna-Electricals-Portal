"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/lib/store";
import { can } from "@/lib/domain/core";
import { dueAmount, paymentStatus } from "@/lib/domain/sales";
import { PAY_LABELS } from "@/lib/types";
import { fmtDateTime, inRange, money, sum } from "@/lib/utils";
import { Badge, DataTable, PageHeader } from "@/components/common";
import { Input, Select } from "@/components/ui/input";

export default function Sales() {
  const { db, user, currency } = useApp();
  const router = useRouter();
  const [f, setF] = useState({ from: "", to: "", customer: "", method: "", status: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const seeAll = can(db, user, "viewAllSales");
  const rows = db.invoices.filter((i) =>
    (seeAll || i.createdBy === user.id) && inRange(i.date, f.from, f.to) && (!f.customer || (f.customer === "walk-in" ? !i.customerId : i.customerId === f.customer)) &&
    (!f.method || i.method === f.method) && (!f.status || paymentStatus(db, i) === f.status));
  return (
    <>
      <PageHeader title="Sales History" description={`${rows.length} invoices · total ${money(sum(rows.filter((r) => r.status !== "cancelled"), (r) => r.total), currency)}${seeAll ? "" : " · your bills only"}`} />
      <DataTable
        rows={rows}
        pageSize={15}
        search={(i) => `${i.number} ${i.customerName} ${i.customerMobile ?? ""}`}
        placeholder="Invoice no. or customer"
        onRow={(i) => router.push(`/sales/${i.id}`)}
        empty="No invoices match these filters."
        filters={
          <>
            <Input type="date" aria-label="From date" className="w-40" value={f.from} onChange={set("from")} />
            <Input type="date" aria-label="To date" className="w-40" value={f.to} onChange={set("to")} />
            <Select aria-label="Customer" className="w-44" value={f.customer} onChange={set("customer")}>
              <option value="">All customers</option>
              <option value="walk-in">Walk-in</option>
              {db.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Select aria-label="Payment method" className="w-40" value={f.method} onChange={set("method")}>
              <option value="">All methods</option>
              {Object.entries(PAY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
            <Select aria-label="Status" className="w-36" value={f.status} onChange={set("status")}>
              <option value="">All status</option>
              {["paid", "partial", "unpaid", "refunded", "cancelled"].map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </>
        }
        columns={[
          { header: "Invoice", cell: (i) => <span className="font-medium text-primary">{i.number}</span>, sort: (i) => i.number },
          { header: "Date", cell: (i) => <span className="whitespace-nowrap">{fmtDateTime(i.date)}</span>, sort: (i) => i.date },
          { header: "Customer", cell: (i) => i.customerName, sort: (i) => i.customerName },
          { header: "Method", cell: (i) => PAY_LABELS[i.method] },
          { header: "Status", cell: (i) => <Badge value={paymentStatus(db, i)} /> },
          { header: "Total", right: true, cell: (i) => money(i.total, currency), sort: (i) => i.total },
          { header: "Due", right: true, cell: (i) => (dueAmount(db, i) ? money(dueAmount(db, i), currency) : "–"), sort: (i) => dueAmount(db, i) },
        ]}
      />
    </>
  );
}
