"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth/viewer";
import { getFileNote } from "@/lib/content/vault";
import { createClient } from "@/lib/supabase/server";

export async function assignOwner(formData: FormData) {
  const viewer = await getViewer();
  if (viewer.role !== "master") return;

  const path = String(formData.get("note_path") ?? "");
  const userId = String(formData.get("user_id") ?? "");
  if (!userId || !(await getFileNote(path))) return;

  const supabase = await createClient();
  await supabase.from("note_owners").upsert({ note_path: path, user_id: userId });
  revalidatePath("/admin/schede");
}

export async function removeOwner(formData: FormData) {
  const viewer = await getViewer();
  if (viewer.role !== "master") return;

  const supabase = await createClient();
  await supabase
    .from("note_owners")
    .delete()
    .eq("note_path", String(formData.get("note_path") ?? ""))
    .eq("user_id", String(formData.get("user_id") ?? ""));
  revalidatePath("/admin/schede");
}
