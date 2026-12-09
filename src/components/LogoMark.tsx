import { LOGO_ARMS, LOGO_LARGE, LOGO_MARK_VIEWBOX, LOGO_SMALL, LOGO_STEMS } from "@/lib/logo";
import { cn } from "@/lib/utils";

/**
 * The Monera mark on its own, for next to the name. The M follows the theme's
 * primary colour (navy in light, light blue in dark); the coin stays gold.
 * Decorative: the name beside it says "Monera".
 */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  const s = size <= 32 ? LOGO_SMALL : LOGO_LARGE;
  return (
    <svg
      viewBox={LOGO_MARK_VIEWBOX}
      width={size}
      height={(size * 40) / 44}
      aria-hidden
      focusable="false"
      className={cn("shrink-0 text-primary", className)}
    >
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path d={LOGO_ARMS} strokeWidth={s.arm} />
        <path d={LOGO_STEMS} strokeWidth={s.stem} />
      </g>
      <circle cx="32" cy={s.coinY} r={s.coinR} fill="#E3A63A" />
    </svg>
  );
}
