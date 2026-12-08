import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

/** A label, a field and the hint under it, spaced like the real ones. */
function FieldBars({ hint = true }: { hint?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Skeleton className="h-5 w-36" />
      <Skeleton className="h-11 sm:h-10 w-full max-w-48" />
      {hint && <Skeleton className="h-4 w-56 max-w-full" />}
    </div>
  );
}

/** The Needs / Wants / Savings row, with the lines under it. */
function SplitBars({ lines }: { lines: number }) {
  return (
    <>
      <div className="grid grid-cols-3 gap-3 max-w-sm">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-11 sm:h-10 w-full" />
            {lines === 0 && <Skeleton className="h-4 w-14" />}
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-0.5">
        {Array.from({ length: lines }, (_, i) => <Skeleton key={i} className="h-4 w-64 max-w-full" />)}
      </div>
      <Skeleton className="h-4 w-28" />
    </>
  );
}

/**
 * Stands in for a settings tab until its saved values arrive from Drive, so
 * no default (payday 1, an empty pay, a stock split) is ever shown as if it
 * were the user's, and nothing can be typed that the real values would replace.
 * Each variant has the real tab's shape and height, so nothing below it jumps
 * when the values land.
 */
export function SettingsSkeleton({ title, variant }: { title?: string; variant: "basics" | "period" | "list" }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div>
        {variant === "period" && <Skeleton className="h-5 w-28 mb-0.5" />}
        {title ? (
          <h2 className="text-xl font-semibold tracking-[-0.01em] text-foreground">{title}</h2>
        ) : (
          <Skeleton className="h-7 w-40" />
        )}
        <Skeleton className="h-4 w-full max-w-[28rem] mt-1.5" />
        {variant === "list" && <Skeleton className="h-4 w-2/3 max-w-[20rem] mt-1.5" />}
      </div>
      {variant === "list" ? (
        <Card>
          <CardContent className="p-3 flex flex-col gap-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3 py-1">
                <div className="flex-1 flex flex-col gap-1.5">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-44" />
                </div>
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="px-4 py-4 flex flex-col gap-4">
            <FieldBars />
            {variant === "basics" && (
              <>
                <Separator />
                <FieldBars />
              </>
            )}
            <Separator />
            {/* Basics lists what each share is for; Period has a "Basics: x%" line under each field. */}
            <SplitBars lines={variant === "basics" ? 3 : 0} />
          </CardContent>
        </Card>
      )}
      {/* Basics' folded "How Monera reads your statement" box. */}
      {variant === "basics" && <Skeleton className="h-[4.25rem] rounded-xl" />}
      <p role="status" className="sr-only">Loading your settings…</p>
    </div>
  );
}
