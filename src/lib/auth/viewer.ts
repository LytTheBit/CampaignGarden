import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { Role, Viewer } from "./roles";

const KNOWN_ROLES: Role[] = ["master", "player", "spectator", "pending"];

/** Cache tag of the profiles: call revalidateTag(PROFILES_TAG) after changing a role, name or avatar. */
export const PROFILES_TAG = "profiles";

type ProfileRow = { role: string | null; display_name: string | null; avatar_path: string | null } | null;

/**
 * A user's profile (role, name, avatar), cached between requests: one database query less per page.
 * Cleared at once when the master changes a role or the user edits their profile, anyway after 5 minutes.
 * Only the id that the signed session proved is ever passed here.
 */
const cachedProfile = unstable_cache(
  async (userId: string): Promise<ProfileRow> => {
    const { data } = await createAdminClient()
      .from("profiles")
      .select("role, display_name, avatar_path")
      .eq("id", userId)
      .maybeSingle();
    return (data as ProfileRow) ?? null;
  },
  ["viewer-profile"],
  { tags: [PROFILES_TAG], revalidate: 300 },
);

/** Who is looking at the page. Cached per request. */
export const getViewer = cache(async (): Promise<Viewer> => {
  if (process.env.AUTH_DISABLED === "true") {
    if (process.env.VERCEL) {
      throw new Error("AUTH_DISABLED=true is for local development only and is refused on Vercel.");
    }
    // DEV_ROLE previews what each role sees, without Supabase. Default: master.
    const dev = process.env.DEV_ROLE as Role | undefined;
    const role = dev && KNOWN_ROLES.includes(dev) ? dev : "master";
    return { role, user: null, devMode: true };
  }
  if (!isSupabaseConfigured) {
    throw new Error(
      "Auth is not configured. Copy .env.example to .env.local and set the Supabase keys, " +
        "or set AUTH_DISABLED=true for local-only use.",
    );
  }

  const supabase = await createClient();
  // getClaims verifies the session's token. With Supabase's asymmetric "JWT signing keys" it does so
  // locally (no network trip); with the legacy shared secret it asks the Auth server, like getUser.
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  const userId = typeof claims?.sub === "string" ? claims.sub : null;
  if (!userId) return { role: "anonymous", user: null, devMode: false };
  const email = typeof claims?.email === "string" ? claims.email : null;

  let profile: ProfileRow;
  if (isAdminConfigured) {
    profile = await cachedProfile(userId);
  } else {
    const { data } = await supabase.from("profiles").select("role, display_name, avatar_path").eq("id", userId).maybeSingle();
    profile = (data as ProfileRow) ?? null;
  }

  const role = KNOWN_ROLES.includes(profile?.role as Role) ? (profile!.role as Role) : "pending";
  return {
    role,
    user: {
      id: userId,
      email,
      displayName: profile?.display_name ?? email?.split("@")[0] ?? "Viaggiatore",
      avatarPath: profile?.avatar_path ?? null,
    },
    devMode: false,
  };
});
