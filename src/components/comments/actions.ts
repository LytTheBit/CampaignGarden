"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth/viewer";
import { getVault } from "@/lib/content/vault";
import { canComment, canUseDatabase } from "@/lib/data/permissions";
import { createClient } from "@/lib/supabase/server";

export async function addComment(formData: FormData) {
  const viewer = await getViewer();
  if (!viewer.user || !canComment(viewer) || !canUseDatabase(viewer)) return;

  const path = String(formData.get("path") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (body.length < 1 || body.length > 4000) return;

  // The note must exist AND be visible to this viewer.
  const vault = await getVault(viewer.role);
  const note = vault.notes.find((n) => n.path === path);
  if (!note) return;

  const supabase = await createClient();
  await supabase.from("comments").insert({ note_path: note.path, author_id: viewer.user.id, body });
  revalidatePath(note.url);
}

export async function deleteComment(formData: FormData) {
  const viewer = await getViewer();
  if (!viewer.user || !canUseDatabase(viewer)) return;

  const id = String(formData.get("id") ?? "");
  const path = String(formData.get("path") ?? "");
  if (!id) return;

  // Row-level security allows only the author or the master to delete.
  const supabase = await createClient();
  await supabase.from("comments").delete().eq("id", id);

  const vault = await getVault(viewer.role);
  const note = vault.notes.find((n) => n.path === path);
  revalidatePath(note?.url ?? "/");
}
