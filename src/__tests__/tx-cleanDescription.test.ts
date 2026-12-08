import { describe, it, expect } from "vitest";
import { cleanDescription, matchingKey } from "@/lib/format";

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

  it("write small joining words in lower case, except first", () => {
    expect(cleanDescription("BANK OF CYPRUS")).toBe("Bank of Cyprus");
    expect(cleanDescription("CAFE DE LA PAIX")).toBe("Cafe de la Paix");
    expect(cleanDescription("THE BODY SHOP")).toBe("The Body Shop");
    expect(cleanDescription("MARKS AND SPENCER")).toBe("Marks and Spencer");
    expect(cleanDescription("Payment to THE OLD MILL")).toBe("Payment to The Old Mill");
  });

  it("read two-letter words in title case unless they're abbreviations", () => {
    expect(cleanDescription("MR J SMITH")).toBe("Mr J Smith");
    expect(cleanDescription("DR MARIA IOANNOU")).toBe("Dr Maria Ioannou");
    expect(cleanDescription("AMAZON UK")).toBe("Amazon UK");
    expect(cleanDescription("BAYER AG")).toBe("Bayer AG");
    expect(cleanDescription("BANK OF CYPRUS PLC")).toBe("Bank of Cyprus PLC");
  });

  it("keep letters with no vowel, which are abbreviations, as written", () => {
    expect(cleanDescription("DHL EXPRESS")).toBe("DHL Express");
    expect(cleanDescription("BP STATION LIMASSOL")).toBe("BP Station Limassol");
    expect(cleanDescription("TK MAXX")).toBe("TK Maxx");
    expect(cleanDescription("JCC PAYMENT SYSTEMS LTD")).toBe("JCC Payment Systems Ltd");
  });

  it("leave a run with only one word of two letters or more as written", () => {
    expect(cleanDescription("A ACME")).toBe("A ACME");
    expect(cleanDescription("Card J SMITH")).toBe("Card J SMITH");
  });

  it("change only letter case", () => {
    for (const raw of ["Transfer to ANDREAS NEOPHITOU", "ΑΝΔΡΕΑΣ ΝΕΟΦΥΤΟΥ", "Wolt • Order", "BANK OF CYPRUS", "MR J SMITH"]) {
      expect(cleanDescription(raw).toLowerCase()).toBe(raw.replace(/•/g, "").replace(/\s+/g, " ").trim().toLowerCase());
    }
  });
});

// cleanDescription as it was when rules last matched on it (HEAD ae38906), copied
// here so matchingKey can be checked against it for ever.
const OLD_KEEP_CAPS = new Set(["ATM", "BNP", "EUR", "GBP", "HSBC", "IBAN", "ING", "SEPA", "UAB", "USD"]);
function oldCleanDescription(description: string): string {
  return description.replace(/•/g, "").replace(/\s+/g, " ").trim().replace(/(?<!\p{L})\p{Lu}{2,}(?:\s+\p{Lu}{2,})+(?!\p{L})/gu, (run) =>
    run.replace(/\p{Lu}+/gu, (word) => (word.length < 3 || OLD_KEEP_CAPS.has(word) ? word : word[0] + word.slice(1).toLowerCase()))
  );
}

describe("the text rules match on", () => {
  const samples = [
    "", "   ", "•", "Wolt • Order", "  Tesco   Stores  ", "Transfer to ANDREAS NEOPHITOU", "RAFAELA CHRYSOSTOMOU",
    "ΑΝΔΡΕΑΣ ΝΕΟΦΥΤΟΥ", "ΚΑΦΕ ΟΔΟΣ", "ΟΔΟΣ.ΑΘΗΝΑ ΚΑΦΕ", "ΑΒΓ ΟΔΟΣ'Α", "ΑΒΓ ΟΔΟΣ.Α", "ΣΟΦΙΑ ΣΑΣ", "ΑΣ ΣΣ ΣΑΣ.Σ",
    "Salary ACME Ltd", "KFC", "UAB PAYSERA LT", "To EUR Savings", "BANK OF CYPRUS", "CAFE DE LA PAIX", "MR J SMITH",
    "AMZN MKTP US*2K3", "DHL EXPRESS", "Netflix.com", "Apple Pay TOP-UP", "İSTANBUL KEBAP", "STRASSE GROSS ẞ",
    "Ölçek ÇAY EVİ", "MCDONALD'S LIMASSOL", "Spotify P1F2", "TRANSFER\tTO\nBOB JONES", "ÆBLE ØSTER", "Cafe 24 HOURS",
  ];

  it("is exactly the old cleanDescription in lower case, for every sample", () => {
    for (const s of samples) expect(matchingKey(s)).toBe(oldCleanDescription(s).toLowerCase());
  });

  it("is exactly the old cleanDescription in lower case, for many generated names", () => {
    const parts = ["ΟΔΟΣ", "Σ", "ΑΣ", "ΚΑΦΕ", "BANK", "OF", "CYPRUS", "MR", "J", "of", "Tesco", "•", ".", "'", "-", " ", "  ", "ΣΑΣ", "UK", "ATM", "ı", "İ", "ß", "Ω", "1"];
    let seed = 7;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);
    for (let i = 0; i < 5000; i++) {
      const n = 1 + (next() % 6);
      const s = Array.from({ length: n }, () => parts[next() % parts.length]).join(next() % 2 ? " " : "");
      expect(matchingKey(s)).toBe(oldCleanDescription(s).toLowerCase());
    }
  });

  it("doesn't follow how names are shown", () => {
    expect(matchingKey("BANK OF CYPRUS")).toBe("bank of cyprus");
    expect(matchingKey("Wolt • Order")).toBe("wolt order");
  });
});

describe("country and state codes with a Y", () => {
  it("keep their capitals", async () => {
    const { cleanDescription, matchingKey } = await import("@/lib/format");
    expect(cleanDescription("WOLT LIMASSOL CY")).toBe("Wolt Limassol CY");
    expect(cleanDescription("JOES PIZZA NEW YORK NY")).toBe("Joes Pizza New York NY");
    // A word that happens to be two letters with a Y is still a word.
    expect(cleanDescription("BAKED BY MARIA")).toBe("Baked By Maria");
    // Matching is untouched by display casing.
    expect(matchingKey("WOLT LIMASSOL CY")).toBe("wolt limassol cy");
  });
});
