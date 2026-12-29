import { describe, it, expect } from "vitest";
import { parseCSV } from "@/lib/parser";
import { isOwnName, withoutOwnBankTransfers, withoutTypedIn } from "@/lib/transfers";
import { computeBudget, findPayCandidate } from "@/lib/budget";
import { matchesPayKeyword, payKeywordFor } from "@/lib/earlyPay";
import { senderName } from "@/lib/format";
import { DEFAULT_SETTINGS } from "@/config/constants";
import type { Transaction } from "@/types";

/**
 * Money sent to Revolut from another bank is a "Topup" named "Payment from …",
 * so a salary paid straight into Revolut arrives that way. Topping up from a
 * card is a "Topup" too ("Top-up by *1234"), but that is the user's own money.
 */

const H = "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance";
const csv = (...rows: string[]) => [H, ...rows].join("\n");
const row = (type: string, at: string, name: string, amount: string, state = "COMPLETED") =>
  `${type},Current,${at},${at},${name},${amount},0.00,EUR,${state},100.00`;
const names = (txs: Transaction[]) => txs.map((t) => t.description);

describe("top-ups in a Revolut export", () => {
  it("reads a payment from another bank as money in", () => {
    const [pay] = parseCSV(csv(row("Topup", "2026-05-29 08:00:00", "Payment from Acme Ltd", "2000.00"))).transactions;
    expect(pay).toMatchObject({ type: "income", amount: 2000, category: "Uncategorized", fromBank: true });
  });

  it("reads it from the older export style too (TOPUP)", () => {
    const { transactions } = parseCSV(csv(row("TOPUP", "2026-05-29 08:00:00", "PAYMENT FROM ACME LTD", "2000.00")));
    expect(transactions).toHaveLength(1);
  });

  it("still leaves out top-ups from a card or a phone wallet", () => {
    const { transactions } = parseCSV(csv(
      row("Topup", "2026-05-01 08:00:00", "Top-up by *1234", "100.00"),
      row("Topup", "2026-05-02 08:00:00", "Apple Pay top-up by *1234", "100.00"),
      row("Topup", "2026-05-03 08:00:00", "Google Pay deposit by *1234", "100.00"),
    ));
    expect(transactions).toEqual([]);
  });

  it("leaves out one that was reverted", () => {
    expect(parseCSV(csv(row("Topup", "2026-05-29 08:00:00", "Payment from Acme Ltd", "2000.00", "REVERTED"))).transactions).toEqual([]);
  });

  it("never moves the id of a row that was read before", () => {
    // The same day, name and amount as a transfer: ids count up from the first one read.
    const transfer = row("Transfer", "2026-05-29 09:00:00", "Payment from Acme Ltd", "50.00");
    const topup = row("Topup", "2026-05-29 08:00:00", "Payment from Acme Ltd", "50.00");
    const [before] = parseCSV(csv(transfer)).transactions;
    const after = parseCSV(csv(topup, transfer)).transactions;
    expect(after).toHaveLength(2);
    expect(after.find((t) => !t.fromBank)!.id).toBe(before.id);
    expect(after.find((t) => t.fromBank)!.id).not.toBe(before.id);
  });

  it("never takes the match key of a row that was read before, in the same second", () => {
    const transfer = row("Transfer", "2026-05-29 08:00:00", "Transfer from Nikos", "20.00");
    const topup = row("Topup", "2026-05-29 08:00:00", "Payment from Acme Ltd", "2000.00");
    const [before] = parseCSV(csv(transfer)).transactions;
    const after = parseCSV(csv(topup, transfer)).transactions;
    expect(after).toHaveLength(2);
    expect(after.find((t) => !t.fromBank)!.matchKey).toBe(before.matchKey);
  });

  it("is offered as the user's pay, and counts as income once it is", () => {
    const { transactions } = parseCSV(csv(
      row("Topup", "2026-05-01 08:00:00", "Payment from Acme Ltd", "2000.00"),
      row("Card Payment", "2026-05-03 08:00:00", "Lidl", "-20.00"),
    ));
    expect(findPayCandidate(transactions)?.description).toBe("Payment from Acme Ltd");
    const budget = computeBudget(transactions, { ...DEFAULT_SETTINGS, salaryKeywords: ["acme"] }, "2026-05");
    expect(budget.summary.income).toBe(2000);
    expect(budget.salaryFromStatement).toBe(true);
  });
});

