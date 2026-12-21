import { createBrowserClient } from "@supabase/ssr";
import { supabaseKey, supabaseUrl } from "./config";

/** Supabase client for the browser (uses the session cookie set at login). */
export const createClient = () => createBrowserClient(supabaseUrl, supabaseKey);
