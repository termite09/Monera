import { Transaction } from "@/types";
import { MS_PER_DAY } from "@/lib/periods";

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

/** A name's words, compared without case, accents or punctuation; initials are left out. */
const nameWords = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 1);

/** "Alex" and "Alexander" are the same first name; a word of one or two letters must match in full. */
const sameNameWord = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)));

/**
 * Whether a payment is from the user: both their first and last name (as Google
 * has them) are in it, in any order. With only one name known, nobody can be
 * told apart, so nothing matches.
 */
export function isOwnName(description: string, name: string | null | undefined): boolean {
  const own = nameWords(name ?? "");
  if (own.length < 2) return false;
  const sender = nameWords(description);
  return [own[0], own[own.length - 1]].every((w) => sender.some((s) => sameNameWord(s, w)));
}

/**
 * Leaves out the user's own money sent from their account at another bank: it
 * isn't income. Only payments from another bank, which were never read before;
 * other transfers in their name go on being theirs to leave out.
 */
export function withoutOwnBankTransfers(transactions: Transaction[], name: string | null | undefined): Transaction[] {
  return transactions.filter((t) => !t.fromBank || !isOwnName(t.description, name));
}

const TYPED_IN_DAYS = 3;

/**
 * Leaves out a payment from another bank the user already typed in themselves
 * (the same amount, within a few days): before Monera read these, typing it in
 * was the only way to count it, and both would count it twice. Each entry
 * stands for one payment.
 */
export function withoutTypedIn(transactions: Transaction[]): Transaction[] {
  const typed = transactions.filter((t) => t.source === "manual" && t.type === "income");
  if (typed.length === 0) return transactions;
  const used = new Set<Transaction>();
  return transactions.filter((t) => {
    if (!t.fromBank) return true;
    const entry = typed.find((e) =>
      !used.has(e) && e.currency === t.currency && Math.round(e.amount * 100) === Math.round(t.amount * 100) &&
      Math.abs(Date.parse(e.date) - Date.parse(t.date)) <= TYPED_IN_DAYS * MS_PER_DAY
    );
    if (entry) used.add(entry);
    return !entry;
  });
}
