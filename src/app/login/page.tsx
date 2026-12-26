"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AuthCard } from "@/components/auth-card";
import { SetupNeeded } from "@/components/setup-needed";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { currentUser, login, useStore } from "@/lib/store";
import { isConfigured } from "@/lib/supabase";

const schema = z.object({ email: z.email("Enter a valid email"), password: z.string().min(1, "Enter your password") });

export default function Login() {
  const router = useRouter();
  const state = useStore();
  const signedIn = !!currentUser(state);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  useEffect(() => { if (signedIn) router.replace("/dashboard"); }, [signedIn, router]);
  if (!isConfigured) return <SetupNeeded />;
  const busy = isSubmitting || (!!state.userId && !state.db && !state.error);

  return (
    <AuthCard title="Sign in to continue">
      <form
        noValidate
        className="space-y-3"
        onSubmit={handleSubmit(async ({ email, password }) => {
          const error = await login(email, password);
          if (error) setError("password", { message: error });
        })}
      >
        <Field label="Email" error={errors.email?.message}><Input type="email" autoComplete="username" autoFocus {...register("email")} /></Field>
        <Field label="Password" error={errors.password?.message}><Input type="password" autoComplete="current-password" {...register("password")} /></Field>
        <Button type="submit" className="w-full" disabled={!state.ready || busy}>{!state.ready || busy ? "Please wait…" : "Sign in"}</Button>
        {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        <Link href="/forgot-password" className="block text-center text-sm text-primary hover:underline">Forgot password?</Link>
      </form>
    </AuthCard>
  );
}
