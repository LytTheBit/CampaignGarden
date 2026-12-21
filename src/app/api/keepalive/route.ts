import { NextResponse } from "next/server";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";

// Never cached: every call must really reach the database.
export const dynamic = "force-dynamic";

/**
 * Called once a day by the Vercel cron job declared in vercel.json.
 * A tiny query keeps the free Supabase project from being paused for inactivity.
 *
 * Vercel automatically sends "Authorization: Bearer <CRON_SECRET>" when the CRON_SECRET
 * environment variable is set, so nobody else can trigger it.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ ok: false, error: "CRON_SECRET is not set" }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  if (!isAdminConfigured) {
    return NextResponse.json({ ok: false, error: "Supabase is not configured" }, { status: 503 });
  }

  // head + count: no rows are returned, only a cheap round trip to the database.
  const { error } = await createAdminClient().from("profiles").select("id", { count: "exact", head: true });
  if (error) {
    console.error("[keepalive] query failed:", error.message);
    return NextResponse.json({ ok: false, error: "query failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, at: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
