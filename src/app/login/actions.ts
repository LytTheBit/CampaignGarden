"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/auth/safeNext";
import { createClient } from "@/lib/supabase/server";

type Mode = "login" | "signup";

function back(next: string, key: "error" | "message", code: string, mode: Mode = "login"): never {
  redirect(`/login?${key}=${code}&mode=${mode}&next=${encodeURIComponent(next)}`);
}

async function siteOrigin(): Promise<string> {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function signIn(formData: FormData) {
  const next = safeNext(formData.get("next"));
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) back(next, "error", "missing");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) back(next, "error", "credentials");
  redirect(next);
}

export async function signUp(formData: FormData) {
  const next = safeNext(formData.get("next"));
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("password_confirm") ?? "");
  const displayName = String(formData.get("display_name") ?? "").trim().slice(0, 60);
  if (!email || !password) back(next, "error", "missing", "signup");
  if (password.length < 8) back(next, "error", "weak", "signup");
  if (password !== confirm) back(next, "error", "mismatch", "signup");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName || email.split("@")[0] },
      emailRedirectTo: `${await siteOrigin()}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) back(next, "error", "signup", "signup");
  // No session yet = email confirmation is required.
  if (!data.session) back(next, "message", "confirm");
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
