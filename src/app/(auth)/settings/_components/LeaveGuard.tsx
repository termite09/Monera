"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";

/**
 * While `dirty`, leaving the page asks first: a link inside the app opens
 * "Leave without saving?", and closing or reloading the tab gets the
 * browser's own warning. So typed changes are never lost without a word.
 */
export function LeaveGuard({ dirty }: { dirty: boolean }) {
  const router = useRouter();
  const [leavingTo, setLeavingTo] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    // Capture phase, so the link's own navigation never starts.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      setLeavingTo(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  return (
    <Panel open={leavingTo !== null} onClose={() => setLeavingTo(null)} title="Leave without saving?">
      <p className="text-sm text-muted-foreground">Your changes haven&apos;t been saved.</p>
      <div className="flex gap-2 mt-6">
        <Button type="button" variant="outline" className="flex-1" onClick={() => setLeavingTo(null)}>Stay</Button>
        <Button
          type="button"
          className="flex-1"
          onClick={() => {
            const to = leavingTo;
            setLeavingTo(null);
            if (to) router.push(to);
          }}
        >
          Leave
        </Button>
      </div>
    </Panel>
  );
}
