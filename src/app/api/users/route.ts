import { createClient } from "@supabase/supabase-js";

// Server only: the service role key bypasses row level security, so every request is checked for an active admin.
function fail(error: string, status = 400) {
  return Response.json({ error }, { status });
}

async function handle(request: Request, creating: boolean) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret) return fail("To manage users here, add SUPABASE_SERVICE_ROLE_KEY to .env.local and restart the app.", 501);
  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

  const token = request.headers.get("authorization")?.replace(/^Bearer /i, "");
  const caller = token ? (await admin.auth.getUser(token)).data.user : null;
  if (!caller) return fail("Please sign in again.", 401);
  const { data: me } = await admin.from("profiles").select("role, active").eq("id", caller.id).single();
  if (me?.role !== "admin" || !me.active) return fail("Only an admin can do this.", 403);

  const body = await request.json().catch(() => null);
  const name = String(body?.name ?? "").trim();
  const email = String(body?.email ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  const role = body?.role === "admin" ? "admin" : "staff";
  const active = !!body?.active;
  if (!name || !email) return fail("Name and email are required.");
  if ((creating || password) && password.length < 8) return fail("Password must be at least 8 characters.");

  let id = String(body?.id ?? "");
  if (creating) {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
    if (error || !data.user) return fail(error?.message ?? "Could not create the account.");
    id = data.user.id;
  } else {
    if (role !== "admin" || !active) {
      const { data: others } = await admin.from("profiles").select("id").eq("role", "admin").eq("active", true).neq("id", id);
      if (!others?.length) return fail("At least one active admin is required.");
    }
    const { error } = await admin.auth.admin.updateUserById(id, { email, email_confirm: true, ...(password ? { password } : {}) });
    if (error) return fail(error.message);
  }
  const { error } = await admin.from("profiles").update({ full_name: name, email, phone: body?.phone || null, role, active }).eq("id", id);
  return error ? fail(error.message) : Response.json({ id });
}

export const POST = (request: Request) => handle(request, true);
export const PATCH = (request: Request) => handle(request, false);
