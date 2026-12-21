"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Saves the new password for the person who arrived through the emailed recovery link. */
export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("password_confirm") ?? "");

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?error=callback"); // link expired or opened in another browser

  if (password.length < 8) redirect("/reimposta-password?error=weak");
  if (password !== confirm) redirect("/reimposta-password?error=mismatch");

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    redirect(`/reimposta-password?error=${error.code === "same_password" ? "same" : "failed"}`);
  }
  redirect("/");
}
