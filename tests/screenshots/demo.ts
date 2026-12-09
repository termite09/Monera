/**
 * A made-up account for the landing-page screenshots: nobody's real data.
 * Payday on the 24th, €2,100 pay, the whole previous pay period and three weeks
 * of this one, up to Sunday 14 June 2026 (enough weeks for the weekday chart to
 * name a busiest day honestly) ("today" is Monday 15 June, see tests/e2e/support/env.ts).
 */

import type { Settings } from "@/types";
import { SETTINGS } from "../e2e/support/data";

const HEADER = "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance";

// [type, product, started "YYYY-MM-DD HH:MM", description, amount]
type Row = [string, string, string, string, number];

const ROWS: Row[] = [
  ["Transfer", "Current", "2026-04-24 08:00", "Salary Northwind Ltd", 2100],
  ["Card Payment", "Current", "2026-04-25 11:30", "Lidl", -51.2],
  ["Card Payment", "Current", "2026-04-25 21:10", "Trattoria Roma", -46],
  ["Card Payment", "Current", "2026-04-27 08:40", "Costa Coffee", -4.2],
  ["Card Payment", "Current", "2026-04-28 19:00", "Bolt", -7.9],
  ["Card Payment", "Current", "2026-04-29 18:10", "PureGym", -34.99],
  ["Card Payment", "Current", "2026-04-30 12:20", "Pharmacy Apollo", -9.8],
  ["Card Payment", "Current", "2026-05-01 20:15", "Wolt", -19.6],
  ["Card Payment", "Current", "2026-05-02 10:45", "Carrefour", -62.4],
  ["Card Payment", "Current", "2026-05-02 20:30", "Cinema City", -24],
  ["Card Payment", "Current", "2026-05-03 12:00", "Lidl", -28.3],
  ["Card Payment", "Current", "2026-05-05 08:40", "Costa Coffee", -4.2],
  ["Card Payment", "Current", "2026-05-06 17:30", "Shell", -45],
  ["Card Payment", "Current", "2026-05-07 19:40", "Bolt", -8.6],
  ["Card Payment", "Current", "2026-05-08 20:00", "Wolt", -23.1],
  ["Card Payment", "Current", "2026-05-09 11:15", "Lidl", -57.9],
  ["Card Payment", "Current", "2026-05-09 21:30", "Trattoria Roma", -52],
  ["Card Payment", "Current", "2026-05-10 13:00", "Carrefour", -31.2],
  ["Card Payment", "Current", "2026-05-12 08:40", "Costa Coffee", -4.2],
  ["Card Payment", "Current", "2026-05-13 16:20", "Zara", -39.95],
  ["Card Payment", "Current", "2026-05-14 18:50", "Bolt", -9.4],
  ["Card Payment", "Current", "2026-05-15 20:10", "Wolt", -18.7],
  ["Card Payment", "Current", "2026-05-16 10:30", "Carrefour", -66.1],
  ["Card Payment", "Current", "2026-05-16 19:45", "Cinema City", -22],
  ["Card Payment", "Current", "2026-05-17 12:10", "Lidl", -33.5],
  ["Card Payment", "Current", "2026-05-19 08:40", "Costa Coffee", -4.2],
  ["Card Payment", "Current", "2026-05-20 17:40", "Shell", -47],
  ["Card Payment", "Current", "2026-05-21 12:30", "Pharmacy Apollo", -14.3],
  ["Card Payment", "Current", "2026-05-22 20:20", "Wolt", -21.4],
  ["Card Payment", "Current", "2026-05-23 11:00", "Lidl", -54.6],
  ["Card Payment", "Current", "2026-05-23 21:15", "Trattoria Roma", -49],
  ["Transfer", "Current", "2026-05-24 08:00", "Salary Northwind Ltd", 2100],
  ["Card Payment", "Current", "2026-05-24 11:20", "Lidl", -46.3],
  ["Transfer", "Current", "2026-05-25 09:00", "To EUR Holiday", -150],
  ["Transfer", "Deposit", "2026-05-25 09:00", "To EUR Holiday", 150],
  ["Card Payment", "Current", "2026-05-26 08:40", "Costa Coffee", -4.2],
  ["Card Payment", "Current", "2026-05-27 18:10", "PureGym", -34.99],
  ["Card Payment", "Current", "2026-05-28 19:05", "Bolt", -8.4],
  ["Card Payment", "Current", "2026-05-29 20:15", "Wolt", -21.8],
  ["Card Payment", "Current", "2026-05-30 10:30", "Shell", -48],
  ["Card Payment", "Current", "2026-05-30 21:00", "Trattoria Roma", -58],
  ["Card Payment", "Current", "2026-05-31 12:00", "Carrefour", -38.75],
  ["Card Payment", "Current", "2026-06-02 09:30", "Electricity Authority", -64.2],
  ["Card Payment", "Current", "2026-06-03 08:40", "Costa Coffee", -4.2],
  ["Card Payment", "Current", "2026-06-04 17:45", "Pharmacy Apollo", -12.6],
  ["Card Payment", "Current", "2026-06-05 04:10", "Netflix", -15.99],
  ["Card Payment", "Current", "2026-06-06 11:00", "IKEA", -86.4],
  ["Card Payment", "Current", "2026-06-06 19:30", "Cinema City", -22],
  ["Card Payment", "Current", "2026-06-06 22:10", "Wolt", -27.4],
  ["Card Payment", "Current", "2026-06-07 11:15", "Lidl", -52.1],
  ["Card Payment", "Current", "2026-06-09 10:00", "Dentist Dr Kyriacou", -60],
  ["Card Payment", "Current", "2026-06-09 19:20", "Bolt", -9.1],
  ["Card Payment", "Current", "2026-06-10 07:00", "Spotify", -10.99],
  ["Card Payment", "Current", "2026-06-11 16:30", "Zara", -49.95],
  ["Card Payment", "Current", "2026-06-12 08:40", "Costa Coffee", -4.2],
  ["Card Payment", "Current", "2026-06-12 18:00", "Shell", -48],
  ["Card Payment", "Current", "2026-06-13 21:00", "Trattoria Roma", -41.5],
  ["Card Payment", "Current", "2026-06-14 12:30", "Carrefour", -44.8],
];

