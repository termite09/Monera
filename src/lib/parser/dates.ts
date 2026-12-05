export type DateOrder = "day-first" | "month-first";

/**
 * Whether a file writes dates day-first (10/06/2024) or month-first
 * (06/10/2024), decided once for the whole file: month-first only when some
 * date can only be read that way (06/30/2024). Otherwise day-first, as most
 * European banks write them. Mixing the two readings row by row would put
 * 06/05 in June and 06/30 in June too.
 */
export function detectDateOrder(dates: string[]): DateOrder {
  for (const d of dates) {
    const m = d.match(/^(\d{2})[/-](\d{2})[/-](\d{4})/);
    if (m && Number(m[1]) > 12) return "day-first";
    if (m && Number(m[2]) > 12) return "month-first";
  }
  return "day-first";
}

function validDate(year: number, month: number, day: number): boolean {
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() + 1 === month && d.getDate() === day;
}

/**
 * A statement date as "YYYY-MM-DD", or null. Accepts ISO ("2024-06-10 14:02:11"),
 * European ("10/06/2024", "10-06-2024") and, when the European reading is
 * impossible, US ("06/30/2024") formats.
 */
export function parseStatementDate(dateStr: string, order: DateOrder = "day-first"): string | null {
  if (!dateStr) return null;

  const iso = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  if (order === "month-first") {
    const us = dateStr.match(/^(\d{2})[/-](\d{2})[/-](\d{4})/);
    return us && validDate(Number(us[3]), Number(us[1]), Number(us[2])) ? `${us[3]}-${us[1]}-${us[2]}` : null;
  }

  const eu = dateStr.match(/^(\d{2})[/-](\d{2})[/-](\d{4})/);
  if (eu && validDate(Number(eu[3]), Number(eu[2]), Number(eu[1]))) {
    return `${eu[3]}-${eu[2]}-${eu[1]}`;
  }

  const us = dateStr.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (us && validDate(Number(us[3]), Number(us[1]), Number(us[2]))) {
    return `${us[3]}-${us[1]}-${us[2]}`;
  }

  return null;
}
