"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Router = ReturnType<typeof useRouter>;

// Set once the user has chosen to leave: the guard then stops asking (Back,
// closing the tab) while the page goes. One guard is on screen at a time.
let leaving = false;

/** Lets the page go without asking again, for a way out that isn't a link (signing out). */
export function allowLeaving(): void {
  leaving = true;
}

/**
 * Goes to `to` from a guarded page, taking the guard's history entry off first,
 * so Back from the next page needs one press. Use it for buttons that leave.
 */
export function leavePage(router: Router, to: string): void {
  if (!window.history.state?.moneraLeaveGuard) return router.push(to);
  leaving = true;
  const onPopped = () => {
    window.removeEventListener("popstate", onPopped);
    leaving = false;
    router.push(to);
  };
  window.addEventListener("popstate", onPopped);
  window.history.back();
}
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";

/**
 * While `dirty`, leaving the page asks first: a link inside the app opens
 * "Leave without saving?", and closing or reloading the tab gets the
 * browser's own warning. So typed changes are never lost without a word.
 * A button elsewhere on screen that leaves the page (the sidebar's Sign out)
 * asks too: mark it with `data-leaves-page`.
 * Buttons that would lose them (switching period, replaying the guide) pass
 * their action as `pendingAction`, which runs only if the user chooses Leave.
 * The browser's Back button asks too: while dirty, a copy of this page sits on
 * top of the history, so Back lands on it and the question can be asked.
 */
export function LeaveGuard({ dirty, pendingAction = null, onSettle }: {
  dirty: boolean;
  pendingAction?: (() => void) | null;
  onSettle?: () => void;
}) {
  const router = useRouter();
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  const [backRequested, setBackRequested] = useState(false);
  // A `data-leaves-page` button that was stopped, pressed again if the user chooses Leave.
  const [leavingVia, setLeavingVia] = useState<HTMLElement | null>(null);
  // A fresh visit to the page asks again.
  useEffect(() => { leaving = false; }, []);

  useEffect(() => {
    if (!dirty) return;
    // Same address, no URL change: Next.js copies its own state into the entry.
    window.history.pushState({ moneraLeaveGuard: true }, "");
    const onPop = () => {
      if (leaving) return;
      // Back was pressed: put the guard back and ask first.
      window.history.pushState({ moneraLeaveGuard: true }, "");
      setBackRequested(true);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      // Saved (no longer dirty): take the guard entry off again.
      if (!leaving && window.history.state?.moneraLeaveGuard) window.history.back();
    };
  }, [dirty]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (leaving) return;
      e.preventDefault();
      e.returnValue = "";
    };
    // Capture phase, so the link's own navigation never starts.
    const onClick = (e: MouseEvent) => {
      if (leaving || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const button = (e.target as Element | null)?.closest?.("[data-leaves-page]") as HTMLElement | null;
      if (button) {
        e.preventDefault();
        e.stopPropagation();
        setLeavingVia(button);
        return;
      }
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
    <Panel open={leavingTo !== null || leavingVia !== null || pendingAction !== null || backRequested} onClose={() => { setLeavingTo(null); setLeavingVia(null); setBackRequested(false); onSettle?.(); }} title="Leave without saving?">
      <p className="text-sm text-muted-foreground">Your changes haven&apos;t been saved.</p>
      <div className="flex gap-2 mt-6">
        <Button type="button" variant="outline" className="flex-1" onClick={() => { setLeavingTo(null); setLeavingVia(null); setBackRequested(false); onSettle?.(); }}>Stay</Button>
        <Button
          type="button"
          className="flex-1"
          onClick={() => {
            const to = leavingTo;
            const action = pendingAction;
            const back = backRequested;
            const via = leavingVia;
            setLeavingTo(null);
            setLeavingVia(null);
            setBackRequested(false);
            onSettle?.();
            if (back) {
              // Past the guard and this page's own entry, to wherever Back was going.
              leaving = true;
              window.history.go(-2);
            } else if (to) leavePage(router, to);
            else if (via) {
              // Press it again, this time without asking.
              leaving = true;
              via.click();
            } else action?.();
          }}
        >
          Leave
        </Button>
      </div>
    </Panel>
  );
}
