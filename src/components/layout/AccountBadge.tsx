"use client";

import { useSession } from "next-auth/react";
import { cn } from "@/lib/utils";

/**
 * Who is signed in: the Google profile picture (or the name's first letter)
 * and the name (the email when there's no name). Shown, not a control. Used
 * in the desktop sidebar and, on phones, at the top of Settings.
 */
export function AccountBadge({ className }: { className?: string }) {
  const { data: session } = useSession();
  const user = session?.user;
  if (!user) return null;
  return (
    <div className={cn("flex items-center gap-3 min-w-0", className)}>
      {user.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- referrerPolicy is required for Google avatars and is not supported by next/image
        <img src={user.image} alt="" referrerPolicy="no-referrer" className="size-9 rounded-full shrink-0" />
      ) : (
        <div className="size-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0" aria-hidden>
          <span className="text-sm font-semibold text-primary">{user.name?.[0]?.toUpperCase() ?? "?"}</span>
        </div>
      )}
      {/* The name only, to keep it clean; the email shows on hover, to tell accounts apart. */}
      <p className="min-w-0 text-sm font-medium text-foreground truncate" title={user.email ?? user.name ?? undefined}>
        {user.name ?? user.email}
      </p>
    </div>
  );
}
