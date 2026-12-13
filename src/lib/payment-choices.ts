import { canChargeIn } from "./whop";
import type { PaymentOption } from "./pawapay";

/** Currency and account-enabled networks, never a guessed global catalogue. */
export function mobileChoices(options: PaymentOption[], currency: string): PaymentOption[] {
  return options.filter((o) => o.currency.toUpperCase() === currency.toUpperCase() && o.status !== "CLOSED" && o.authType !== "REDIRECT_AUTH");
}
export function paymentChoices(options: PaymentOption[], currency: string) {
  return [
    ...(canChargeIn(currency) ? [{ id: "whop", label: "Card, Apple Pay, Google Pay & more · Whop" }] : []),
    ...mobileChoices(options, currency).map((o) => ({ id: `${o.country}:${o.provider}`, label: `${o.name} · ${o.countryName} · Mobile money` })),
  ];
}