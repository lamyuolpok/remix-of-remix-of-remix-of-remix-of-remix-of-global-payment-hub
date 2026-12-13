import { describe, expect, it } from "vitest";
import { prepareInsert, transferBalances } from "@/lib/db-rules";

const ctx = { verified: false, walletExists: false };

describe("record rules", () => {
  it("blocks payouts until the business is verified, pay-ins always work", () => {
    expect(prepareInsert("transactions", "u1", { kind: "payin", method: "M-Pesa", amount: 100 }, false, ctx)["user_id"]).toBe("u1");
    expect(() => prepareInsert("transactions", "u1", { kind: "payout", method: "M-Pesa", amount: 10 }, false, ctx)).toThrow();
    expect(prepareInsert("transactions", "u1", { kind: "payout", method: "M-Pesa", amount: 10 }, false, { ...ctx, verified: true })["kind"]).toBe("payout");
  });
  it("refuses a second wallet in the same currency", () => {
    expect(() => prepareInsert("wallets", "u1", { currency: "KES" }, false, { ...ctx, walletExists: true })).toThrow();
  });
  it("only lets a card top up from available wallet funds", () => {
    const tx = [{ kind: "payin", amount: 100, card_id: null }];
    const tr = [{ direction: "topup", amount: 30, card_id: "c1" }];
    expect(transferBalances(tx, tr, "c1")).toEqual({ wallet: 70, card: 30 });
  });
  it("never makes up a card: a card record must point at a card Whop issued", () => {
    expect(() => prepareInsert("virtual_cards", "u1", { label: "Shopping" }, false, ctx)).toThrow();
    const row = prepareInsert("virtual_cards", "u1", { label: "Shopping", whop_id: "icrd_abc123", last4: "8882" }, false, ctx);
    expect(row["number"]).toBeUndefined();
    expect(row["last4"]).toBe("8882");
  });
});
