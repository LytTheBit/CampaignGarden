import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./config";

const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

/** True when the server may read revisions/comments for display. */
export const isAdminConfigured = Boolean(supabaseUrl && serviceKey) && process.env.AUTH_DISABLED !== "true";

/**
 * Bypasses row-level security. Only used to READ data after the app has checked that the
 * viewer may see the note it belongs to. Never import this from client components.
 */
export function createAdminClient() {
  return createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
