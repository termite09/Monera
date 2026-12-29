import type { ReactNode } from "react";
import { ChevronRight, ExternalLink } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { DISCUSSIONS_URL } from "@/config/constants";
import { AppearanceRow } from "./AppearanceRow";

const ROW = "flex w-full items-center justify-between gap-3 px-4 py-3 min-h-12 text-left hover:bg-secondary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

function Text({ title, hint }: { title: string; hint?: ReactNode }) {
  return (
    <span className="min-w-0">
      <span className="block text-sm font-medium text-foreground">{title}</span>
      {hint && <span className="block text-xs text-muted-foreground mt-0.5">{hint}</span>}
    </span>
  );
}

/** Things about the app rather than the user's money: how it looks, where the data is, feedback and the guide. */
export function AppTab({ folderId, onReplayGuide }: { folderId?: string; onReplayGuide: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold tracking-[-0.01em] text-foreground">App</h2>
      <Card className="overflow-hidden">
        <CardContent className="p-0 divide-y divide-border">
          <AppearanceRow />
          {/* The privacy claim, checkable from inside the app. */}
          {folderId && (
            <a href={`https://drive.google.com/drive/folders/${folderId}`} target="_blank" rel="noopener noreferrer" className={ROW}>
              <Text title="Open my Monera folder in Drive" hint="Everything Monera saves is in it. Delete it to remove everything." />
              <ExternalLink size={16} className="shrink-0 text-muted-foreground" aria-hidden />
            </a>
          )}
          <a href={DISCUSSIONS_URL} target="_blank" rel="noopener noreferrer" className={ROW}>
            <Text title="Share feedback" hint="Public, on GitHub: leave out your own figures." />
            <ExternalLink size={16} className="shrink-0 text-muted-foreground" aria-hidden />
          </a>
          <button type="button" onClick={onReplayGuide} className={ROW}>
            <Text title="Replay app guide" />
            <ChevronRight size={16} className="shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </CardContent>
      </Card>
    </div>
  );
}
