"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AuthCard } from "@/components/auth-card";
import { SetupNeeded } from "@/components/setup-needed";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useStore } from "@/lib/store";
import { isConfigured, supabase } from "@/lib/supabase";

export default function Reset() {
  const router = useRouter();
  const state = useStore(); // signs in from the emailed link
  if (!isConfigured) return <SetupNeeded />;
  return (
    <AuthCard title="Set a new password">
      {state.ready && !state.userId ? (
        <p className="text-sm">Open this page from the link in your reset email. Links expire after a while; request a new one if needed.</p>
      ) : (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            if (f.get("password") !== f.get("again")) return void toast.error("The two passwords do not match.");
            const { error } = await supabase().auth.updateUser({ password: String(f.get("password")) });
            if (error) return void toast.error(error.message);
            toast.success("Password updated.");
            router.replace("/dashboard");
          }}
        >
          <Field label="New password"><Input name="password" type="password" minLength={8} required /></Field>
          <Field label="Repeat password"><Input name="again" type="password" minLength={8} required /></Field>
          <Button type="submit" className="w-full" disabled={!state.ready}>Update password</Button>
        </form>
      )}
      <Link href="/login" className="mt-3 block text-center text-sm text-primary hover:underline">Back to sign in</Link>
    </AuthCard>
  );
}
