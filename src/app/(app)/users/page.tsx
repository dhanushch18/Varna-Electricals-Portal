"use client";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { act, useApp } from "@/lib/store";
import { saveSettings, saveUser } from "@/lib/api";
import type { StaffPermissions, User } from "@/lib/types";
import { fmtDateTime } from "@/lib/utils";
import { Badge, Card, DataTable, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog";

const PERMISSIONS: [keyof StaffPermissions, string][] = [
  ["viewAllSales", "See all sales and customer ledgers (otherwise only their own bills)"],
  ["giveDiscount", "Give discounts on bills"],
  ["addCustomers", "Add new customers"],
];

export default function Users() {
  const { db } = useApp();
  const [edit, setEdit] = useState<User | "new" | null>(null);
  return (
    <>
      <PageHeader title="User Management"><Button onClick={() => setEdit("new")}><Plus /> Add user</Button></PageHeader>
      <DataTable rows={db.users} columns={[
        { header: "Name", cell: (u) => <span className="font-medium">{u.name}</span> },
        { header: "Email", cell: (u) => u.email },
        { header: "Role", cell: (u) => <Badge value={u.role} /> },
        { header: "Status", cell: (u) => <Badge value={u.active ? "active" : "disabled"} /> },
        { header: "Actions", right: true, cell: (u) => <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEdit(u)}><Pencil /></Button> },
      ]} />
      <Card className="mt-4">
        <h2 className="mb-2 font-semibold">Cashier permissions</h2>
        {PERMISSIONS.map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 py-1 text-sm">
            <input type="checkbox" className="size-4" checked={db.settings.staff[key]} onChange={(e) => act(() => saveSettings({ ...db.settings, staff: { ...db.settings.staff, [key]: e.target.checked } }, db.settings.logo), "Permissions updated")} />
            {label}
          </label>
        ))}
        <p className="mt-2 text-xs text-muted-foreground">Cashiers can never delete records, edit or cancel bills, see costs and profit, or change settings.</p>
      </Card>
      <Card className="mt-4">
        <h2 className="mb-2 font-semibold">Audit log</h2>
        <div className="max-h-80 overflow-y-auto text-sm">
          {db.audit.slice(0, 200).map((a) => <p key={a.id} className="border-b border-border py-1"><span className="text-muted-foreground">{fmtDateTime(a.date)} · {a.by}</span> — <b>{a.action}</b>: {a.detail}</p>)}
          {!db.audit.length && <p className="text-muted-foreground">No actions recorded yet.</p>}
        </div>
      </Card>
      <FormDialog open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Add user" : "Edit user"}
        initial={edit === "new" ? { role: "staff", active: true } : edit ? { ...edit, password: "" } : undefined}
        fields={[
          { name: "name", label: "Name", required: true }, { name: "email", label: "Email", type: "email", required: true }, { name: "phone", label: "Phone" },
          { name: "password", label: edit === "new" ? "Password (8+ characters)" : "New password (leave empty to keep)", type: "password", required: edit === "new" },
          { name: "role", label: "Role", type: "select", required: true, options: [{ value: "admin", label: "Admin" }, { value: "staff", label: "Staff / Cashier" }] },
          { name: "active", label: "Account is active", type: "checkbox" },
        ]}
        onSubmit={async (v) => (await act(() => saveUser({ ...v, id: edit !== "new" ? edit!.id : undefined }), "User saved")).ok} />
    </>
  );
}
