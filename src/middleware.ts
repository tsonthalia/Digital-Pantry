import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { isAuthEnabled, SESSION_COOKIE_NAME, verifySessionToken } from "./lib/auth";
import {
  getSupabasePublishableKey,
  getSupabaseUrl,
  isSupabaseAuthConfigured,
} from "./lib/supabase/config";

const PUBLIC_PATHS = new Set([
  "/login",
  "/unlock",
  "/api/auth/login",
  "/api/auth/signup",
  "/api/auth/unlock",
  "/api/auth/logout",
  "/manifest.webmanifest",
  "/favicon.ico",
  "/favicon-32x32.png",
  "/apple-touch-icon.png",
  "/icon-192.png",
  "/icon-512.png",
]);

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/_next/") || pathname.startsWith("/public/")) {
    return NextResponse.next();
  }

  // Mode 1: Multi-user Supabase Auth (production & configured cloud dev)
  if (isSupabaseAuthConfigured()) {
    let supabaseResponse = NextResponse.next({ request });

    const supabase = createServerClient(getSupabaseUrl(), getSupabasePublishableKey(), {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
          Object.entries(headers).forEach(([key, value]) =>
            supabaseResponse.headers.set(key, value)
          );
        },
      },
    });

    // Always validate JWT via getClaims() on the server
    const { data } = await supabase.auth.getClaims();
    const isLoggedIn = Boolean(data?.claims?.sub);

    if (PUBLIC_PATHS.has(pathname)) {
      if (isLoggedIn && (pathname === "/login" || pathname === "/unlock")) {
        const homeUrl = new URL("/", request.url);
        return NextResponse.redirect(homeUrl);
      }
      return supabaseResponse;
    }

    if (!isLoggedIn) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const loginUrl = new URL("/login", request.url);
      if (pathname !== "/") {
        loginUrl.searchParams.set("next", pathname);
      }
      return NextResponse.redirect(loginUrl);
    }

    return supabaseResponse;
  }

  // Mode 2: Local SQLite mode (optional single-user password lock)
  if (!isAuthEnabled() || PUBLIC_PATHS.has(pathname)) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const valid = await verifySessionToken(token);
  if (valid) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const unlockUrl = new URL("/unlock", request.url);
  if (pathname !== "/") {
    unlockUrl.searchParams.set("next", pathname);
  }
  return NextResponse.redirect(unlockUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
