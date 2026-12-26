"use client";
import { useRef, useState } from "react";
import { ArrowDownUp, Archive, ArchiveRestore, Download, Eye, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { act, useApp } from "@/lib/store";
import { adjustStock, importProducts, removeRecord, saveProduct, setArchived } from "@/lib/api";
import { exportCsv, exportExcel, readSheet } from "@/lib/export";
import { UNITS, type Product } from "@/lib/types";
import { fmtDateTime, money } from "@/lib/utils";
import { Badge, DataTable, Empty, PageHeader, Thumb, type Col } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Confirm, Modal } from "@/components/ui/dialog";
import { FormDialog, type FieldDef } from "@/components/form-dialog";

const status = (p: Product) => (p.archived ? "archived" : p.stock <= 0 ? "out of stock" : p.stock <= p.minStock ? "low stock" : "in stock");

export default function Products() {
  const { db, isAdmin, currency } = useApp();
  const [filter, setFilter] = useState({ category: "", brand: "", status: "" });
  const [edit, setEdit] = useState<Product | "new" | null>(null);
  const [view, setView] = useState<Product | null>(null);
  const [stock, setStock] = useState<Product | null>(null);
  const [remove, setRemove] = useState<Product | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const brands = [...new Set(db.products.map((p) => p.brand).filter(Boolean) as string[])].sort();
  const categoryName = (id: string) => db.categories.find((c) => c.id === id)?.name ?? "—";

  const rows = db.products.filter((p) =>
    (!filter.category || p.categoryId === filter.category) && (!filter.brand || p.brand === filter.brand) &&
    (filter.status ? status(p) === filter.status : !p.archived));

  const fields: FieldDef[] = [
    { name: "image", label: "Product photo", type: "image" },
    { name: "name", label: "Product name", required: true, full: true },
    { name: "sku", label: "SKU / code", required: true },
    { name: "barcode", label: "Barcode" },
    { name: "categoryId", label: "Category", type: "select", required: true, options: db.categories.map((c) => ({ value: c.id, label: c.name })) },
    { name: "brand", label: "Brand", suggestions: brands },
    { name: "purchasePrice", label: "Purchase price", type: "number", required: true },
    { name: "sellingPrice", label: "Selling price", type: "number", required: true },
    ...(edit === "new" ? [{ name: "stock", label: "Opening stock", type: "number" } as FieldDef] : []),
    { name: "minStock", label: "Minimum stock", type: "number" },
    { name: "unit", label: "Unit", type: "select", required: true, options: UNITS.map((u) => ({ value: u, label: u })) },
    { name: "supplierId", label: "Supplier", type: "select", options: db.suppliers.filter((s) => !s.archived).map((s) => ({ value: s.id, label: s.name })) },
    { name: "description", label: "Description", type: "textarea" },
  ];

  const exportColumns = ["name", "sku", "barcode", "category", "brand", "unit", "purchasePrice", "sellingPrice", "stock", "minStock", "description"]
    .filter((k) => isAdmin || k !== "purchasePrice").map((key) => ({ key, label: key }));
  const exportRows = () => rows.map((p) => ({ ...p, category: categoryName(p.categoryId) }) as unknown as Record<string, string | number>);

  async function importFile(f?: File) {
    if (!f) return;
    try {
      const data = await readSheet(f);
      if (!data.length) return void toast.error("The file has no data rows.");
      const r = await act(() => importProducts(data));
      if (r.ok) toast.success(`Imported: ${r.value.added} added, ${r.value.updated} updated.`);
    } catch {
      toast.error("Could not read that file. Use .csv or .xlsx.");
    } finally {
      if (file.current) file.current.value = "";
    }
  }

  const columns: Col<Product>[] = [
    { header: "Product", sort: (p) => p.name, cell: (p) => <span className="flex items-center gap-3"><Thumb src={p.image} alt={p.name} /><span><span className="font-medium">{p.name}</span><span className="block text-xs text-muted-foreground">{p.sku}{p.brand ? ` · ${p.brand}` : ""}</span></span></span> },
    { header: "Category", sort: (p) => categoryName(p.categoryId), cell: (p) => categoryName(p.categoryId) },
    ...(isAdmin ? [{ header: "Cost", right: true, sort: (p: Product) => p.purchasePrice, cell: (p: Product) => money(p.purchasePrice, currency) }] : []),
    { header: "Price", right: true, sort: (p) => p.sellingPrice, cell: (p) => money(p.sellingPrice, currency) },
    { header: "Stock", right: true, sort: (p) => p.stock, cell: (p) => `${p.stock} ${p.unit}` },
    { header: "Status", cell: (p) => <Badge value={status(p)} /> },
    {
      header: "Actions", right: true, cell: (p) => (
        <span className="flex justify-end gap-1">
          <Button size="icon" variant="ghost" aria-label="View" title="Details and history" onClick={() => setView(p)}><Eye /></Button>
          {isAdmin && (
            <>
              <Button size="icon" variant="ghost" aria-label="Stock in or out" title="Stock in / out" onClick={() => setStock(p)}><ArrowDownUp /></Button>
              <Button size="icon" variant="ghost" aria-label="Edit" title="Edit" onClick={() => setEdit(p)}><Pencil /></Button>
              {p.archived
                ? <Button size="icon" variant="ghost" aria-label="Restore" title="Restore" onClick={() => act(() => setArchived("products", p.id, false), "Product restored")}><ArchiveRestore /></Button>
                : <Button size="icon" variant="ghost" aria-label="Archive" title="Archive" onClick={() => act(() => setArchived("products", p.id, true), "Product archived")}><Archive /></Button>}
              <Button size="icon" variant="ghost" aria-label="Delete" title="Delete" onClick={() => setRemove(p)}><Trash2 className="text-red-600" /></Button>
            </>
          )}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Products / Inventory" description={`${rows.length} products shown`}>
        <Button variant="outline" onClick={() => exportCsv("inventory", exportColumns, exportRows())}><Download /> CSV</Button>
        <Button variant="outline" onClick={() => exportExcel("inventory", exportColumns, exportRows())}><Download /> Excel</Button>
        {isAdmin && (
          <>
            <Button variant="outline" onClick={() => file.current?.click()} title="Columns: name, sku, barcode, category, brand, unit, purchasePrice, sellingPrice, stock, minStock, description"><Upload /> Import</Button>
            <input ref={file} type="file" accept=".csv,.xlsx" className="hidden" onChange={(e) => importFile(e.target.files?.[0])} />
            <Button onClick={() => setEdit("new")}><Plus /> Add product</Button>
          </>
        )}
      </PageHeader>
      <DataTable
        rows={rows}
        columns={columns}
        search={(p) => `${p.name} ${p.sku} ${p.barcode ?? ""} ${p.brand ?? ""}`}
        placeholder="Name, SKU, barcode, brand"
        empty="No products yet."
        filters={
          <>
            <Select aria-label="Category" className="w-52" value={filter.category} onChange={(e) => setFilter({ ...filter, category: e.target.value })}>
              <option value="">All categories</option>
              {db.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Select aria-label="Brand" className="w-40" value={filter.brand} onChange={(e) => setFilter({ ...filter, brand: e.target.value })}>
              <option value="">All brands</option>
              {brands.map((b) => <option key={b}>{b}</option>)}
            </Select>
            <Select aria-label="Stock status" className="w-40" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
              <option value="">Active products</option>
              {["in stock", "low stock", "out of stock", "archived"].map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </>
        }
      />

      <FormDialog
        open={!!edit} onClose={() => setEdit(null)} wide title={edit === "new" ? "Add product" : "Edit product"} fields={fields}
        initial={edit === "new" ? { unit: "piece" } : (edit ?? undefined)}
        onSubmit={async (v) => (await act(() => saveProduct({ ...(edit !== "new" ? edit! : { stock: 0 }), ...v, supplierId: v.supplierId || undefined }, edit !== "new" ? edit!.image : undefined), "Product saved")).ok}
      />
      <FormDialog
        open={!!stock} onClose={() => setStock(null)} title={`Stock: ${stock?.name} (now ${stock?.stock} ${stock?.unit})`} initial={{ mode: "stock-in" }}
        fields={[
          { name: "mode", label: "Type", type: "select", required: true, options: [{ value: "stock-in", label: "Stock in (add)" }, { value: "stock-out", label: "Stock out (remove)" }, { value: "adjustment", label: "Set counted quantity" }] },
          { name: "qty", label: "Quantity", type: "number", required: true },
          { name: "note", label: "Reason", required: true, full: true },
        ]}
        onSubmit={async (v) => (await act(() => adjustStock(stock!.id, v.mode, v.qty, v.note), "Stock updated")).ok}
      />
      <Confirm open={!!remove} onClose={() => setRemove(null)} title={`Delete ${remove?.name}?`}
        message="If this product appears on any invoice or purchase it is archived instead, so history stays intact."
        onConfirm={async () => { const r = await act(() => removeRecord("products", remove!)); if (r.ok) toast.success(r.value === "archived" ? "Product has history, so it was archived." : "Product deleted."); }} />
      <Modal open={!!view} onClose={() => setView(null)} title={view?.name ?? ""} wide>
        {view && (
          <div className="space-y-4 text-sm">
            <div className="flex gap-4">
              <Thumb src={view.image} alt={view.name} className="size-32" />
              <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-1">
                {[["SKU", view.sku], ["Barcode", view.barcode], ["Category", categoryName(view.categoryId)], ["Brand", view.brand], ["Price", money(view.sellingPrice, currency)], ["Stock", `${view.stock} ${view.unit} (min ${view.minStock})`], ["Supplier", db.suppliers.find((s) => s.id === view.supplierId)?.name], ["Added", fmtDateTime(view.createdAt)], ["Updated", fmtDateTime(view.updatedAt)]].map(([k, v]) => (
                  <div key={k as string}><dt className="text-xs text-muted-foreground">{k}</dt><dd>{v || "—"}</dd></div>
                ))}
              </dl>
            </div>
            {view.description && <p>{view.description}</p>}
            <h3 className="font-semibold">Stock movement history</h3>
            <div className="max-h-64 overflow-y-auto">
              <table className="w-full">
                <tbody>
                  {db.movements.filter((m) => m.productId === view.id).slice(0, 100).map((m) => (
                    <tr key={m.id} className="border-b border-border">
                      <td className="py-1">{fmtDateTime(m.date)}</td>
                      <td className="capitalize">{m.type.replace("-", " ")}</td>
                      <td>{m.ref ?? m.note}</td>
                      <td className={m.qty < 0 ? "text-right text-red-600" : "text-right text-emerald-700"}>{m.qty > 0 ? "+" : ""}{m.qty}</td>
                      <td className="text-right">{m.balance}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!db.movements.some((m) => m.productId === view.id) && <Empty message="No movements yet." />}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
