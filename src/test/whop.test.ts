import { describe, expect, it } from "vitest";
import { availableForCards, canChargeIn, cardBalance, cardFundingError, minorUnits, ownsWhopCard, whopCardName } from "@/lib/whop";

const card = { loaded: 40, spent: 15, canceled: false };

describe("Whop payments", () => {
  it("sends amounts in the currency's smallest unit", () => {
    expect(minorUnits(10, "USD")).toBe(1000);
    expect(minorUnits(19.99, "kes")).toBe(1999);
    expect(minorUnits(1500, "RWF")).toBe(1500);
  });
  it("only charges in currencies Whop supports", () => {
    expect(canChargeIn("USD")).toBe(true);
    expect(canChargeIn("KES")).toBe(true);
    expect(canChargeIn("UGX")).toBe(false);
  });
});

describe("real cards", () => {
  it("ties a card to the business that issued it", () => {
    const name = whopCardName("Online shopping", "uid-a");
    expect(ownsWhopCard(name, "uid-a")).toBe(true);
    expect(ownsWhopCard(name, "uid-b")).toBe(false);
    expect(ownsWhopCard("MUWONGE JONATHAN's Card", "uid-a")).toBe(false);
    expect(ownsWhopCard(name, "")).toBe(false);
  });
  it("a card holds what was loaded minus what it spent", () => {
    expect(cardBalance(card)).toBe(25);
    expect(cardBalance({ ...card, canceled: true })).toBe(0);
  });
  it("money loaded on cards is no longer available (beyond the $1 platform base), and a cancelled card releases what it did not spend", () => {
    expect(availableForCards(100, [card])).toBe(61);
    expect(availableForCards(100, [{ ...card, canceled: true }])).toBe(86);
    expect(availableForCards(10, [card])).toBe(0);
  });
  it("refuses a top up above the available balance", () => {
    expect(cardFundingError("topup", 61, card, 60)).toBe("Not enough funds in your USD balance");
    expect(cardFundingError("topup", 60, card, 60)).toBeNull();
  });
  it("refuses pulling out more than the card holds, and keeps $1 on it", () => {
    expect(cardFundingError("pullout", 26, card, 0)).toBe("Not enough funds on this card");
    expect(cardFundingError("pullout", 10, card, 0)).toBeNull();
    expect(cardFundingError("pullout", 5, { loaded: 5, spent: 0, canceled: false }, 0)).toMatch(/must stay on the card/);
  });
  it("refuses zero, negative and sub-cent amounts", () => {
    expect(cardFundingError("topup", 0, card, 60)).not.toBeNull();
    expect(cardFundingError("topup", 1.005, card, 60)).not.toBeNull();
  });
});
