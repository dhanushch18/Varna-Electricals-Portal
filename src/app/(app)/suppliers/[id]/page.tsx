"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useApp } from "@/lib/store";
import { supplierBalance } from "@/lib/domain/parties";
import { purchaseDue, purchasePayStatus } from "@/lib/domain/purchases";
import { fmtDate, money } from "@/lib/utils";
import { Badge, DataTable, Empty, PageHeader, Stat, Thumb } from "@/components/common";
import { Button } from "@/components/ui/button";

export default function SupplierPage() {
  const { id } = useParams<{ id: string }>();
  const { db, currency } = useApp();
  const s = db.suppliers.find((x) => x.id === id);
  if (!s) return <Empty message="Supplier not found." />;
  const purchases = db.purchases.filter((p) => p.supplierId === s.id);
  const products = db.products.filter((p) => p.supplierId === s.id || purchases.some((po) => po.lines.some((l) => l.productId === p.id)));
  return (
    <>
      <PageHeader title={s.name} description={[s.contactPerson, s.mobile, s.email, s.address, s.taxNumber].filter(Boolean).join(" · ")}>
        <Button asChild variant="ghost"><Link href="/suppliers"><ArrowLeft /> Back</Link></Button>
      </PageHeader>
      {s.notes && <p className="mb-3 text-sm">{s.notes}</p>}
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Outstanding payable" value={money(supplierBalance(db, s.id), currency)} tone="amber" />
        <Stat label="Purchases" value={purchases.length} />
        <Stat label="Products supplied" value={products.length} />
      </div>
      <h2 className="mb-2 font-semibold">Purchase history</h2>
      <DataTable rows={purchases} empty="No purchases yet." columns={[
        { header: "Number", cell: (p) => p.number },
        { header: "Date", cell: (p) => fmtDate(p.date) },
        { header: "Status", cell: (p) => <Badge value={p.status} /> },
        { header: "Payment", cell: (p) => (p.status === "received" ? <Badge value={purchasePayStatus(db, p)} /> : "—") },
        { header: "Total", right: true, cell: (p) => money(p.total, currency) },
        { header: "Due", right: true, cell: (p) => money(purchaseDue(db, p), currency) },
      ]} />
      <h2 className="mb-2 mt-4 font-semibold">Products supplied</h2>
      <DataTable rows={products} columns={[
        { header: "Product", cell: (p) => <span className="flex items-center gap-3"><Thumb src={p.image} alt={p.name} />{p.name}</span> },
        { header: "SKU", cell: (p) => p.sku },
        { header: "Stock", right: true, cell: (p) => `${p.stock} ${p.unit}` },
      ]} />
    </>
  );
}
