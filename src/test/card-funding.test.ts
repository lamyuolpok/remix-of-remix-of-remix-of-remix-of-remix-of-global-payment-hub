import { describe, expect, it } from "vitest";
import { cardFunds, fundedWallets } from "@/lib/cards";
import { walletBalances } from "@/lib/payments";

const topup = { card_id: "card-a", direction: "topup", amount: 40, currency: "USD" };
const pullout = { ...topup, direction: "pullout", amount: 15 };

describe("card funding", () => {
  it("moves a top up from wallet to the selected card", () => {
    expect(fundedWallets([["USD", 100]], [topup])).toEqual([["USD", 60]]);
    expect(cardFunds("card-a", [topup], [], "USD")).toBe(40);
    expect(cardFunds("card-b", [topup], [], "USD")).toBe(0);
  });
  it("pulls funds out of the card back into the same-currency wallet", () => {
    expect(fundedWallets([["USD", 100], ["KES", 500]], [topup, pullout])).toEqual([["USD", 75], ["KES", 500]]);
    expect(cardFunds("card-a", [topup, pullout], [], "USD")).toBe(25);
  });
  it("deducts card purchases from available funding", () => {
    expect(cardFunds("card-a", [topup, pullout], [{ kind: "payout", amount: 5, currency: "USD" }], "USD")).toBe(20);
  });
  it("does not deduct a funded card purchase twice from the wallet", () => {
    const wallet = walletBalances([{ kind: "payin", amount: 100, currency: "USD" }, { kind: "payout", amount: 5, currency: "USD", card_id: "card-a" }], ["USD"]);
    expect(fundedWallets(wallet, [topup])).toEqual([["USD", 60]]);
  });
});