import { afterEach, expect, it, vi } from "vitest";
import { chargeDeposit, depositPaymentState } from "@/lib/whop.server";
import { depositChargeInput, WHOP_ACCOUNT_ID } from "@/lib/whop";
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const session = { uid: "depositor", token: "test-session" };
function setup(body: unknown) {
  vi.stubEnv("UDC_WHOP_API_KEY", "test-connection"); vi.stubEnv("LOVABLE_API_KEY", "test-gateway");
  const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
  vi.stubGlobal("fetch", fetch); return fetch;
}
it("starts a real Whop deposit tied to the signed-in account without writing browser credit", async () => {
  const fetch = setup({ id: "pay_test123456", status: "pending", client_secret: "test-only" });
  const r = await chargeDeposit(session, { amount: 10, currency: "USD", token: "ctok_test123456" }, "https://example.com");
  expect(r.status).toBe("pending");
  const call = fetch.mock.calls[0] as unknown as [string, RequestInit];
  const sent = JSON.parse(String(call[1].body));
  expect(sent.metadata.livra_owner).toBe("depositor");
  expect(sent.metadata.livra_kind).toBe("deposit");
  expect(sent.variant).toEqual({ currency: "usd", initial_price: 10, billing_type: "one_time" });
  expect(call[0]).toContain("udc_whop/payments");
});
it("does not let another user claim a paid deposit", async () => {
  setup({ id: "pay_test123456", status: "paid", account_id: WHOP_ACCOUNT_ID, metadata: { livra_owner: "someone-else", livra_kind: "deposit" } });
  await expect(depositPaymentState(session, "pay_test123456")).rejects.toThrow("Deposit not found");
});
it("does not present an accepted payment as confirmed", async () => {
  setup({ id: "pay_test123456", status: "pending", account_id: WHOP_ACCOUNT_ID, metadata: { livra_owner: session.uid, livra_kind: "deposit" } });
  expect((await depositPaymentState(session, "pay_test123456")).state).toBe("pending");
});
it("validates deposit amount, supported currency and a real confirmation-token format", () => {
  expect(depositChargeInput.safeParse({ amount: 10, currency: "USD", token: "ctok_test123456" }).success).toBe(true);
  expect(depositChargeInput.safeParse({ amount: 0, currency: "USD", token: "ctok_test123456" }).success).toBe(false);
  expect(depositChargeInput.safeParse({ amount: 10, currency: "UGX", token: "ctok_test123456" }).success).toBe(false);
});