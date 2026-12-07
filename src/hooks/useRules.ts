import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CategoryRule } from "@/types";
import { DriveStructure, readAppFile, writeAppFile } from "@/lib/google/folders";
import { applyRuleChange } from "@/lib/ruleChanges";
import { DriveAuthError } from "@/lib/errors";
import { notifySaveFailed, refuseSaveSignedOut } from "@/lib/notify";
import { useWriteQueue } from "@/hooks/useWriteQueue";

// Legacy format: old saves wrote a bare CategoryRule[] and seeded built-in
// defaults; this keyword marked a list the user had customized. Uncustomized
// legacy lists were the old seeded defaults, which are no longer used.
const LEGACY_MARKER = "to eur savings";

type StoredRulesFile = { v: 1; customized: boolean; rules: CategoryRule[] };

const NO_RULES: CategoryRule[] = [];

/** The rules in a saved file, whichever format it was written in. */
function rulesIn(raw: StoredRulesFile | CategoryRule[] | null): CategoryRule[] {
  if (Array.isArray(raw)) return raw.some((r) => r.keyword === LEGACY_MARKER) ? raw : NO_RULES;
  return raw?.v === 1 && raw.customized ? raw.rules : NO_RULES;
}

export function useRules(accessToken: string | undefined, structure: DriveStructure | null) {
  const qc = useQueryClient();
  const fileId = structure?.fileIds.categoryRules;
  const queryKey = useMemo(() => ["rules", fileId ?? "none"], [fileId]);

  const { afterSaves, save } = useWriteQueue<CategoryRule[]>(queryKey);

  const query = useQuery({
    queryKey,
    queryFn: () =>
      afterSaves(async () => rulesIn(await readAppFile<StoredRulesFile | CategoryRule[]>(accessToken as string, fileId as string))),
    enabled: !!accessToken && !!fileId,
    // Small file, so re-read on coming back to the app: picks up another device's changes.
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: (count, err) => !(err instanceof DriveAuthError) && count < 1,
  });

  /**
   * Saves an edit of the list (from `before` to `next`): Drive's latest copy is
   * read first and only this edit is applied to it, so rules changed on another
   * device meanwhile are kept. Resolves with the rules as saved.
   */
  const updateRules = useCallback(
    (next: CategoryRule[], before: CategoryRule[]): Promise<CategoryRule[]> => {
      // Without a token nothing can be written: refuse, never report "Saved".
      if (!accessToken || !fileId) return refuseSaveSignedOut();
      // Saving before the real rules have loaded would replace them, so refuse instead.
      if (!qc.getQueryData(queryKey)) {
        notifySaveFailed();
        return Promise.reject(new Error("Rules haven't loaded yet"));
      }
      let saved = next;
      return save(
        // Applied to the copy on screen, so if an earlier edit fails the screen
        // can be rebuilt with this edit alone.
        (current) => applyRuleChange(current, before, next),
        async () => {
          const latest = rulesIn(await readAppFile<StoredRulesFile | CategoryRule[]>(accessToken, fileId));
          saved = applyRuleChange(latest, before, next);
          await writeAppFile(accessToken, fileId, { v: 1, customized: true, rules: saved } satisfies StoredRulesFile);
          return saved;
        }
      ).then(() => saved);
    },
    [accessToken, fileId, qc, queryKey, save]
  );

  // Loaded means read from Drive; a failed read is an error, not "no rules".
  const rulesLoaded = query.data !== undefined;
  return {
    rules: query.data ?? NO_RULES,
    updateRules,
    rulesLoaded,
    rulesFailed: !rulesLoaded && query.isError && !(query.error instanceof DriveAuthError),
    refetchRules: query.refetch,
    /** Drive refused the token: the app gets a fresh one and loads again. */
    needsReauth: query.error instanceof DriveAuthError,
  };
}
