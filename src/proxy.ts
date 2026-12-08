import { NextResponse, type NextRequest } from "next/server";

/**
 * A fresh Content-Security-Policy nonce for every page. Only scripts Next.js
 * marks with it (its own runtime and the app's bundles) can run, plus what they
 * load ('strict-dynamic'), so an injected inline script can't, even one that
 * slipped past React's escaping. That matters here: the page holds the user's
 * short-lived Google access token. Pages render per request for this
 * (see the root layout).
 */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  // Dev only: React Refresh needs eval, and impeccable live mode loads from here.
  const devEval = isDev ? " 'unsafe-eval'" : "";
  const devOrigin = isDev ? " http://localhost:8400" : "";

  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${devEval}${devOrigin}`,
    // Inline style attributes (bar widths, chart heights) need this; styles can't run code.
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    // Own images (next/image is served from 'self') and the Google profile photo in Settings.
    "img-src 'self' data: https://*.googleusercontent.com",
    // The browser only talks to the Drive API (src/lib/google/drive.ts). Sign-in
    // and token renewal run on the server, and a wider *.googleapis.com would
    // include hosts anyone can upload to.
    `connect-src 'self' https://www.googleapis.com${devOrigin}`,
    // Google sign-in is a full-page redirect, never a frame.
    "frame-src 'none'",
    // The offline cache's service worker ('strict-dynamic' ignores 'self' for scripts).
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      // Pages only: not API routes, built files, images or the service worker.
      source: "/((?!api|_next/static|_next/image|favicon.ico|sw.js|manifest.json|.*\\.(?:png|svg|ico|html)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