/** The statement as Revolut would export it, with running balances so coverage checks out. */
function statementCsv(): string {
  let current = 280.15;
  let vault = 600;
  const lines = ROWS.map(([type, product, started, description, amount]) => {
    const balance = product === "Current" ? (current = Math.round((current + amount) * 100) / 100) : (vault = Math.round((vault + amount) * 100) / 100);
    const completed = type === "Card Payment" ? `${started.slice(0, 10)} 23:59:00` : `${started}:05`;
    return `${type},${product},${started}:00,${completed},${description},${amount.toFixed(2)},0.00,EUR,COMPLETED,${balance.toFixed(2)}`;
  });
  return [HEADER, ...lines].join("\n");
}

const SETTINGS_DEMO: Settings = {
  ...SETTINGS,
  paydayOfMonth: 24,
  defaultIncome: 2100,
  defaultBudgetRule: { needs: 50, wants: 30, savings: 20 },
  salaryKeywords: ["northwind"],
  recurringPayments: [
    { id: "mobile", name: "Mobile plan", amount: 25, dayOfMonth: 5, category: "Needs" },
    { id: "car", name: "Car insurance", amount: 129, dayOfMonth: 22, category: "Needs" },
  ],
  tourPages: { dashboard: true, transactions: true, reports: true, settings: true },
};

const RULES_DEMO = {
  v: 1,
  customized: true,
  rules: ["lidl", "carrefour", "electricity", "pharmacy", "bolt", "shell", "dentist"].map((keyword) => ({ keyword, category: "Needs" })),
};

export function demoAccount() {
  return {
    settings: SETTINGS_DEMO,
    rules: RULES_DEMO,
    statements: [{ name: "account-statement_2026-04-24_2026-06-14.csv", csv: statementCsv() }],
  };
}
