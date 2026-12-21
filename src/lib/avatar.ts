import { supabaseUrl } from "./supabase/config";

/** Public URL of an avatar stored in the `avatars` bucket (null when the user has none). */
export function avatarUrl(path: string | null | undefined): string | null {
  if (!path || !supabaseUrl) return null;
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/avatars/${encoded}`;
}
