import { canChargeIn } from "./whop";
import type { PaymentOption } from "./pawapay";

/** Currency and account-enabled networks, never a guessed global catalogue. */
export function mobileChoices(options: PaymentOption[], currency: string): PaymentOption[] {
  return options.filter((o) => o.currency.toUpperCase() === currency.toUpperCase() && o.status !== "CLOSED" && o.authType !== "REDIRECT_AUTH");
}
/** One tile per network name: the same network offered twice (several countries or entries) shows once. */
export function uniqueNetworks(options: PaymentOption[], preferCountry?: string): PaymentOption[] {
  const seen = new Map<string, PaymentOption>();
  for (const o of options) {
    const key = o.name.trim().toLowerCase();
    const had = seen.get(key);
    if (!had || (preferCountry && o.country === preferCountry && had.country !== preferCountry)) seen.set(key, o);
  }
  return [...seen.values()];
}
export const WHOP_METHODS = ["card", "apple_pay", "google_pay", "bank"] as const;
export function paymentChoices(options: PaymentOption[], currency: string) {
  return [
    ...(canChargeIn(currency) ? WHOP_METHODS.map((id) => ({ id, label: id })) : []),
    ...uniqueNetworks(mobileChoices(options, currency)).map((o) => ({ id: `${o.country}:${o.provider}`, label: `${o.name} · Mobile money` })),
  ];
}