describe("who sent it", () => {
  it.each([
    ["Payment from Acme Ltd", "Acme Ltd"],
    ["PAYMENT FROM ACME LTD", "Acme Ltd"],
    ["Transfer from Nikos Petrou", "Nikos Petrou"],
    ["Pagamento da Acme Srl", "Acme Srl"],
    ["Transferencia de Ana", "Ana"],
    ["Salary ACME Ltd", "Salary ACME Ltd"],
    ["Payment from ", "Payment from"],
  ])("%s → %s", (description, sender) => expect(senderName(description)).toBe(sender));

  it("a pay keyword never comes down to the wording every sender shares", () => {
    for (const wording of ["Payment from", "Pagamento da", "Pago de", "Płatność od", "Transferencia de"]) {
      const keyword = payKeywordFor(`${wording} 44213378`);
      expect(matchesPayKeyword({ description: `${wording} Someone Else` }, [keyword])).toBe(false);
    }
  });
});

describe("isOwnName", () => {
  it.each([
    ["Payment from ALEX EXAMPLE", "Alex Example"],
    ["Payment from Example Alex", "Alex Example"],
    ["Payment from Alexander Example", "Alex Example"],
    ["Payment from Mr Alex John Example", "Alex Example"],
    ["Payment from Alex Example", "Alex John Example"],
    ["Payment from JOSE NUNEZ", "José Núñez"],
    ["Pagamento da ALEX EXAMPLE", "Alex Example"],
  ])("%s is %s", (description, name) => expect(isOwnName(description, name)).toBe(true));

  it.each([
    ["Payment from Maria Example", "Alex Example"],
    ["Payment from Alex Other", "Alex Example"],
    ["Payment from Example Ltd", "Alex Example"],
    ["Payment from Acme Ltd", "Alex Example"],
    // One word can't tell a person from anyone else sharing it.
    ["Payment from Alex Other", "Alex"],
    ["Payment from Acme Ltd", ""],
    ["Payment from Acme Ltd", undefined],
  ])("%s isn't %s", (description, name) => expect(isOwnName(description, name)).toBe(false));
});

let seq = 0;
const tx = (t: Partial<Transaction>): Transaction => ({
  id: `t${seq++}`, date: "2026-05-29", description: "Payment from Acme Ltd", amount: 2000, type: "income", currency: "EUR",
  category: "Uncategorized", source: "statement", categorySource: "auto", excluded: false, fromBank: true, ...t,
});

describe("withoutOwnBankTransfers", () => {
  it("leaves out the user's own money sent from another bank, and nothing else", () => {
    const kept = withoutOwnBankTransfers([
      tx({ description: "Payment from Alex Example" }),
      tx({ description: "Payment from Acme Ltd" }),
      // Between Revolut accounts: read before, so it goes on counting as it did.
      tx({ description: "Transfer from Alex Example", fromBank: undefined }),
    ], "Alex Example");
    expect(names(kept)).toEqual(["Payment from Acme Ltd", "Transfer from Alex Example"]);
  });
});

describe("withoutTypedIn", () => {
  const typed = (t: Partial<Transaction> = {}) => tx({ description: "Salary", source: "manual", categorySource: "manual", fromBank: undefined, ...t });

  it("drops a bank payment the user already typed in, so it isn't counted twice", () => {
    expect(names(withoutTypedIn([typed({ date: "2026-05-30" }), tx({})]))).toEqual(["Salary"]);
  });

  it("matches one entry with one payment", () => {
    expect(withoutTypedIn([typed(), tx({}), tx({ date: "2026-05-30" })])).toHaveLength(2);
  });

  it("keeps one with another amount, another currency or a date too far off", () => {
    const all = [typed(), tx({ amount: 1999 }), tx({ currency: "GBP" }), tx({ date: "2026-05-25" })];
    expect(withoutTypedIn(all)).toHaveLength(4);
  });

  it("never drops a row that was read before, or for a typed-in expense", () => {
    expect(withoutTypedIn([typed(), tx({ fromBank: undefined })])).toHaveLength(2);
    expect(withoutTypedIn([typed({ type: "expense" }), tx({})])).toHaveLength(2);
  });
});
