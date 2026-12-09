import { ImageResponse } from "next/og";
import { LOGO_ARMS, LOGO_LARGE, LOGO_MARK_VIEWBOX, LOGO_STEMS } from "@/lib/logo";

// Open Graph / Twitter share image for the whole site. Next renders this at build
// time and injects the og:image + twitter:image tags automatically, so any link to
// mymonera.com gets a real card instead of a bare grey box.
export const alt =
  "Monera: know what's safe to spend until payday. From your Revolut statement, stored in your own Google Drive.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const HEADLINE = "Know what's safe to spend until payday.";
const SUBLINE = "From your Revolut statement. Your data stays in your own Google Drive.";
const BADGES = ["Free", "Open-source", "No bank login"];

/**
 * One of the site's fonts, with just the letters `text` needs. Fetched from
 * Google Fonts when the image is made (at build), as the site's own fonts are.
 * If that fails the image still builds, in the default sans.
 */
async function siteFont(family: string, text: string): Promise<ArrayBuffer | null> {
  try {
    const css = await fetch(`https://fonts.googleapis.com/css2?family=${family}&text=${encodeURIComponent(text)}`).then((r) => r.text());
    const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
    return url ? await fetch(url).then((r) => r.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

export default async function Image() {
  // Both or neither: with only one supplied, it would be used for every letter it has.
  const [serifFont, sansFont] = await Promise.all([
    siteFont("DM+Serif+Display", HEADLINE + "Monera"),
    siteFont("DM+Sans", SUBLINE + BADGES.join("")),
  ]);
  const fonts = serifFont && sansFont;
  const serif = fonts ? "DM Serif Display" : "sans-serif";
  const sans = fonts ? "DM Sans" : "sans-serif";
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          justifyContent: "center",
          background: "#1C3557", // --primary
          color: "#FFFFFF",
          padding: "80px",
          fontFamily: serif,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 42, marginBottom: 36 }}>
          <svg width={48} height={44} viewBox={LOGO_MARK_VIEWBOX}>
            <path d={LOGO_ARMS} fill="none" stroke="#FFFFFF" strokeWidth={LOGO_LARGE.arm} strokeLinecap="round" strokeLinejoin="round" />
            <path d={LOGO_STEMS} fill="none" stroke="#FFFFFF" strokeWidth={LOGO_LARGE.stem} strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="32" cy={LOGO_LARGE.coinY} r={LOGO_LARGE.coinR} fill="#E3A63A" />
          </svg>
          <span style={{ opacity: 0.9 }}>Monera</span>
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 78,
            fontWeight: 400,
            lineHeight: 1.08,
            maxWidth: 940,
            letterSpacing: -1,
          }}
        >
          {HEADLINE}
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 34,
            opacity: 0.82,
            marginTop: 28,
            maxWidth: 900,
            fontFamily: sans,
          }}
        >
          {SUBLINE}
        </div>
        <div style={{ display: "flex", gap: 18, marginTop: 52, fontFamily: sans }}>
          {BADGES.map((t) => (
            <div
              key={t}
              style={{
                display: "flex",
                border: "2px solid rgba(255,255,255,0.4)",
                borderRadius: 999,
                padding: "10px 26px",
                fontSize: 27,
              }}
            >
              {t}
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      ...(serifFont && sansFont
        ? {
            fonts: [
              { name: "DM Serif Display", data: serifFont, weight: 400 as const, style: "normal" as const },
              { name: "DM Sans", data: sansFont, weight: 400 as const, style: "normal" as const },
            ],
          }
        : {}),
    }
  );
}
