/**
 * Words that say nothing about who was paid: company suffixes, payment
 * wording and web addresses. "Acme Ltd" and "Gym Ltd" aren't the same charge.
 */
const COMMON_WORDS = new Set([
  "ltd", "limited", "inc", "llc", "plc", "gmbh", "the", "and", "for", "from",
  "payment", "payments", "card", "transfer", "bill", "fee", "fees", "plan",
  "monthly", "subscription", "www", "com", "net", "org",
]);
const nameWords = (s: string) =>
  new Set((s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !COMMON_WORDS.has(w) && !/^\d+$/.test(w)));

/**
 * Whether two names could be the same charge written differently: a bill the
 * user named "Revolut Metal plan" and the statement's "Metal plan fee". True
 * when they share a distinctive word of 3+ letters (common words such as
 * "ltd" or "plan", and plain numbers, don't count). Still loose on its own,
 * so callers always pair it with the same amount.
 */
export function sameChargeName(a: string, b: string): boolean {
  return chargeNameMatcher(b)(a);
}

/**
 * sameChargeName with one side fixed: `name` is split into words once, so
 * checking it against many names (a refund against its candidate purchases)
 * doesn't redo that work each time.
 */
export function chargeNameMatcher(name: string): (other: string) => boolean {
  const words = [...nameWords(name)];
  if (words.length === 0) return () => false;
  return (other) => {
    const otherWords = nameWords(other);
    return words.some((w) => otherWords.has(w));
  };
}
