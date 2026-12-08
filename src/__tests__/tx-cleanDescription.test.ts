import { describe, it, expect } from "vitest";
import { cleanDescription } from "@/lib/format";

describe("names the bank writes in capitals", () => {
  it("read in title case when two or more words are in capitals", () => {
    expect(cleanDescription("Transfer to ANDREAS NEOPHITOU")).toBe("Transfer to Andreas Neophitou");
    expect(cleanDescription("RAFAELA CHRYSOSTOMOU")).toBe("Rafaela Chrysostomou");
    expect(cleanDescription("ΑΝΔΡΕΑΣ ΝΕΟΦΥΤΟΥ")).toBe("Ανδρεας Νεοφυτου");
  });

  it("keep a single brand, short words and abbreviations as written", () => {
    expect(cleanDescription("Salary ACME Ltd")).toBe("Salary ACME Ltd");
    expect(cleanDescription("KFC")).toBe("KFC");
    expect(cleanDescription("UAB PAYSERA LT")).toBe("UAB Paysera LT");
    expect(cleanDescription("To EUR Savings")).toBe("To EUR Savings");
  });

  it("change nothing that matching relies on", () => {
    for (const raw of ["Transfer to ANDREAS NEOPHITOU", "ΑΝΔΡΕΑΣ ΝΕΟΦΥΤΟΥ", "Wolt • Order"]) {
      expect(cleanDescription(raw).toLowerCase()).toBe(raw.replace(/•/g, "").replace(/\s+/g, " ").trim().toLowerCase());
    }
  });
});
