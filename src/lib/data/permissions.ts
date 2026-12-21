import { canComment as roleCanComment, type Viewer } from "@/lib/auth/roles";
import type { Note } from "@/lib/content/types";
import { createClient } from "@/lib/supabase/server";
import { isAdminConfigured } from "@/lib/supabase/admin";

export type EditMode = "direct" | "propose";

/** Comments, edits and proposals need the database (not available in AUTH_DISABLED mode). */
export const canUseDatabase = (viewer: Viewer) => !viewer.devMode && isAdminConfigured;

/** Players and the master can edit and propose. */
export const canWrite = (viewer: Viewer) =>
  Boolean(viewer.user) && (viewer.role === "player" || viewer.role === "master");

/** Spectators, players and the master can comment (needs the database). */
export const canComment = (viewer: Viewer) => Boolean(viewer.user) && roleCanComment(viewer.role);

export async function isOwner(viewer: Viewer, notePath: string): Promise<boolean> {
  if (!viewer.user) return false;
  const supabase = await createClient();
  const { data } = await supabase
    .from("note_owners")
    .select("note_path")
    .eq("note_path", notePath)
    .eq("user_id", viewer.user.id)
    .maybeSingle();
  return Boolean(data);
}

/**
 * master -> edits go live immediately
 * player -> edits go live on sheets they own, everything else is a proposal
 * others -> read only
 */
export async function getEditMode(viewer: Viewer, note: Note): Promise<EditMode | null> {
  if (!canUseDatabase(viewer) || !canWrite(viewer)) return null;
  if (viewer.role === "master") return "direct";
  // Only files can be edited directly by an owner (matches the database policy).
  if (note.source === "file" && (await isOwner(viewer, note.path))) return "direct";
  return "propose";
}
