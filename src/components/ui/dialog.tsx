"use client";
import * as React from "react";
import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export function Modal({ open, onClose, title, description, wide, children }: { open: boolean; onClose: () => void; title: string; description?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <D.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-slate-900/50" />
        <D.Content
          aria-describedby={undefined}
          className={cn("fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100vw-1.5rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl bg-white p-5 shadow-xl", wide ? "max-w-3xl" : "max-w-lg")}
        >
          <D.Title className="pr-8 text-lg font-semibold">{title}</D.Title>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
          <D.Close asChild>
            <Button variant="ghost" size="icon" className="absolute right-3 top-3" aria-label="Close"><X /></Button>
          </D.Close>
          <div className="mt-4">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Confirm({ open, onClose, onConfirm, title, message, action = "Delete" }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; message: string; action?: string }) {
  return (
    <Modal open={open} onClose={onClose} title={title} description={message}>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Keep as is</Button>
        <Button variant="destructive" onClick={() => { onConfirm(); onClose(); }}>{action}</Button>
      </div>
    </Modal>
  );
}
