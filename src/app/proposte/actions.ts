"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { getViewer } from "@/lib/auth/viewer";
import { getAllNotes, getFileNote } from "@/lib/content/vault";
import { hasDmMarker, restoreDmBlocks, splitDmBlocks } from "@/lib/content/dmBlocks";
import { pathToSlug } from "@/lib/content/slug";
import { createClient } from "@/lib/supabase/server";
import { OVERRIDES_TAG } from "@/lib/data/overrides";

async function requireMaster() {
  const viewer = await getViewer();
  if (viewer.role !== "master" || !viewer.user) return null;
  return viewer.user;
}

export async function approveRevision(formData: FormData) {
  const user = await requireMaster();
  if (!user) return;

  const id = String(formData.get("id") ?? "");
  const supabase = await createClient();
  const { data: rev } = await supabase.from("note_revisions").select("*").eq("id", id).maybeSingle();
  if (!rev || rev.status !== "pending") return;

  // Stale checks: never publish something that would be ignored or clash with a file.
  const file = await getFileNote(rev.note_path);
  if (rev.kind === "edit" && (!file || file.fileHash !== rev.file_hash)) return;
  if (rev.kind === "new" && file) return;

  // A rename must not take the URL of another page.
  if (rev.title || rev.folder !== null) {
    const dir = rev.folder !== null ? String(rev.folder).split("/").filter(Boolean) : rev.note_path.split("/").slice(0, -1);
    const slug = pathToSlug([...dir, rev.title ?? (rev.note_path.split("/").pop() as string)].join("/"));
    if ((await getAllNotes()).some((n) => n.path !== rev.note_path && n.slug === slug)) return;
  }

  const requested = String(formData.get("visibility") ?? "");
  const visibility =
    rev.kind === "new" && ["players", "public", "dm"].includes(requested) ? requested : rev.visibility;

  // A proposal made without the DM boxes gets them back now, from the page as it stands.
  let body: string = rev.body;
  if (hasDmMarker(body)) {
    const current = (await getAllNotes()).find((n) => n.path === rev.note_path);
    body = restoreDmBlocks(body, splitDmBlocks(current?.body ?? "").blocks);
  }

  await supabase
    .from("note_revisions")
    .update({ status: "approved", body, visibility, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending");
  revalidateTag(OVERRIDES_TAG); // the approved edit is live: every page must see it
  revalidatePath("/proposte");
}

export async function rejectRevision(formData: FormData) {
  const user = await requireMaster();
  if (!user) return;

  const id = String(formData.get("id") ?? "");
  const reason = String(formData.get("review_note") ?? "").trim().slice(0, 500);
  const supabase = await createClient();
  await supabase
    .from("note_revisions")
    .update({ status: "rejected", review_note: reason, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending");
  revalidatePath("/proposte");
}
