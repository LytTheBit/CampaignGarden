import "server-only";
import { revalidateTag } from "next/cache";
import type { Viewer } from "@/lib/auth/roles";
import type { Note } from "./types";
import { getFileNote } from "./vault";
import { stableStringify } from "./hash";
import { canUseDatabase } from "@/lib/data/permissions";
import { OVERRIDES_TAG } from "@/lib/data/overrides";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";

/**
 * Makes a page readable by players and visitors (`dg-publish: true`), the same way a direct Master edit is
 * saved: an approved revision on top of the file. `npm run pull:edits` later ticks `dg-publish` in the vault
 * note, so the next `npm run pubblica` does not undo it.
 * `note` must be the Master's unredacted view of the page.
 */
export async function makeNotePublic(viewer: Viewer, note: Note): Promise<{ error?: string }> {
  if (viewer.role !== "master" || !viewer.user) return { error: "Solo il Master può pubblicare le pagine." };
  if (!canUseDatabase(viewer)) return { error: "Per pubblicare serve il database (non disponibile in modalità locale AUTH_DISABLED)." };
  if (note.visibility === "public") return {};

  const fileNote = note.source === "file" ? await getFileNote(note.path) : undefined;
  // The vault's rule: a ticked `dg-publish` opens the page to players. A page that also carries an explicit
  // `visibility:` (or exists only on the site) needs it to say "public" too, or that would still win.
  const next: Record<string, unknown> = { ...note.frontmatter, "dg-publish": true };
  if (note.source === "db" || note.frontmatter.visibility !== undefined) next.visibility = "public";
  // A file stores only the properties that differ from the FILE's; a page that exists only on the site stores all of them.
  const frontmatter =
    note.source === "db"
      ? Object.fromEntries(Object.entries(next).filter(([, v]) => v !== null && v !== undefined))
      : Object.fromEntries(
          Object.keys(next)
            .filter((k) => stableStringify(next[k]) !== stableStringify(fileNote?.frontmatter[k]))
            .map((k) => [k, next[k]]),
        );

  // Keep the page's current name and folder (the latest revision replaces the previous ones).
  const originalDir = note.path.split("/").slice(0, -1).join("/");
  const currentDir = (note.location ?? note.path).split("/").slice(0, -1).join("/");
  const original = note.path.split("/").pop() as string;

  const now = new Date().toISOString();
  const supabase = await createClient();
  const { data: inserted, error } = await supabase
    .from("note_revisions")
    .insert({
      note_path: note.path,
      title: note.title === original ? null : note.title,
      folder: currentDir === originalDir ? null : currentDir,
      former_titles: (note.formerTitles ?? []).slice(-30),
      kind: note.source === "db" ? "new" : "edit",
      body: note.body,
      file_hash: note.fileHash,
      visibility: "public",
      frontmatter,
      message: "Pubblicata dal pannello Rivelazioni",
      author_id: viewer.user.id,
      status: "approved",
      reviewed_by: viewer.user.id,
      reviewed_at: now,
    })
    .select("id")
    .single();
  if (error || !inserted) return { error: "Pubblicazione non riuscita. Riprova." };

  // The file's text at this moment, for `npm run pull:edits` (best effort, like saveNote).
  if (fileNote && isAdminConfigured) {
    const { error: baseError } = await createAdminClient().from("note_revision_bases").insert({ revision_id: inserted.id, body: fileNote.body });
    if (baseError) console.error("[publish] could not store the base text:", baseError.message);
  }

  revalidateTag(OVERRIDES_TAG);
  return {};
}
