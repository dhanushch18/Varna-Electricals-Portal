"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArchiveRestore, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { act, useApp } from "@/lib/store";
import { removeRecord, saveSupplier, setArchived } from "@/lib/api";
import { supplierBalance } from "@/lib/domain/parties";
import type { Supplier } from "@/lib/types";
import { money } from "@/lib/utils";
import { Badge, DataTable, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/dialog";
import { FormDialog } from "@/components/form-dialog";

export default function Suppliers() {
  const { db, currency } = useApp();
  const router = useRouter();
  const [edit, setEdit] = useState<Supplier | "new" | null>(null);
  const [remove, setRemove] = useState<Supplier | null>(null);
  return (
    <>
      <PageHeader title="Suppliers"><Button onClick={() => setEdit("new")}><Plus /> Add supplier</Button></PageHeader>
      <DataTable
        rows={db.suppliers}
        search={(s) => `${s.name} ${s.contactPerson ?? ""} ${s.mobile}`}
        onRow={(s) => router.push(`/suppliers/${s.id}`)}
        empty="No suppliers yet."
        columns={[
          { header: "Supplier", sort: (s) => s.name, cell: (s) => <span className="font-medium">{s.name} {s.archived && <Badge value="archived" />}</span> },
          { header: "Contact", cell: (s) => s.contactPerson || "—" },
          { header: "Mobile", cell: (s) => s.mobile },
          { header: "Payable", right: true, sort: (s) => supplierBalance(db, s.id), cell: (s) => money(supplierBalance(db, s.id), currency) },
          { header: "Actions", right: true, cell: (s) => (
            <span className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEdit(s)}><Pencil /></Button>
              {s.archived
                ? <Button size="icon" variant="ghost" aria-label="Restore" onClick={() => act(() => setArchived("suppliers", s.id, false), "Supplier restored")}><ArchiveRestore /></Button>
                : <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => setRemove(s)}><Trash2 className="text-red-600" /></Button>}
            </span>
          ) },
        ]}
      />
      <FormDialog open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Add supplier" : "Edit supplier"} initial={edit === "new" ? undefined : (edit ?? undefined)}
        fields={[
          { name: "name", label: "Supplier name", required: true }, { name: "contactPerson", label: "Contact person" },
          { name: "mobile", label: "Mobile number", required: true }, { name: "email", label: "Email", type: "email" },
          { name: "taxNumber", label: "Tax registration no.", full: true }, { name: "address", label: "Address", type: "textarea" }, { name: "notes", label: "Notes", type: "textarea" },
        ]}
        onSubmit={async (v) => (await act(() => saveSupplier({ ...v, id: edit !== "new" ? edit!.id : undefined }), "Supplier saved")).ok} />
      <Confirm open={!!remove} onClose={() => setRemove(null)} title={`Delete ${remove?.name}?`} message="Suppliers with products or purchases are archived instead."
        onConfirm={async () => { const r = await act(() => removeRecord("suppliers", remove!)); if (r.ok) toast.success(`Supplier ${r.value}.`); }} />
    </>
  );
}
