import type { Ref } from "react";
import { AlertCircle, CheckCircle, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { UploadStatus } from "../useStatementUpload";

/** How adding or removing a statement went; sits by the drop zone. */
export function StatusCard({ status, statusRef }: { status: Exclude<UploadStatus, { kind: "idle" }>; statusRef: Ref<HTMLParagraphElement> }) {
  return (
    <Card className={cn(status.kind === "error" && "border-destructive/50")}>
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          {status.kind === "success" ? (
            <CheckCircle size={18} className="text-foreground shrink-0 mt-0.5" aria-hidden />
          ) : status.kind === "error" ? (
            <AlertCircle size={18} className="text-destructive shrink-0 mt-0.5" aria-hidden />
          ) : (
            <Loader2 size={16} className="motion-safe:animate-spin text-primary shrink-0 mt-0.5" aria-hidden />
          )}
          <p ref={statusRef} tabIndex={-1} className="text-sm text-foreground focus-visible:outline-none" role={status.kind === "error" ? "alert" : "status"}>{status.message}</p>
        </div>
      </CardContent>
    </Card>
  );
}
