import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";

// "/opengraph-image" is the preview picture for the site's address: link crawlers aren't signed in.
const PUBLIC_PREFIXES = ["/login", "/signup", "/images", "/track", "/chat", "/privacy", "/terms", "/opengraph-image"];

export default auth((req) => {
  const isExactRoot = req.nextUrl.pathname === "/";
  const isPublic = isExactRoot || PUBLIC_PREFIXES.some((p) => req.nextUrl.pathname.startsWith(p));
  const isLoggedIn = !!req.auth;

  if (!isLoggedIn && !isPublic) {
    const loginUrl = new URL("/login", req.nextUrl.origin);
    loginUrl.searchParams.set("callbackUrl", req.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (isLoggedIn && (req.nextUrl.pathname.startsWith("/login") || req.nextUrl.pathname.startsWith("/signup") || isExactRoot)) {
    return NextResponse.redirect(new URL("/dashboard", req.nextUrl.origin));
  }
});

export const config = {
  // api/webhooks/* receives unauthenticated calls from third parties (Meta's
  // WhatsApp webhook) verified by its own signature check, not a session —
  // it must never go through session-based auth.
  matcher: ["/((?!api/auth|api/webhooks|api/chat|api/mcp|_next/static|_next/image|favicon.ico|.*\\.(?:webp|png|jpg|jpeg|svg|ico)$).*)"],
};
