"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { getViewer, PROFILES_TAG } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";

type Result = { error?: string };

export async function saveAvatar(path: string): Promise<Result> {
  const viewer = await getViewer();
  if (!viewer.user || viewer.devMode) return { error: "Devi aver fatto l'accesso." };
  // Only files in your own folder, with the names the uploader produces.
  if (!new RegExp(`^${viewer.user.id}/\\d{10,15}\\.(webp|png)$`).test(path)) return { error: "File non valido." };

  const supabase = await createClient();
  const old = viewer.user.avatarPath;
  const { error } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", viewer.user.id);
  if (error) return { error: "Non sono riuscito a salvare l'avatar." };
  if (old && old !== path) await supabase.storage.from("avatars").remove([old]);

  revalidateTag(PROFILES_TAG);
  revalidatePath("/", "layout");
  return {};
}

export async function removeAvatar(): Promise<Result> {
  const viewer = await getViewer();
  if (!viewer.user || viewer.devMode) return { error: "Devi aver fatto l'accesso." };

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ avatar_path: null }).eq("id", viewer.user.id);
  if (error) return { error: "Non sono riuscito a rimuovere l'avatar." };
  if (viewer.user.avatarPath) await supabase.storage.from("avatars").remove([viewer.user.avatarPath]);

  revalidateTag(PROFILES_TAG);
  revalidatePath("/", "layout");
  return {};
}

export async function updateDisplayName(formData: FormData) {
  const viewer = await getViewer();
  if (!viewer.user || viewer.devMode) return;
  const name = String(formData.get("display_name") ?? "").trim().slice(0, 60);
  if (!name) return;

  const supabase = await createClient();
  await supabase.from("profiles").update({ display_name: name }).eq("id", viewer.user.id);
  revalidateTag(PROFILES_TAG);
  revalidatePath("/", "layout");
}
