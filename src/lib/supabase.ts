import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isConfigured = !!(url && key);

let client: SupabaseClient | null = null;
/** Browser client. It only ever holds the public key; row level security decides what it may do. */
export function supabase() {
  return (client ??= createClient(url!, key!));
}
