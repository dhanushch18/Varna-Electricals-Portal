import { Zap } from "lucide-react";

export function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#0f4c81] to-[#0b2f50] p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-2xl">
        <span className="mb-3 inline-flex rounded-xl bg-amber-100 p-3 text-amber-600"><Zap className="size-6" /></span>
        <h1 className="text-lg font-semibold leading-tight">Varna Electricals and Plumbing</h1>
        <p className="mb-5 text-sm text-muted-foreground">{title}</p>
        {children}
      </div>
    </main>
  );
}
