"use server";

import { redirect } from "next/navigation";
import { siteOrigin } from "@/lib/auth/siteOrigin";
import { createClient } from "@/lib/supabase/server";

/** Sends the "reset your password" email. The answer never reveals whether the address has an account. */
export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) redirect("/recupera-password?error=missing");

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    // The callback exchanges the emailed code for a session, then lands on the new-password page.
    redirectTo: `${await siteOrigin()}/auth/callback?next=${encodeURIComponent("/reimposta-password")}`,
  });

  if (error && (error.status === 429 || error.code === "over_email_send_rate_limit")) {
    redirect("/recupera-password?error=rate");
  }
  // Any other failure is only logged: the person sees the same message as on success.
  if (error) console.error("[recupera-password] resetPasswordForEmail failed:", error.message);
  redirect("/recupera-password?sent=1");
}
