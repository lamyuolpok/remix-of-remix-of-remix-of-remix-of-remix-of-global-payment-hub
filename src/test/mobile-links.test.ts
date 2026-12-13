import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PaymentOption } from "@/lib/pawapay";
const mocks = vi.hoisted(() => ({ link: vi.fn(), catalogue: vi.fn(), call: vi.fn() }));
vi.mock("@/lib/whop.server", () => ({ publicLink: mocks.link }));
vi.mock("@/lib/pawapay.server", () => ({ catalogue: mocks.catalogue, providerCall: mocks.call }));
import { chargeMobileLink, mobileLinkState } from "@/lib/mobile-links.server";
const option: PaymentOption = { country: "KEN", countryName: "Kenya", prefix: "254", provider: "MPESA_KEN", name: "Safaricom", logo: "", currency: "KES", min: "10", max: "100000", decimals: 0, status: "OPERATIONAL", authType: "PROVIDER_AUTH", prompt: "AUTOMATIC", merchantName: "pawaPay", instructions: [] };
const input = { slug: "abcd1234", confirmed: true as const, id: "ca949fb1-a25a-4a33-a732-0f1585103f9e", country: "KEN", provider: "MPESA_KEN", currency: "KES", amount: "999", phone: "254712345678" };
beforeEach(() => {
  mocks.link.mockResolvedValue({ id: "saved-link", owner: "business-owner", title: "Content", amount: 100, currency: "kes" });
  mocks.catalogue.mockResolvedValue({ deposits: [option], payouts: [], signedRequestsOnly: false });
  mocks.call.mockResolvedValue({ status: "ACCEPTED" });
});
afterEach(() => vi.clearAllMocks());
describe("mobile payment links", () => {
  it("charges the saved link price, never the buyer's amount, with a stable reference and owner", async () => {
    await chargeMobileLink(input);
    expect(mocks.call).toHaveBeenCalledWith("/v2/deposits", expect.objectContaining({ depositId: input.id, amount: "100", currency: "KES", metadata: [{ livraSlug: input.slug }, { livraOwner: "business-owner" }, { livraLink: "saved-link" }] }));
  });
  it("rejects a mismatched currency without charging", async () => {
    await expect(chargeMobileLink({ ...input, currency: "USD" })).rejects.toThrow("must match");
    expect(mocks.call).not.toHaveBeenCalled();
  });
  it("refuses a network not enabled for this currency", async () => {
    await expect(chargeMobileLink({ ...input, provider: "NOT_ENABLED" })).rejects.toThrow("not enabled");
    expect(mocks.call).not.toHaveBeenCalled();
  });
  it("accepted is not paid and only a matching completed provider payment succeeds", async () => {
    const payment = { depositId: input.id, currency: "KES", amount: "100", metadata: { livraSlug: input.slug, livraOwner: "business-owner", livraLink: "saved-link" }, status: "ACCEPTED" };
    mocks.call.mockResolvedValue({ data: payment });
    expect((await mobileLinkState(input.slug, input.id)).state).toBe("pending");
    mocks.call.mockResolvedValue({ data: { ...payment, status: "COMPLETED" } });
    expect((await mobileLinkState(input.slug, input.id)).state).toBe("paid");
    mocks.call.mockResolvedValue({ data: { ...payment, status: "COMPLETED", amount: "1" } });
    await expect(mobileLinkState(input.slug, input.id)).rejects.toThrow("does not match");
  });
});