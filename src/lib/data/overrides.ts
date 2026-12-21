import { unstable_cache } from "next/cache";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import type { Visibility } from "@/lib/content/types";

export interface Override {
  note_path: string;
  kind: "edit" | "new";
  body: string;
  frontmatter: Record<string, unknown>;
  file_hash: string | null;
  visibility: Visibility;
  /** Current title when the page was renamed (null = the original file name). */
  title: string | null;
  former_titles: string[];
  /** Folder the page was moved to (null = original folder, "" = root). */
  folder: string | null;
  /** When the latest edit of this page was approved (ISO date). */
  updated?: string | null;
}

/** Cache tag of the approved edits: call revalidateTag(OVERRIDES_TAG) after approving or saving one. */
export const OVERRIDES_TAG = "overrides";

/**
 * Latest approved web edit per note. Failures degrade to "no overrides" so reading never breaks.
 * Cached between requests (one database query less per page): the cache is cleared at once when
 * an edit is saved or approved from the site, and anyway after a minute (e.g. after pull:edits).
 */
export const loadOverrides = unstable_cache(fetchOverrides, ["note-overrides"], { tags: [OVERRIDES_TAG], revalidate: 60 });

async function fetchOverrides(): Promise<Override[]> {
  if (!isAdminConfigured) return [];
  try {
    const { data, error } = await createAdminClient()
      .from("note_overrides")
      .select("note_path, kind, body, frontmatter, file_hash, visibility, title, former_titles, folder");
    if (error) throw error;
    // When each page was last edited from the site (shown in "latest changes", dataview's file.mtime).
    const { data: revisions } = await createAdminClient()
      .from("note_revisions")
      .select("note_path, reviewed_at")
      .eq("status", "approved")
      .not("reviewed_at", "is", null)
      .order("reviewed_at", { ascending: false })
      .limit(1000);
    const latest = new Map<string, string>();
    for (const r of (revisions ?? []) as { note_path: string; reviewed_at: string }[]) if (!latest.has(r.note_path)) latest.set(r.note_path, r.reviewed_at);
    return ((data ?? []) as Override[]).map((o) => ({ ...o, updated: latest.get(o.note_path) ?? null }));
  } catch (err) {
    console.error("[overrides] could not load approved edits:", err);
    return [];
  }
}
