"use client";
import { useState } from "react";
import { act, useApp } from "@/lib/store";
import { saveOwnProfile } from "@/lib/api";
import { Badge, Card, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog";

export default function Profile() {
  const { user } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageHeader title="My profile" />
      <Card className="max-w-md space-y-2 text-sm">
        <p><b>{user.name}</b> <Badge value={user.role} /></p>
        <p>{user.email}</p>
        <p>{user.phone}</p>
        <Button onClick={() => setOpen(true)}>Edit profile / change password</Button>
      </Card>
      <FormDialog open={open} onClose={() => setOpen(false)} title="Edit profile" initial={{ name: user.name, phone: user.phone }}
        fields={[{ name: "name", label: "Name", required: true }, { name: "phone", label: "Phone" }, { name: "password", label: "New password (leave empty to keep)", type: "password", full: true }]}
        onSubmit={async (v) => (await act(() => saveOwnProfile(user.id, v), "Profile updated")).ok} />
    </>
  );
}
