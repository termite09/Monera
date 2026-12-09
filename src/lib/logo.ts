/**
 * The Monera logo: a rounded M with a gold coin resting in its dip.
 * One place for its shape, used by the <LogoMark> in the app and by the
 * script that makes the app icons and favicon (tests/screenshots/icons.spec.ts).
 * Drawn in a 64×64 box.
 */

const TOP = 18.5;
const BASE = 45.5;
const DIP = 38.5; // where the two arms of the M meet
const LEFT = 16;
const RIGHT = 48;

export type LogoShape = {
  /** Width of the upright and diagonal lines. */
  stem: number;
  arm: number;
  /** Coin size and centre. */
  coinR: number;
  coinY: number;
};

/** The coin sits evenly between the two arms, with `gap` of space to each. */
function shape(stem: number, arm: number, coinR: number, gap: number): LogoShape {
  const sin = (RIGHT - 32) / Math.hypot(RIGHT - 32, DIP - TOP);
  const coinY = DIP - (coinR + arm / 2 + gap) / sin;
  return { stem, arm, coinR, coinY: Math.round(coinY * 100) / 100 };
}

/** For 40 px and up. */
export const LOGO_LARGE = shape(8, 7, 5.6, 1.6);
/** Heavier lines so it stays sharp at 32 px and below. */
export const LOGO_SMALL = shape(9.5, 9, 5, 1.3);

/** The two strokes of the M, for SVG <path d>. */
export const LOGO_ARMS = `M32 ${DIP} L${LEFT} ${TOP} M32 ${DIP} L${RIGHT} ${TOP}`;
export const LOGO_STEMS = `M${LEFT} ${BASE} V${TOP} M${RIGHT} ${BASE} V${TOP}`;

/** The box around the mark alone, for showing it next to the name. */
export const LOGO_MARK_VIEWBOX = "10 12 44 40";

export const LOGO_COLOURS = {
  tileTop: "#24446F",
  tileBottom: "#182E4D",
  m: "#FFFFFF",
  coinTop: "#F3C25A",
  coinBottom: "#D99A2B",
};

/**
 * A full app icon as an SVG document: navy tile, white M, gold coin. Square by default,
 * because phones round the corners themselves; `rounded` for the browser-tab favicon.
 */
export function logoIconSvg(size: number, rounded = false): string {
  const s = size <= 32 ? LOGO_SMALL : LOGO_LARGE;
  const c = LOGO_COLOURS;
  const shine = size <= 32 ? "" :
    `<path d="M28.8 ${s.coinY - 1.8} A4 4 0 0 1 33.3 ${s.coinY - 3.6}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.1" stroke-linecap="round"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.tileTop}"/><stop offset="1" stop-color="${c.tileBottom}"/></linearGradient>
    <linearGradient id="coin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.coinTop}"/><stop offset="1" stop-color="${c.coinBottom}"/></linearGradient>
  </defs>
  <rect width="64" height="64" rx="${rounded ? 12 : 0}" fill="url(#tile)"/>
  <g fill="none" stroke="${c.m}" stroke-linecap="round" stroke-linejoin="round">
    <path d="${LOGO_ARMS}" stroke-width="${s.arm}"/>
    <path d="${LOGO_STEMS}" stroke-width="${s.stem}"/>
  </g>
  <circle cx="32" cy="${s.coinY}" r="${s.coinR}" fill="url(#coin)"/>
  ${shine}
</svg>`;
}
