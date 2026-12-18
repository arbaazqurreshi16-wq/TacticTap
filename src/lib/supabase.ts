import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let client: SupabaseClient | null | undefined;

/** True when Supabase env vars are configured. Otherwise the app runs in local guest mode. */
export const supabaseEnabled = Boolean(url && anon);

/** Browser Supabase client, or null in local mode. */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  if (!supabaseEnabled || typeof window === "undefined") return (client = null);
  client = createClient(url!, anon!, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "tt-auth" },
    realtime: { params: { eventsPerSecond: 20 } },
  });
  return client;
}
