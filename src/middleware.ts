import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { isSupabaseConfigured, supabaseKey, supabaseUrl } from "@/lib/supabase/config";

/**
 * Images under these folders (inside public/img/user/) are served only to players and the
 * master, so photos of real people are not reachable by guessing a URL.
 * Separate several folders with ";". Set PRIVATE_IMAGE_PREFIXES to an empty value to disable.
 */
const PRIVATE_PREFIXES = (process.env.PRIVATE_IMAGE_PREFIXES ?? "(0) Immagini/Giocatori/")
  .split(";")
  .map((p) => p.normalize("NFC").trim().toLowerCase())
  .filter(Boolean);

function isPrivateImage(pathname: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return true; // malformed: refuse rather than guess
  }
  const rel = decoded.normalize("NFC").toLowerCase();
  if (rel.includes("..")) return true;
  return PRIVATE_PREFIXES.some((p) => rel.startsWith("/img/user/" + p));
}

async function mayViewPrivateImage(request: NextRequest): Promise<boolean> {
  if (process.env.AUTH_DISABLED === "true") {
    const role = process.env.DEV_ROLE ?? "master";
    return role === "master" || role === "player";
  }
  if (!isSupabaseConfigured) return false;

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} },
  });
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (typeof userId !== "string") return false;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  return profile?.role === "player" || profile?.role === "master";
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/img/")) {
    if (!isPrivateImage(pathname)) return NextResponse.next(); // ordinary images: no session lookup
    if (!(await mayViewPrivateImage(request))) return new NextResponse(null, { status: 404 });
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  }

  return updateSession(request);
}

export const config = {
  // Everything except Next's own assets; /img/ is handled above.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|logo.png|vendor/|cosmo.html).*)"],
};
