import { describe, expect, it } from "vitest";
import { mobileChoices, paymentChoices } from "@/lib/payment-choices";
import type { PaymentOption } from "@/lib/pawapay";
const option: PaymentOption = { country: "KEN", countryName: "Kenya", prefix: "254", provider: "MPESA_KEN", name: "Safaricom", logo: "", currency: "KES", min: "10", max: "100000", decimals: 0, status: "OPERATIONAL", authType: "PROVIDER_AUTH", prompt: "AUTOMATIC", merchantName: "pawaPay", instructions: [] };
const whop = ["card", "apple_pay", "google_pay", "bank"];
describe("accepted payment choices", () => {
  it("offers card, Apple Pay, Google Pay, bank and enabled networks when both accept the currency", () => {
    expect(paymentChoices([option], "KES").map((c) => c.id)).toEqual([...whop, "KEN:MPESA_KEN"]);
  });
  it("does not offer mobile money in USD or Whop in UGX", () => {
    expect(paymentChoices([option], "USD").map((c) => c.id)).toEqual(whop);
    expect(paymentChoices([{ ...option, country: "UGA", currency: "UGX", provider: "MTN_UGA" }], "UGX").map((c) => c.id)).toEqual(["UGA:MTN_UGA"]);
  });
  it("shows a network offered twice only once", () => {
    expect(paymentChoices([option, { ...option, provider: "MPESA_KEN_2" }], "KES").filter((c) => !whop.includes(c.id))).toHaveLength(1);
  });
  it("does not advertise closed or unsupported hosted-flow networks", () => {
    expect(mobileChoices([{ ...option, status: "CLOSED" }, { ...option, authType: "REDIRECT_AUTH" }], "KES")).toEqual([]);
  });
});
