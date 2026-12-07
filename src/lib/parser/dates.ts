export type DateOrder = "day-first" | "month-first";

// Day and month in either order, one or two digits, then a four- or two-digit
// year: "10/06/2024", "5/6/2024", "05.06.2024", "05-06-24". Never part of a
// longer number, so "10/06/2024" is never read as the year 20.
const DMY = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?!\d)/;

/** A two-digit year is this century's: statements are recent. */
const fullYear = (y: string) => Number(y.length === 2 ? `20${y}` : y);
const pad = (n: string) => n.padStart(2, "0");

/**
 * Whether a file writes dates day-first (10/06/2024) or month-first
 * (06/10/2024), decided once for the whole file: month-first only when some
 * date can only be read that way (06/30/2024). Otherwise day-first, as most
 * European banks write them. Mixing the two readings row by row would put
 * 06/05 in June and 06/30 in June too.
 */
export function detectDateOrder(dates: string[]): DateOrder {
  for (const d of dates) {
    const m = d.match(DMY);
    if (m && Number(m[1]) > 12) return "day-first";
    if (m && Number(m[2]) > 12) return "month-first";
  }
  return "day-first";
}

function validDate(year: number, month: number, day: number): boolean {
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() + 1 === month && d.getDate() === day;
}

function ymd(year: string, month: string, day: string): string | null {
  return validDate(fullYear(year), Number(month), Number(day)) ? `${fullYear(year)}-${pad(month)}-${pad(day)}` : null;
}

/**
 * A statement date as "YYYY-MM-DD", or null. Accepts ISO ("2024-06-10 14:02:11",
 * "2024/6/10"), European ("10/06/2024", "5-6-2024", "05.06.24") and, when the
 * European reading is impossible, US ("06/30/2024") formats. Dates that read
 * before keep reading exactly the same, so ids built from them don't change.
 */
export function parseStatementDate(dateStr: string, order: DateOrder = "day-first"): string | null {
  if (!dateStr) return null;

  const iso = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const looseIso = dateStr.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})(?!\d)/);
  if (looseIso) return ymd(looseIso[1], looseIso[2], looseIso[3]);

  const m = dateStr.match(DMY);
  if (!m) return null;
  if (order === "month-first") return ymd(m[3], m[1], m[2]);
  // Day-first, else month-first when only that reading is possible (US files use slashes).
  return ymd(m[3], m[2], m[1]) ?? (/^\d{1,2}\/\d{1,2}\//.test(dateStr) ? ymd(m[3], m[1], m[2]) : null);
}
