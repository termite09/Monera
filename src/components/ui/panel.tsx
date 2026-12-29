"use client";

import type { CSSProperties, ReactNode } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";

/**
 * The app's one overlay: a side panel on wider screens and a bottom sheet on
 * phones. Drill-downs, pickers and forms all open in it, so they behave alike.
 */
export function Panel({ open, onClose, title, children, className, desktopClassName, mobileClassName }: {
  open: boolean;
  onClose: () => void;
  /** Shown as the panel's heading; leave out when the content has its own. */
  title?: string;
  children: ReactNode;
  className?: string;
  desktopClassName?: string;
  mobileClassName?: string;
}) {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const safeBottom: CSSProperties | undefined = isDesktop ? undefined : { paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" };
  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent
        side={isDesktop ? "right" : "bottom"}
        className={cn(isDesktop ? cn("w-full sm:max-w-md", desktopClassName) : cn("rounded-t-2xl", mobileClassName), className)}
        style={safeBottom}
      >
        {title && (
          // Clear of the close button in the corner.
          <SheetHeader className="mb-4 pr-8">
            <SheetTitle>{title}</SheetTitle>
          </SheetHeader>
        )}
        {children}
      </SheetContent>
    </Sheet>
  );
}
