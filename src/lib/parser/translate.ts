import { splitCsvLine, parseMoney } from "./csv";
import { isBankPayment } from "./revolut";

/**
 * Revolut writes an export in the app's language: column names, payment types,
 * the main account's name and states. Here those words are put back into
 * English, so the one parser reads every language, and a payment in a Spanish
 * and an English export is still the same payment.
 *
 * A word not listed is never guessed: the row is reported as one Monera
 * couldn't read, which the check before saving shows.
 */

interface Language {
  /** The ten column names, in Revolut's order. */
  headers: string[];
  /** The main account ("Current"). Any other name is a savings vault, as in English. */
  main: string;
  types: Record<string, string>;
  states: Record<string, string>;
}

const ENGLISH = "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance";
/** Where each column is: Revolut keeps this order in every language. */
const COL = { type: 0, product: 1, started: 2, description: 4, amount: 5, fee: 6, currency: 7, state: 8 };

// Each language's column names, main account and settled state, and most of its
// types, are as seen in real exports. The rest are the plain words for the same
// thing: harmless if Revolut uses another, as the row is then reported.
const LANGUAGES: Language[] = [
  {
    headers: ["tipo", "producto", "fecha de inicio", "fecha de finalización", "descripción", "importe", "comisión", "divisa", "state", "saldo"],
    main: "actual",
    types: {
      "pago con tarjeta": "Card Payment", "reembolso de tarjeta": "Card Refund", "cajero": "ATM", "transferir": "Transfer", "recargas": "Topup",
      "transferencia": "Transfer", "recarga": "Topup", "cambio": "Exchange", "cargo": "Charge", "comisión": "Charge", "intereses": "Interest",
    },
    states: { "completado": "COMPLETED", "pendiente": "PENDING", "revertido": "REVERTED", "rechazado": "DECLINED" },
  },
  {
    headers: ["tipo", "prodotto", "data di inizio", "data di completamento", "descrizione", "importo", "costo", "valuta", "state", "saldo"],
    main: "attuale",
    types: {
      "pagamento": "Card Payment", "ricarica": "Topup",
      "pagamento con carta": "Card Payment", "rimborso su carta": "Card Refund", "rimborso carta": "Card Refund", "bancomat": "ATM", "prelievo": "ATM",
      "trasferimento": "Transfer", "bonifico": "Transfer", "cambio": "Exchange", "commissione": "Charge", "addebito": "Charge", "interessi": "Interest",
    },
    states: { "completato": "COMPLETED", "in sospeso": "PENDING", "in attesa": "PENDING", "annullato": "REVERTED", "stornato": "REVERTED", "rifiutato": "DECLINED" },
  },
  {
    headers: ["rodzaj", "produkt", "data rozpoczęcia", "data zrealizowania", "opis", "kwota", "opłata", "waluta", "state", "saldo"],
    main: "bieżące",
    types: {
      "płatność kartą": "Card Payment", "zasilenie": "Topup", "wymiana": "Exchange", "bankomat": "ATM",
      "zwrot na kartę": "Card Refund", "przelew": "Transfer", "opłata": "Charge", "odsetki": "Interest",
    },
    states: { "zakończono": "COMPLETED", "cofnięto": "REVERTED", "oczekujące": "PENDING", "odrzucono": "DECLINED" },
  },
];

/** A card or phone-wallet top-up: the user's own money, left out in every language. */
const CARD_TOPUP = /\*\s?\d{4}\b|top[- ]?up|apple pay|google pay/i;

const quoted = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** The same export in English, with the rows it couldn't put into English; null when it isn't in a language listed here. */
export function toEnglish(lines: string[]): { lines: string[]; errors: string[] } | null {
  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const language = LANGUAGES.find((l) => l.headers.every((h, i) => headers[i] === h));
  if (!language) return null;

  const out = [ENGLISH];
  const errors: string[] = [];
  lines.slice(1).forEach((line, n) => {
    const v = splitCsvLine(line);
    if (v.length < headers.length) return;
    const type = language.types[v[COL.type].toLowerCase()];
    const state = language.states[v[COL.state].toLowerCase()];
    // Without its state, whether it happened at all isn't known.
    if (!state) return void errors.push(`Row ${n + 1}: Could not read the state "${v[COL.state]}"`);
    if (!type) errors.push(`Row ${n + 1}: Could not read the type "${v[COL.type]}"`);
    // Pay or the user's own card? Only its wording says, and this one doesn't.
    else if (type === "Topup" && !isBankPayment(v[COL.description]) && !CARD_TOPUP.test(v[COL.description])) {
      errors.push(`Row ${n + 1}: Could not read the top-up "${v[COL.description]}"`);
    }
    // Kept even with a type it can't read: its balance still shows the days covered.
    if (type) v[COL.type] = type;
    if (v[COL.product].toLowerCase() === language.main) v[COL.product] = "Current";
    v[COL.state] = state;
    out.push(v.map(quoted).join(","));
  });
  return { lines: out, errors };
}

/**
 * A Revolut export in a language not listed above, told by its shape: ten
 * columns with two dates to the second, amounts and a currency code where
 * Revolut puts them.
 */
export function isOtherLanguage(lines: string[]): boolean {
  const row = splitCsvLine(lines[1] ?? "");
  return (
    splitCsvLine(lines[0]).length === 10 && row.length === 10 &&
    /^\d{4}-\d{2}-\d{2} \d{1,2}:\d{2}/.test(row[COL.started]) &&
    /^[A-Z]{3}$/.test(row[COL.currency]) &&
    !isNaN(parseMoney(row[COL.amount])) && !isNaN(parseMoney(row[COL.fee]))
  );
}
