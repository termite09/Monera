import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** Lines of a name on the left and a field on the right, as the real cards have. */
function RowsCard({ rows, field }: { rows: number; field: string }) {
  return (
    <Card>
      <CardContent className="p-0 divide-y divide-border">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <Skeleton className="h-5 w-36" />
            <Skeleton className={`h-11 sm:h-10 ${field}`} />
          </div>
        ))}
      </CardContent>
    </Card>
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
        {variant !== "basics" && <Skeleton className="h-4 w-full max-w-[28rem] mt-1.5" />}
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
        <>
          <RowsCard rows={variant === "basics" ? 2 : 1} field="w-32" />
          <RowsCard rows={3} field="w-16" />
        </>
      )}
      <p role="status" className="sr-only">Loading your settings…</p>
    </div>
  );
}
