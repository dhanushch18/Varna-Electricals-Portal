"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BarChart3, Boxes, History, LayoutDashboard, LogOut, Menu, Receipt, Settings, ShoppingBag, Tags, Truck, UserCog, Users, Wallet, X, Zap } from "lucide-react";
import { currentUser, logout, useStore } from "@/lib/store";
import { isConfigured } from "@/lib/supabase";
import { SetupNeeded } from "@/components/setup-needed";
import { lowStock } from "@/lib/domain/reports";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Thumb } from "@/components/common";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/billing", label: "Billing / POS", icon: Receipt },
  { href: "/sales", label: "Sales History", icon: History },
  { href: "/products", label: "Products / Inventory", icon: Boxes },
  { href: "/categories", label: "Categories", icon: Tags, admin: true },
  { href: "/purchases", label: "Purchases", icon: ShoppingBag, admin: true },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/suppliers", label: "Suppliers", icon: Truck, admin: true },
  { href: "/expenses", label: "Expenses", icon: Wallet, admin: true },
  { href: "/reports", label: "Reports", icon: BarChart3, admin: true },
  { href: "/users", label: "User Management", icon: UserCog, admin: true },
  { href: "/settings", label: "Settings", icon: Settings, admin: true },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const state = useStore();
  const user = currentUser(state);
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const signedOut = state.ready && (!state.userId || (!!state.db && !user));
  useEffect(() => { if (signedOut) router.replace("/login"); }, [signedOut, router]);
  useEffect(() => setOpen(false), [path]);

  if (!isConfigured) return <SetupNeeded />;
  if (state.error) return <p role="alert" className="p-8 text-red-600">{state.error} <Link className="underline" href="/login">Sign in</Link></p>;
  if (!state.db || !user) {
    return (
      <div className="animate-pulse space-y-4 p-6" aria-label="Loading">
        <div className="h-8 w-56 rounded bg-slate-200" />
        <div className="grid gap-4 sm:grid-cols-4">{[1, 2, 3, 4].map((i) => <div key={i} className="h-20 rounded-xl bg-slate-200" />)}</div>
        <div className="h-72 rounded-xl bg-slate-200" />
      </div>
    );
  }
  const items = NAV.filter((n) => !n.admin || user.role === "admin");
  const blocked = user.role !== "admin" && NAV.some((n) => n.admin && path.startsWith(n.href));
  const low = lowStock(state.db).length;

  return (
    <div className="min-h-screen lg:pl-60">
      {open && <div className="fixed inset-0 z-20 bg-slate-900/50 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={cn("fixed inset-y-0 left-0 z-30 flex w-60 flex-col bg-[#0b2f50] text-slate-200 transition-transform lg:translate-x-0", !open && "-translate-x-full")}>
        <div className="flex items-center gap-2 px-4 py-4">
          {state.db.settings.logo ? <Thumb src={state.db.settings.logo} alt="Shop logo" className="size-9" /> : <span className="rounded-lg bg-accent p-2 text-slate-900"><Zap className="size-5" /></span>}
          <p className="text-sm font-semibold leading-tight text-white">{state.db.settings.shopName}</p>
          <button className="ml-auto lg:hidden" aria-label="Close menu" onClick={() => setOpen(false)}><X className="size-5" /></button>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2">
          {items.map((n) => {
            const active = path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined} className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-white/10", active && "bg-white/15 font-medium text-white")}>
                <n.icon className="size-4" /> {n.label}
                {n.href === "/products" && low > 0 && <span className="ml-auto rounded-full bg-accent px-1.5 text-xs font-semibold text-slate-900" title="Low or out of stock">{low}</span>}
              </Link>
            );
          })}
        </nav>
        <button onClick={logout} className="m-2 flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-white/10"><LogOut className="size-4" /> Logout</button>
      </aside>
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-white/95 px-4 py-2">
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Menu /></Button>
        <Link href="/profile" className="ml-auto text-right text-sm hover:underline">
          <span className="font-medium">{user.name}</span> <span className="text-xs capitalize text-muted-foreground">({user.role})</span>
        </Link>
      </header>
      <main className="p-4 md:p-6">
        {blocked ? <p className="rounded-xl border border-border bg-white p-8 text-center">You do not have access to this page. Ask an admin.</p> : children}
      </main>
    </div>
  );
}
