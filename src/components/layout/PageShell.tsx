import { ReactNode } from "react";

interface PageShellProps {
  children: ReactNode;
  className?: string;
  /** False when the side menu isn't shown (setup), so the page isn't pushed off-centre. */
  withNav?: boolean;
}

// CSS entrance (not JS) so the page is already visible in the server HTML, before
// hydration; reduced-motion users get no movement at all.
export function PageShell({ children, className = "", withNav = true }: PageShellProps) {
  return (
    <main
      className={`
        min-h-dvh max-w-full overflow-x-clip bg-background
        ${withNav ? "pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-6 lg:ml-56" : "pb-6"}
        motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300
        ${className}
      `}
    >
      {children}
    </main>
  );
}
