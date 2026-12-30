import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: __dirname,
  },
  // The five sections are fetched ahead (`prefetch` on their links) so changing section
  // never waits for the server. Next.js forgets them after 5 minutes; they hold no data
  // of their own (that comes from Drive, in the browser), so they are kept for a day.
  experimental: { staleTimes: { static: 24 * 60 * 60 } },
  // Year Overview moved into Insights; old bookmarks and the PWA shortcut still land there.
  redirects: async () => [{ source: "/year-overview", destination: "/insights?tab=year", permanent: true }],
  headers: async () => [
    {
      // API responses (sign-in redirects, JSON) aren't pages, but still can't be framed or run plugins.
      source: "/api/(.*)",
      headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'none'" }],
    },
    {
      source: "/(.*)",
      headers: [
        // The Content-Security-Policy is set per page, with a nonce, in src/proxy.ts.
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        // HTTPS only, for two years, subdomains included (browsers ignore this on localhost).
        // Not "preload": that only works once the owner submits the domain at hstspreload.org,
        // and it is hard to undo, so it stays a deliberate step.
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        // A page that opens Monera in a new window can't keep a handle on it. Google sign-in
        // is a full-page redirect, not a popup, so this doesn't touch it.
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        // The app uses none of these, so no script on the page can ask for them.
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
      ],
    },
  ],
};

export default nextConfig;
