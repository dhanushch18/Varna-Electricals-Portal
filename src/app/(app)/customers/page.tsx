"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArchiveRestore, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { act, useApp } from "@/lib/store";
import { can } from "@/lib/domain/core";
import { removeRecord, saveCustomer, setArchived } from "@/lib/api";
import { customerBalance, customerPurchases } from "@/lib/domain/parties";
import type { Customer } from "@/lib/types";
import { money } from "@/lib/utils";
import { Badge, DataTable, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/dialog";
import { FormDialog } from "@/components/form-dialog";

export default function Customers() {
  const { db, user, isAdmin, currency } = useApp();
  const router = useRouter();
  const [edit, setEdit] = useState<Customer | "new" | null>(null);
  const [remove, setRemove] = useState<Customer | null>(null);
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <>
      <PageHeader title="Customers">{can(db, user, "addCustomers") && <Button onClick={() => setEdit("new")}><Plus /> Add customer</Button>}</PageHeader>
      <DataTable
        rows={db.customers}
        search={(c) => `${c.name} ${c.mobile} ${c.email ?? ""}`}
        placeholder="Name, mobile or email"
        onRow={(c) => router.push(`/customers/${c.id}`)}
        empty="No customers yet."
        columns={[
          { header: "Name", sort: (c) => c.name, cell: (c) => <span className="font-medium">{c.name} {c.archived && <Badge value="archived" />}</span> },
          { header: "Mobile", cell: (c) => c.mobile },
          { header: "Total purchases", right: true, sort: (c) => customerPurchases(db, c.id), cell: (c) => money(customerPurchases(db, c.id), currency) },
          { header: "Outstanding", right: true, sort: (c) => customerBalance(db, c), cell: (c) => { const b = customerBalance(db, c); return <span className={b > 0 ? "font-semibold text-red-600" : ""}>{money(b, currency)}</span>; } },
          ...(isAdmin ? [{ header: "Actions", right: true, cell: (c: Customer) => (
            <span className="flex justify-end gap-1" onClick={stop}>
              <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEdit(c)}><Pencil /></Button>
              {c.archived
                ? <Button size="icon" variant="ghost" aria-label="Restore" onClick={() => act(() => setArchived("customers", c.id, false), "Customer restored")}><ArchiveRestore /></Button>
                : <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => setRemove(c)}><Trash2 className="text-red-600" /></Button>}
            </span>
          ) }] : []),
        ]}
      />
      <FormDialog open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Add customer" : "Edit customer"} initial={edit === "new" ? undefined : (edit ?? undefined)}
        fields={[
          { name: "name", label: "Customer name", required: true }, { name: "mobile", label: "Mobile number", required: true },
          { name: "email", label: "Email", type: "email" }, { name: "taxNumber", label: `${db.settings.taxName} number` },
          ...(isAdmin ? [{ name: "openingBalance", label: "Opening balance (they owe)", type: "number" as const }] : []),
          { name: "address", label: "Address", type: "textarea" },
        ]}
        onSubmit={async (v) => (await act(() => saveCustomer({ openingBalance: 0, ...v, id: edit !== "new" ? edit!.id : undefined }), "Customer saved")).ok} />
      <Confirm open={!!remove} onClose={() => setRemove(null)} title={`Delete ${remove?.name}?`} message="Customers with bills or balances are archived instead of deleted."
        onConfirm={async () => { const r = await act(() => removeRecord("customers", remove!)); if (r.ok) toast.success(`Customer ${r.value}.`); }} />
    </>
  );
}
