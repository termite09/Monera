import type { Transaction } from "@/types";
import { cleanDescription, formatCurrency, plural } from "@/lib/format";
import { notifyUndo } from "@/lib/notify";
import { partnersStillCounted } from "@/lib/refunds";

/**
 * What the undo toast adds when rows being left out are half of a refund pair
 * whose other half still counts (which skews spending): a line saying so and
 * a button that leaves the other half out too. Undefined when there's nothing to say.
 */
export function refundPairNote(
  leaving: Transaction[],
  all: Transaction[],
  bulkExclude: (ids: string[], exclude: boolean) => Promise<void>
): { description: string; fix: { label: string; run: () => Promise<void> } } | undefined {
  const partners = partnersStillCounted(leaving, all);
  if (partners.length === 0) return undefined;
  const one = partners.length === 1 ? partners[0] : null;
  return {
    description: one
      ? `Its ${formatCurrency(one.amount)} ${one.refund ? "refund" : "purchase"} still counts.`
      : `${partners.length} matching refunds or purchases still count.`,
    fix: {
      label: one ? (one.refund ? "Leave out refund" : "Leave out purchase") : "Leave those out too",
      run: async () => {
        const ids = partners.map((p) => p.id);
        await bulkExclude(ids, true);
        notifyUndo(one ? `Left out ${cleanDescription(one.description)}` : `Left out ${plural(partners.length, "transaction")}`, () => bulkExclude(ids, false));
      },
    },
  };
}
