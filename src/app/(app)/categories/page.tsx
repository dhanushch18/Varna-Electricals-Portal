"use client";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { act, useApp } from "@/lib/store";
import { deleteCategory, saveCategory } from "@/lib/api";
import type { Category } from "@/lib/types";
import { DataTable, PageHeader, Thumb } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/dialog";
import { FormDialog } from "@/components/form-dialog";

export default function Categories() {
  const { db } = useApp();
  const [edit, setEdit] = useState<Category | "new" | null>(null);
  const [remove, setRemove] = useState<Category | null>(null);
  const count = (id: string) => db.products.filter((p) => p.categoryId === id).length;
  return (
    <>
      <PageHeader title="Categories"><Button onClick={() => setEdit("new")}><Plus /> Add category</Button></PageHeader>
      <DataTable
        rows={db.categories}
        pageSize={20}
        search={(c) => c.name}
        columns={[
          { header: "Category", sort: (c) => c.name, cell: (c) => <span className="flex items-center gap-3"><Thumb src={c.image} alt={c.name} /><span className="font-medium">{c.name}</span></span> },
          { header: "Description", cell: (c) => c.description || "—" },
          { header: "Products", right: true, sort: (c) => count(c.id), cell: (c) => count(c.id) },
          { header: "Actions", right: true, cell: (c) => (
            <span className="flex justify-end gap-1">
              <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEdit(c)}><Pencil /></Button>
              <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => setRemove(c)}><Trash2 className="text-red-600" /></Button>
            </span>
          ) },
        ]}
      />
      <FormDialog open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Add category" : "Edit category"} initial={edit === "new" ? undefined : (edit ?? undefined)}
        fields={[{ name: "image", label: "Picture", type: "image" }, { name: "name", label: "Name", required: true, full: true }, { name: "description", label: "Description", type: "textarea" }]}
        onSubmit={async (v) => (await act(() => saveCategory({ ...v, id: edit !== "new" ? edit!.id : undefined }, edit !== "new" ? edit!.image : undefined), "Category saved")).ok} />
      <Confirm open={!!remove} onClose={() => setRemove(null)} title={`Delete ${remove?.name}?`} message="Only categories without products can be deleted."
        onConfirm={() => act(() => deleteCategory(remove!), "Category deleted")} />
    </>
  );
}
