import { canonicalAmount, validatePayment, type paymentInput } from "./pawapay";
import { catalogue, providerCall } from "./pawapay.server";
import { publicLink } from "./whop.server";
import type { z } from "zod";

type Input = z.infer<typeof paymentInput> & { slug: string; confirmed: true };
/** Public buyer collection: server fixes the price/owner from the saved link.
 * UUID + provider metadata persist the attempt at pawaPay, not in a browser ledger. */
export async function chargeMobileLink(v: Input) {
  const link = await publicLink(v.slug);
  const config = await catalogue();
  if (config.signedRequestsOnly) throw new Error("Mobile money requires signing to be configured first");
  const option = config.deposits.find((o) => o.country === v.country && o.provider === v.provider && o.currency.toLowerCase() === link.currency);
  const amount = canonicalAmount(String(link.amount));
  const phone = validatePayment(option, amount, v.phone);
  if (v.currency.toLowerCase() !== link.currency) throw new Error("The network currency must match this link");
  if (option?.authType === "REDIRECT_AUTH") throw new Error("This network needs a hosted authorisation flow that is not enabled");
  if (option?.authType === "PREAUTH" && !v.preAuthorisationCode) throw new Error("Enter the network's pre-authorisation code");
  const p = await providerCall("/v2/deposits", {
    depositId: v.id, payer: { type: "MMO", accountDetails: { phoneNumber: phone, provider: v.provider } },
    amount, currency: link.currency.toUpperCase(), clientReferenceId: v.id, customerMessage: "Livra Payment",
    metadata: [{ livraSlug: v.slug }, { livraOwner: link.owner }, { livraLink: link.id }],
    ...(v.preAuthorisationCode ? { preAuthorisationCode: v.preAuthorisationCode } : {}),
  });
  if (p["status"] === "REJECTED") throw new Error("The network rejected this payment. Check your number and payment details.");
  return { id: v.id, status: String(p["status"] ?? "UNKNOWN") };
}
export async function mobileLinkState(slug: string, id: string) {
  const link = await publicLink(slug);
  const p = await providerCall(`/v2/deposits/${id}`);
  if (p["status"] === "NOT_FOUND") return { state: "pending" as const, reference: id, message: "Payment not found yet. Retry the same request, not a new one." };
  const d = (p["data"] ?? p) as Record<string, unknown>;
  const metadata = d["metadata"] as Record<string, string> | undefined;
  if (d["depositId"] !== id || metadata?.["livraSlug"] !== slug || metadata?.["livraOwner"] !== link.owner || metadata?.["livraLink"] !== link.id || d["currency"] !== link.currency.toUpperCase() || canonicalAmount(String(d["amount"])) !== canonicalAmount(String(link.amount))) throw new Error("Payment does not match this link");
  const status = d["status"];
  return { state: status === "COMPLETED" ? "paid" as const : status === "FAILED" ? "failed" as const : "pending" as const, reference: id, message: status === "FAILED" ? "The mobile-money payment failed." : "" };
}