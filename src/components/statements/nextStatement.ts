import { addMonths, getPeriodKey, getPeriodRange } from "@/lib/periods";

/**
 * Whether a statement is due, and the payday that decides it. One per pay
 * period, after payday: so it's due once the latest statement ends before the
 * most recent payday (`payday` is that payday), and otherwise not until the
 * next one (`payday` is the next payday). Dates are "YYYY-MM-DD".
 */
export function nextStatement(latest: string, paydayOfMonth: number, today: string): { due: boolean; payday: string } {
  const key = getPeriodKey(today, paydayOfMonth);
  const lastPayday = getPeriodRange(key, paydayOfMonth).from;
  if (latest < lastPayday) return { due: true, payday: lastPayday };
  return { due: false, payday: getPeriodRange(addMonths(key, 1), paydayOfMonth).from };
}
