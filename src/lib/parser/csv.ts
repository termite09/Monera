/** Splits one CSV line into trimmed fields, honouring quotes and RFC 4180 escaped quotes (""). */
export function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && (inQuotes || current.trim() === "")) {
      // Quoting starts only at the start of a field; a quote inside one is kept as text.
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

/** Non-blank lines of a CSV file. */
/**
 * The file's non-empty lines. A line break inside a quoted field (a note
 * written over two lines) belongs to that field, not a new row; every other
 * line splits exactly as a plain split on line breaks would, so ids built from
 * the fields don't change.
 */
export function csvLines(content: string): string[] {
  const lines: string[] = [];
  let start = 0;
  let quoted = false;
  for (let i = 0; i < content.length; i++) {
    const c = content[i];
    // A quote opens a quoted field only at the start of one; inside a field it's
    // just a character (an inch mark, a typo), so it can't swallow later rows.
    if (c === '"' && (quoted || i === start || content[i - 1] === ",")) quoted = !quoted;
    else if (c === "\n" && !quoted) {
      lines.push(content.slice(start, i));
      start = i + 1;
    }
  }
  lines.push(content.slice(start));
  return lines.filter((l) => l.trim());
}

/**
 * Parses an amount as banks write it: "-12.50", "1,234.56", "1.234,56", "12,50".
 * Whichever separator comes last is the decimal point; a lone comma followed by
 * groups of three digits ("1,234") is a thousands separator. Accountants'
 * negatives, "(12.50)" and "12.50-", are read as negative too.
 */
export function parseMoney(raw: string): number {
  const negative = isAccountingNegative(raw);
  let t = raw.replace(/[^\d.,-]/g, "");
  if (negative) t = "-" + t.replace(/-/g, "");
  if (!t || t === "-") return NaN;
  const lastComma = t.lastIndexOf(",");
  const lastDot = t.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    t = lastDot > lastComma ? t.replace(/,/g, "") : t.replace(/\./g, "").replace(",", ".");
  } else if (lastComma > -1) {
    t = /^-?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, "") : t.replace(",", ".");
  }
  return parseFloat(t);
}

/** "(12.50)" or "12.50-": a negative amount written the accountants' way. */
export function isAccountingNegative(raw: string): boolean {
  const t = raw.trim();
  return /^\(.*\d.*\)$/.test(t) || /\d\s*-$/.test(t);
}
