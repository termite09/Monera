import { describe, it, expect } from "vitest";
import { parseCSV } from "@/lib/parser";
import { readStatement } from "@/lib/statements";
import { mergeTransactions } from "@/lib/dedup";
import { countNewRows } from "@/components/statements/newRows";
import { knownRowsOf } from "@/hooks/useTransactions";

/**
 * Revolut writes an export's column names, payment types, account names and
 * states in the app's language. The rows are the same payments, so they must
 * read exactly as the English export of them does. Made-up names and amounts.
 */

const HEADERS = {
  en: "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance",
  es: "Tipo,Producto,Fecha de inicio,Fecha de finalización,Descripción,Importe,Comisión,Divisa,State,Saldo",
  it: "Tipo,Prodotto,Data di inizio,Data di completamento,Descrizione,Importo,Costo,Valuta,State,Saldo",
  pl: "Rodzaj,Produkt,Data rozpoczęcia,Data zrealizowania,Opis,Kwota,Opłata,Waluta,State,Saldo",
};
const WORDS = {
  en: { card: "Card Payment", topup: "Topup", from: "Payment from", main: "Current", done: "COMPLETED" },
  es: { card: "Pago con tarjeta", topup: "Recargas", from: "Pago de", main: "Actual", done: "COMPLETADO" },
  it: { card: "Pagamento", topup: "Ricarica", from: "Pagamento da", main: "Attuale", done: "COMPLETATO" },
  pl: { card: "Płatność kartą", topup: "Zasilenie", from: "Płatność od", main: "Bieżące", done: "ZAKOŃCZONO" },
};
type Lang = keyof typeof WORDS;

/** One shop, one fee, pay from another bank and a card top-up, as an export in `lang`. */
const statement = (lang: Lang) => {
  const w = WORDS[lang];
  return [
    HEADERS[lang],
    `${w.topup},${w.main},2026-05-01 08:00:00,2026-05-01 08:00:01,${w.from} Acme Ltd,2000.00,0.00,EUR,${w.done},2100.00`,
    `${w.card},${w.main},2026-05-03 10:00:00,2026-05-04 09:00:00,"Corner ""Grocer"", Centre",-20.00,0.50,EUR,${w.done},2079.50`,
    `${w.topup},${w.main},2026-05-05 08:00:00,2026-05-05 08:00:01,Top-up by *1234,50.00,0.00,EUR,${w.done},2129.50`,
  ].join("\n");
};
const figures = (csv: string) => {
  const { transactions, coverage, errors } = parseCSV(csv);
  return {
    rows: transactions.map((t) => ({ date: t.date, amount: t.amount, type: t.type, matchKey: t.matchKey, fromBank: t.fromBank })),
    coverage, errors,
  };
};

describe.each(["es", "it", "pl"] as const)("a Revolut export in %s", (lang) => {
  it("reads as the English one does: rows, days covered and balances", () => {
    expect(figures(statement(lang))).toEqual(figures(statement("en")));
    expect(figures(statement(lang)).rows).toHaveLength(2);
  });

  it("keeps names with commas and quotes in one piece", () => {
    const shop = parseCSV(statement(lang)).transactions.find((t) => t.type === "expense");
    expect(shop?.description).toBe("Corner Grocer, Centre");
  });

  it("counts each payment once beside an English export of the same days", () => {
    const both = [...parseCSV(statement("en")).transactions, ...parseCSV(statement(lang)).transactions];
    expect(mergeTransactions(both, [])).toHaveLength(2);
    expect(countNewRows(statement(lang), knownRowsOf(parseCSV(statement("en")).transactions), "EUR").fresh).toBe(0);
  });
});

describe("payment types and states in other languages", () => {
  const es = (...rows: string[]) => parseCSV([HEADERS.es, ...rows].join("\n"));

  it("a card refund, cash and a transfer keep their meaning", () => {
    const { transactions, errors } = es(
      "Reembolso de tarjeta,Actual,2026-05-03 10:00:00,2026-05-03 10:00:01,Tienda,15.00,0.00,EUR,COMPLETADO,100.00",
      "Cajero,Actual,2026-05-04 10:00:00,2026-05-04 10:00:01,Cajero Centro,-40.00,0.00,EUR,COMPLETADO,60.00",
      "Transferir,Actual,2026-05-05 10:00:00,2026-05-05 10:00:01,Transferencia de Ana,8.00,0.00,EUR,COMPLETADO,68.00",
    );
    expect(errors).toEqual([]);
    expect(transactions.map((t) => [t.type, t.amount, !!t.refund])).toEqual([["income", 15, true], ["expense", 40, false], ["income", 8, false]]);
  });

  it("a payment that was reverted never counts", () => {
    const { transactions, cancelled } = parseCSV(`${HEADERS.pl}\nPłatność kartą,Bieżące,2026-05-03 10:00:00,,Kino,-30.00,0.00,PLN,COFNIĘTO,`);
    expect(transactions).toEqual([]);
    expect(cancelled).toHaveLength(1);
  });

  it("money exchanged to another currency is listed apart, not as spending", () => {
    const { transactions, exchanges } = parseCSV(`${HEADERS.pl}\nWymiana,Bieżące,2026-05-03 10:00:00,2026-05-03 10:00:00,Wymieniono na EUR,-100.00,0.00,PLN,ZAKOŃCZONO,10.00`);
    expect(transactions).toEqual([]);
    expect(exchanges).toMatchObject([{ amount: 100, currency: "PLN" }]);
  });

  it("a type, state or top-up it doesn't know is reported, never guessed", () => {
    const { transactions, errors } = es(
      "Algo nuevo,Actual,2026-05-03 10:00:00,2026-05-03 10:00:01,Tienda,-15.00,0.00,EUR,COMPLETADO,100.00",
      "Pago con tarjeta,Actual,2026-05-04 10:00:00,,Tienda,-15.00,0.00,EUR,OTRO ESTADO,",
      "Recargas,Actual,2026-05-05 10:00:00,2026-05-05 10:00:01,Otra cosa,15.00,0.00,EUR,COMPLETADO,115.00",
    );
    expect(transactions).toEqual([]);
    expect(errors).toHaveLength(3);
  });
});

describe("a Revolut export in a language Monera can't read", () => {
  const nl = [
    "Soort,Rekening,Begonnen op,Voltooid op,Omschrijving,Bedrag,Kosten,Munt,Staat,Stand",
    "Kaartbetaling,Huidig,2026-05-03 10:00:00,2026-05-04 09:00:00,Winkel,-20.00,0.00,EUR,VOLTOOID,80.00",
  ].join("\n");

  it("says to export it in English, instead of doubting it's a statement", async () => {
    await expect(readStatement(new File([nl], "nl.csv"))).rejects.toThrow("This Revolut statement is in a language Monera can't read yet. Set the Revolut app to English, export it again and add that file.");
  });

  it("still says so plainly when a file isn't a statement at all", async () => {
    const other = "Name,Phone,City,A,B,C,D,E,F,G\nAna,1,Nicosia,1,2,3,4,5,6,7";
    await expect(readStatement(new File([other], "x.csv"))).rejects.toThrow("We couldn't find any transactions in this file.");
  });
});
