"use client";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import type { DB } from "@/lib/types";
import { AppError } from "@/lib/errors";
import { loadDb } from "@/lib/api";
import { isConfigured, supabase } from "@/lib/supabase";

// A copy of the data the signed-in user may see, refreshed from Supabase after every change.

export interface State {
  ready: boolean;
  db: DB | null;
  userId: string | null;
  error?: string;
}
let state: State = { ready: false, db: null, userId: null };
const listeners = new Set<() => void>();
const emit = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

let loadedAt = 0;
let latest = 0;

export async function refresh() {
  const ticket = ++latest;
  const db = await loadDb();
  if (ticket !== latest || !state.userId) return;
  loadedAt = Date.now();
  emit({ db, error: undefined });
}

async function open(userId: string) {
  emit({ userId, error: undefined });
  try {
    const { data: profile, error } = await supabase().from("profiles").select("active").eq("id", userId).maybeSingle();
    if (error) throw error;
    if (!profile?.active) {
      await supabase().auth.signOut();
      emit({ error: "This account is waiting for an admin to activate it." });
      return;
    }
    await refresh();
  } catch (e) {
    const code = (e as { code?: string }).code;
    emit({ error: code === "PGRST205" || code === "42P01" ? "The database is not set up yet. Run supabase/setup.sql in Supabase." : "Could not load data. Check the connection and reload." });
  }
}

let started = false;
function start() {
  if (started || !isConfigured) return;
  started = true;
  // Supabase must not be called from inside this callback, hence the timeout.
  supabase().auth.onAuthStateChange((event, session) => {
    const id = session?.user.id ?? null;
    setTimeout(() => {
      if (event === "SIGNED_OUT" || !id) emit({ ready: true, userId: null, db: null });
      else if (id !== state.userId) {
        emit({ ready: true });
        open(id);
      }
    });
  });
  // Another counter may have sold stock while this window was in the background.
  window.addEventListener("focus", () => {
    if (state.db && Date.now() - loadedAt > 30_000) refresh().catch(() => {});
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  start();
  return () => void listeners.delete(l);
};
const serverState: State = { ready: false, db: null, userId: null };
export const useStore = () => useSyncExternalStore(subscribe, () => state, () => serverState);
export const getDb = () => state.db!;

export const currentUser = (s: State = state) => s.db?.users.find((u) => u.id === s.userId && u.active) ?? null;

let writing = false;

/** Runs one change against the database, then reloads. A second click while it runs is ignored. */
export async function act<T>(change: () => Promise<T>, success?: string): Promise<{ ok: true; value: T } | { ok: false }> {
  if (writing) return { ok: false };
  writing = true;
  try {
    const value = await change();
    await refresh().catch(() => toast.warning("Saved, but the screen could not refresh. Reload the page."));
    if (success) toast.success(success);
    return { ok: true, value };
  } catch (e) {
    if (!(e instanceof AppError)) console.error(e);
    toast.error(e instanceof AppError ? e.message : "Something went wrong. Reload and check before trying again.");
    return { ok: false };
  } finally {
    writing = false;
  }
}

export async function login(email: string, password: string): Promise<string | null> {
  emit({ error: undefined });
  const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
  if (!error) return null;
  return error.message === "Invalid login credentials" ? "Wrong email or password." : error.message;
}

export const logout = () => supabase().auth.signOut();

/** For pages inside the app shell, where data and user are guaranteed. */
export function useApp() {
  const s = useStore();
  const user = currentUser(s)!;
  const db = s.db!;
  return { db, user, isAdmin: user.role === "admin", currency: db.settings.currency };
}
