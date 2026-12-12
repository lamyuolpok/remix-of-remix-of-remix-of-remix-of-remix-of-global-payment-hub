import { describe, expect, it } from "vitest";
import { canMoveMoneyOut } from "@/lib/payments";

describe("payout / withdraw rule", () => {
  it("blocks unverified and pending accounts", () => {
    expect(canMoveMoneyOut("unverified")).toBe(false);
    expect(canMoveMoneyOut("pending")).toBe(false);
  });
  it("allows verified accounts", () => {
    expect(canMoveMoneyOut("verified")).toBe(true);
  });
});

import { filterTransactions, transactionsCsv, walletBalances } from "@/lib/payments";

const row = (o: Partial<Parameters<typeof transactionsCsv>[0][number]>) => ({ id: "1", kind: "payin", method: "Card", amount: 10, currency: "KES", counterparty: null, status: "successful", reference: "r", created_at: "2026-12-10T12:00:00", ...o });

describe("wallets", () => {
  it("shows an added wallet at zero and keeps balances from transactions", () => {
    expect(walletBalances([{ kind: "payin", amount: 4500, currency: "KES" }, { kind: "payout", amount: 500, currency: "KES" }], ["USD"])).toEqual([["USD", 0], ["KES", 4000]]);
  });
});

describe("transaction filters", () => {
  const rows = [row({ id: "a" }), row({ id: "b", kind: "payout", status: "failed", created_at: "2026-12-05T12:00:00" })];
  it("filters by type, status and date range (inclusive)", () => {
    expect(filterTransactions(rows, { type: "payout" }).map((r) => r.id)).toEqual(["b"]);
    expect(filterTransactions(rows, { status: "successful" }).map((r) => r.id)).toEqual(["a"]);
    expect(filterTransactions(rows, { from: "2026-12-06" }).map((r) => r.id)).toEqual(["a"]);
    expect(filterTransactions(rows, { from: "2026-12-05", to: "2026-12-05" }).map((r) => r.id)).toEqual(["b"]);
    expect(filterTransactions(rows, { type: "all", status: "" })).toHaveLength(2);
  });
  it("exports one line per transaction and neutralises formula cells", () => {
    const csv = transactionsCsv([row({ counterparty: "+254712345678" }), row({ counterparty: 'Doe, "J"' })]).split("\r\n");
    expect(csv).toHaveLength(3);
    expect(csv[1]).toContain("'+254712345678");
    expect(csv[2]).toContain('"Doe, ""J"""');
  });
});

import { totalIn } from "@/lib/payments";

describe("overview balance", () => {
  it("shows all wallets as one total converted to the chosen currency", () => {
    const wallets: [string, number][] = [["USD", 100], ["KES", 12900]];
    expect(totalIn(wallets, "USD")).toBeCloseTo(200);
    expect(totalIn(wallets, "KES")).toBeCloseTo(25800);
  });
});

import { settlement } from "@/lib/payments";

describe("deposit and withdrawal timing", () => {
  it("completes every deposit immediately", () => {
    expect(settlement("payin", "Bank transfer")).toEqual({ status: "successful", eta: "Immediately" });
    expect(settlement("payin", "Card")).toEqual({ status: "successful", eta: "Immediately" });
  });
  it("pays mobile money withdrawals immediately", () => {
    expect(settlement("withdraw", "M-Pesa")).toEqual({ status: "successful", eta: "Immediately" });
  });
  it("leaves bank withdrawals with the bank for 1-3 working days", () => {
    expect(settlement("withdraw", "Bank transfer")).toEqual({ status: "with bank", eta: "1\u20133 working days" });
  });
  it("says other methods depend on the provider", () => {
    expect(settlement("withdraw", "Card").eta).toBe("Depends on the provider");
  });
});

import { utilitiesFor } from "@/lib/payments";
describe("utilitiesFor", () => {
  it("lists providers of a country, optionally by type", () => {
    expect(utilitiesFor("KE", "Electricity").map((u) => u.provider)).toEqual(["KPLC Prepaid", "KPLC Postpaid"]);
    expect(utilitiesFor("RW").some((u) => u.provider === "KPLC Prepaid")).toBe(false);
    expect(utilitiesFor("XX")).toEqual([]);
  });
});

import { mergePriceList, utilityPriceList, UTILITY_TYPES } from "@/lib/payments";
describe("utility price lists", () => {
  it.each(UTILITY_TYPES)("opens only %s prices", (type) => {
    const rows = UTILITY_TYPES.map((t) => ({ type: t, provider: "Provider", face: 100, price: 105, custom: true }));
    expect(utilityPriceList(rows, type)).toEqual([{ type, provider: "Provider", face: 100, price: 105, custom: true }]);
  });
  it("keeps each provider's prices separate", () => {
    const rows = mergePriceList("KE", [{ id: "w", utility_type: "Water", network: "Nairobi Water", face_value: 100, price: 110 }]);
    expect(utilityPriceList(rows, "Water", "Nairobi Water")).toEqual([{ id: "w", type: "Water", provider: "Nairobi Water", face: 100, price: 110, custom: true }]);
    expect(utilityPriceList(rows, "Water", "Other Water")).toEqual([]);
  });
});
describe("mergePriceList", () => {
  it("lets a business price replace the standard one", () => {
    const rows = mergePriceList("KE", [{ id: "x", utility_type: "Airtime", network: "Safaricom", face_value: 100, price: 105 }]);
    const saf100 = rows.filter((r) => r.provider === "Safaricom" && r.face === 100);
    expect(saf100).toEqual([{ type: "Airtime", provider: "Safaricom", face: 100, price: 105, custom: true, id: "x" }]);
    expect(rows.find((r) => r.provider === "Safaricom" && r.face === 50)?.price).toBe(50);
  });
});

import { cardBackground } from "@/lib/cards";
describe("cardBackground", () => {
  it("uses upload, then colour, then template", () => {
    expect(cardBackground({ template: "lime", color: "#111111", bg_image: "https://x/a.png" })).toContain("url(\"https://x/a.png\")");
    expect(cardBackground({ template: "lime", color: "#111111" })).toBe("#111111");
    expect(cardBackground({ template: "lime" })).toContain("#a3e635");
    expect(cardBackground({ template: "nope" })).toContain("#3b2f9e");
  });
});

import { linkMethods, unlockedFiles, ALL_METHODS } from "@/lib/payments";
describe("payment link methods", () => {
  it("offers only the owner's chosen methods", () => {
    expect(linkMethods(["M-Pesa", "Card"])).toEqual(["M-Pesa", "Card"]);
  });
  it("offers every method when the owner picked none", () => {
    expect(linkMethods([])).toEqual(ALL_METHODS);
  });
});
describe("paid content", () => {
  const items = [
    { id: "f", parent_id: null, kind: "folder" }, { id: "a", parent_id: "f", kind: "file" },
    { id: "s", parent_id: "f", kind: "folder" }, { id: "b", parent_id: "s", kind: "file" }, { id: "c", parent_id: null, kind: "file" },
  ];
  it("unlocks every file inside a paid folder, including sub-folders", () => {
    expect(unlockedFiles(items, "f").map((i) => i.id)).toEqual(["a", "b"]);
  });
  it("unlocks only the paid file", () => {
    expect(unlockedFiles(items, "c").map((i) => i.id)).toEqual(["c"]);
  });
});
