/** An amount as a money field shows it: two decimals, or empty for none (0 means "none" in settings). */
export const moneyText = (n: number | undefined) => (n ? n.toFixed(2) : "");

/**
 * An amount typed into a money field: digits with up to two decimals, a comma
 * or a point before them. Empty is 0 (none); anything else that doesn't read
 * as an amount is NaN, so the form can say so.
 */
export function parseMoney(text: string): number {
  const t = text.trim().replace(/\s/g, "");
  if (t === "") return 0;
  const m = /^(\d+)(?:[.,](\d{0,2}))?$/.exec(t);
  return m ? parseFloat(`${m[1]}.${m[2] || "0"}`) : NaN;
}

/** The note under a money field that doesn't read as an amount. */
export const MONEY_ERROR = "Enter an amount, like 2100 or 2100.50.";
