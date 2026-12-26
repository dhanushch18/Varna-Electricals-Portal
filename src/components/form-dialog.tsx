"use client";
import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Modal } from "./ui/dialog";
import { Button } from "./ui/button";
import { Field, Input, Select, Textarea } from "./ui/input";
import { ImageUpload } from "./common";
import { cn } from "@/lib/utils";

export interface FieldDef {
  name: string;
  label: string;
  type?: "text" | "number" | "email" | "password" | "date" | "textarea" | "select" | "image" | "checkbox";
  options?: { value: string; label: string }[];
  suggestions?: string[];
  required?: boolean;
  full?: boolean;
  disabled?: boolean;
}

function schemaFor(f: FieldDef): z.ZodType {
  if (f.type === "checkbox") return z.boolean();
  if (f.type === "image") return z.string().optional();
  if (f.type === "number") {
    return z.string().trim().refine((v) => (v === "" ? !f.required : Number.isFinite(Number(v)) && Number(v) >= 0), f.required ? "Enter a number (0 or more)" : "Must be 0 or more");
  }
  let s: z.ZodType = z.string().trim();
  if (f.type === "email") s = z.string().trim().refine((v) => (!v && !f.required) || z.email().safeParse(v).success, "Enter a valid email");
  else if (f.required) s = z.string().trim().min(1, "Required");
  return s;
}

type Values = Record<string, unknown>;

export function FormDialog({ open, onClose, title, fields, initial, onSubmit, submitLabel = "Save", wide }: {
  open: boolean;
  onClose: () => void;
  title: string;
  fields: FieldDef[];
  initial?: object;
  /** Return true to close the dialog. */
  onSubmit: (values: any) => boolean | Promise<boolean>; // eslint-disable-line @typescript-eslint/no-explicit-any
  submitLabel?: string;
  wide?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} wide={wide}>
      {open && <Body fields={fields} initial={initial} onClose={onClose} onSubmit={onSubmit} submitLabel={submitLabel} />}
    </Modal>
  );
}

function Body({ fields, initial, onClose, onSubmit, submitLabel }: Pick<React.ComponentProps<typeof FormDialog>, "fields" | "initial" | "onClose" | "onSubmit" | "submitLabel">) {
  const source = (initial ?? {}) as Values;
  const defaults = Object.fromEntries(fields.map((f) => [f.name, f.type === "checkbox" ? Boolean(source[f.name]) : f.type === "image" ? (source[f.name] ?? "") : String(source[f.name] ?? "")]));
  const schema = z.object(Object.fromEntries(fields.map((f) => [f.name, schemaFor(f)])));
  const { register, handleSubmit, control, formState: { errors, isSubmitting } } = useForm<Values>({ defaultValues: defaults, resolver: zodResolver(schema) as never });
  const submit = handleSubmit(async (values) => {
    const out = { ...values };
    for (const f of fields) {
      if (f.type === "number") out[f.name] = Number(out[f.name] || 0);
      if (f.type === "image") out[f.name] = out[f.name] || undefined;
    }
    if (await onSubmit(out)) onClose();
  });
  return (
    <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-2">
      {fields.map((f) => {
        const error = errors[f.name]?.message as string | undefined;
        const common = { ...register(f.name), disabled: f.disabled, "aria-invalid": !!error };
        const full = cn((f.full || f.type === "textarea" || f.type === "image") && "sm:col-span-2");
        if (f.type === "image") {
          return (
            <div key={f.name} className={full}>
              <span className="mb-1 block text-xs font-medium text-slate-600">{f.label}</span>
              <Controller control={control} name={f.name} render={({ field }) => <ImageUpload value={(field.value as string) || undefined} onChange={(v) => field.onChange(v ?? "")} />} />
            </div>
          );
        }
        if (f.type === "checkbox") {
          return <label key={f.name} className={cn("flex items-center gap-2 text-sm", full)}><input type="checkbox" className="size-4" {...common} /> {f.label}</label>;
        }
        return (
          <Field key={f.name} label={`${f.label}${f.required ? " *" : ""}`} error={error} className={full}>
            {f.type === "textarea" ? <Textarea {...common} />
              : f.type === "select" ? (
                <Select {...common}>
                  <option value="">Select…</option>
                  {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              ) : (
                <>
                  <Input type={f.type === "number" ? "text" : (f.type ?? "text")} inputMode={f.type === "number" ? "decimal" : undefined} list={f.suggestions ? `list-${f.name}` : undefined} {...common} />
                  {f.suggestions && <datalist id={`list-${f.name}`}>{f.suggestions.map((s) => <option key={s} value={s} />)}</datalist>}
                </>
              )}
          </Field>
        );
      })}
      <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving…" : submitLabel}</Button>
      </div>
    </form>
  );
}
