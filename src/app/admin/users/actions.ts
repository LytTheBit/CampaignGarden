"use server";

import { notFound } from "next/navigation";
import { revalidatePath, revalidateTag } from "next/cache";
import { ASSIGNABLE_ROLES } from "@/lib/auth/roles";
import { getViewer, PROFILES_TAG } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";

export async function setRole(formData: FormData) {
  const viewer = await getViewer();
  if (viewer.role !== "master" || !viewer.user) notFound();

  const id = String(formData.get("id") ?? "");
  const role = String(formData.get("role") ?? "");
  if (!id || !(ASSIGNABLE_ROLES as readonly string[]).includes(role)) return;
  if (id === viewer.user.id) return; // a master cannot demote themselves and lock the wiki

  // Row-level security enforces "masters only" again at the database.
  const supabase = await createClient();
  await supabase.from("profiles").update({ role }).eq("id", id);
  revalidateTag(PROFILES_TAG); // the new role applies from the user's next page
  revalidatePath("/admin/users");
}
