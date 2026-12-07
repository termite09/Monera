import { Transaction } from "@/types";

interface TransferKeywords {
  /** Descriptions identifying transfers between the user's own accounts. */
  selfTransferKeywords?: string[];
  /** Descriptions identifying Revolut savings-vault deposits. */
  savingsVaultKeywords?: string[];
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// A word character in any alphabet. Plain \b only knows A–Z and 0–9, so it
// never matched a Greek keyword, or one ending in punctuation ("Ltd.").
const WORD = "[\\p{L}\\p{N}_]";

/**
 * One case-insensitive whole-word pattern for a keyword list, or null when the
 * list is empty. "save" finds "Save for later" but not "Savemart"; the spaces
 * in a keyword of several words match any run of spaces.
 */
export function keywordPattern(keywords: string[]): RegExp | null {
  const words = keywords.map((k) => k.trim()).filter(Boolean);
  const alternatives = words.map((w) => escapeRegex(w).replace(/\s+/g, "\\s+"));
  return words.length ? new RegExp(`(?<!${WORD})(?:${alternatives.join("|")})(?!${WORD})`, "iu") : null;
}

/**
 * Removes internal money movements that would otherwise distort totals. Driven
 * entirely by user settings (no hardcoded names) so it works for any account:
 *
 *  - Self-transfers (your own money between your own accounts) are dropped in
 *    both directions — they are neither income nor spending.
 *  - Savings-vault deposits appear twice in a Revolut export (money leaves the
 *    main account, arrives in the vault). We keep the outgoing expense (so it
 *    counts as Savings) and drop the positive mirror to avoid double counting.
 */
export function filterInternalTransfers(
  transactions: Transaction[],
  { selfTransferKeywords = [], savingsVaultKeywords = [] }: TransferKeywords
): Transaction[] {
  const self = keywordPattern(selfTransferKeywords);
  const vault = keywordPattern(savingsVaultKeywords);
  if (!self && !vault) return transactions;

  return transactions.filter((tx) => {
    if (self?.test(tx.description)) return false;
    // Money taken back out of a vault is kept: it lowers what was saved.
    if (vault && tx.type === "income" && !tx.savingsMove && vault.test(tx.description)) return false;
    return true;
  });
}
