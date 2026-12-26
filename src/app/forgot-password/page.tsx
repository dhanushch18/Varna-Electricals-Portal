"use client";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AuthCard } from "@/components/auth-card";
import { SetupNeeded } from "@/components/setup-needed";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { isConfigured, supabase } from "@/lib/supabase";

export default function Forgot() {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!isConfigured) return <SetupNeeded />;
  return (
    <AuthCard title="Forgot password">
      {sent ? (
        <p className="text-sm">If an account exists for that email, a reset link is on its way.</p>
      ) : (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const email = String(new FormData(e.currentTarget).get("email"));
            const { error } = await supabase().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset-password` });
            setBusy(false);
            if (error) toast.error(error.message);
            else setSent(true);
          }}
        >
          <Field label="Email"><Input name="email" type="email" required autoFocus /></Field>
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "Sending…" : "Email me a reset link"}</Button>
        </form>
      )}
      <Link href="/login" className="mt-3 block text-center text-sm text-primary hover:underline">Back to sign in</Link>
    </AuthCard>
  );
}
