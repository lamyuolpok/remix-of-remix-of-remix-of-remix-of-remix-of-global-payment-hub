import { z } from "zod";
import { providerLogos } from "./pawapay-logos";

export type Operation = "DEPOSIT" | "PAYOUT";
const operationSchema = z.object({
  minAmount: z.string(),
  maxAmount: z.string(),
  decimalsInAmount: z.string(),
  status: z.string().optional(),
  authType: z.string().optional(),
  pinPrompt: z.string().optional(),
  pinPromptInstructions: z.unknown().optional(),
  authTokenInstructions: z.unknown().optional(),
});
export const configurationSchema = z.object({
  signatureConfiguration: z.object({ signedRequestsOnly: z.boolean().optional() }).optional(),
  countries: z.array(
    z.object({
      country: z.string(),
      displayName: z.object({ en: z.string() }),
      prefix: z.string(),
      flag: z.string().optional(),
      providers: z.array(
        z.object({
          provider: z.string(),
          displayName: z.string(),
          logo: z.string().optional(),
          nameDisplayedToCustomer: z.string().optional(),
          currencies: z.array(
            z.object({
              currency: z.string(),
              operationTypes: z.record(z.string(), operationSchema),
            }),
          ),
        }),
      ),
    }),
  ),
});
export type Configuration = z.infer<typeof configurationSchema>;
export type PaymentOption = {
  country: string;
  countryName: string;
  prefix: string;
  provider: string;
  name: string;
  logo: string;
  currency: string;
  min: string;
  max: string;
  decimals: number;
  status: string;
  authType: string;
  prompt: string;
  merchantName: string;
  instructions: string[];
};
export function paymentOptions(config: Configuration, operation: Operation): PaymentOption[] {
  return config.countries.flatMap((c) =>
    c.providers.flatMap((p) =>
      p.currencies.flatMap((v) => {
        const op = v.operationTypes[operation];
        if (!op) return [];
        const instructions = z
          .object({
            channels: z.array(
              z.object({
                instructions: z
                  .object({ en: z.array(z.object({ text: z.string() })).optional() })
                  .optional(),
              }),
            ),
          })
          .safeParse(
            op.authType === "PREAUTH" ? op.authTokenInstructions : op.pinPromptInstructions,
          );
        return [
          {
            country: c.country,
            countryName: c.displayName.en,
            prefix: c.prefix,
            provider: p.provider,
            name: p.displayName,
            logo: providerLogos[p.logo ?? ""] ?? "",
            currency: v.currency,
            min: op.minAmount,
            max: op.maxAmount,
            decimals:
              op.decimalsInAmount === "NONE"
                ? 0
                : op.decimalsInAmount === "TWO_PLACES"
                  ? 2
                  : op.decimalsInAmount === "THREE_PLACES"
                    ? 3
                    : op.decimalsInAmount === "FOUR_PLACES"
                      ? 4
                      : Number(op.decimalsInAmount) || 2,
            status: op.status ?? "OPERATIONAL",
            authType: op.authType ?? "PROVIDER_AUTH",
            prompt: op.pinPrompt ?? "AUTOMATIC",
            merchantName: p.nameDisplayedToCustomer ?? "pawaPay",
            instructions: instructions.success
              ? [
                  ...new Set(
                    instructions.data.channels.flatMap(
                      (ch) => ch.instructions?.en?.map((i) => i.text) ?? [],
                    ),
                  ),
                ]
              : [],
          },
        ];
      }),
    ),
  );
}
export function balanceCurrencies(options: PaymentOption[]): string[] {
  return [...new Set(["USD", "EUR", "GBP", ...options.map((o) => o.currency)])];
}
/** pawaPay forbids trailing zeroes in the fractional part of an amount. */
export function canonicalAmount(amount: string): string {
  return amount.includes(".") ? amount.replace(/0+$/, "").replace(/[.]$/, "") : amount;
}
export function validatePayment(
  option: PaymentOption | undefined,
  amount: string,
  phone: string,
): string {
  if (!option)
    throw new Error("This country, provider or currency is not enabled for this operation.");
  if (option.status === "CLOSED") throw new Error("This provider is currently unavailable.");
  if (!/^([0]|[1-9][0-9]{0,17})(\.[0-9]{1,4})?$/.test(amount) || Number(amount) <= 0)
    throw new Error("Enter a valid amount above zero.");
  if ((amount.split(".")[1]?.length ?? 0) > option.decimals)
    throw new Error(
      option.decimals
        ? `Use at most ${option.decimals} decimal places.`
        : "This provider accepts whole amounts only.",
    );
  if (Number(amount) < Number(option.min) || Number(amount) > Number(option.max))
    throw new Error(`Enter an amount between ${option.min} and ${option.max} ${option.currency}.`);
  const clean = phone.replace(/[\s+()-]/g, "");
  if (!/^\d{8,15}$/.test(clean) || !clean.startsWith(option.prefix))
    throw new Error(`Enter the full international mobile number starting with ${option.prefix}.`);
  return clean;
}
export const paymentInput = z.object({
  id: z.uuidv4(),
  country: z.string().length(3),
  provider: z.string().min(1).max(60),
  currency: z.string().length(3),
  amount: z.string().min(1).max(23),
  phone: z.string().min(8).max(30),
  preAuthorisationCode: z
    .string()
    .regex(/^[a-zA-Z0-9]{1,36}$/)
    .optional(),
});
export const bankInput = z.object({
  id: z.uuid(),
  account_type: z.enum(["local", "cross-border"]),
  holder: z.string().trim().min(2).max(120),
  account: z.string().trim().min(4).max(60),
  bank: z.string().trim().min(2).max(120),
  swift: z
    .string()
    .trim()
    .regex(
      /^[A-Za-z]{6}[A-Za-z0-9]{2}([A-Za-z0-9]{3})?$/,
      "Enter a valid 8 or 11 character SWIFT/BIC code.",
    ),
  branch: z.string().trim().min(1).max(120),
  branch_address: z.string().trim().min(3).max(300),
  sort_code: z.string().trim().max(30),
  country: z.string().trim().min(2).max(80),
  currency: z.string().length(3),
});
/** pawaPay's rule for a local account: its own currency, plus these wallets for XOF, XAF and CDF accounts. */
export function settlementWallets(type: string, currency: string, enabled: string[]): string[] {
  if (type === "cross-border") return enabled;
  const extra: Record<string, string[]> = {
    XOF: ["XAF", "CDF", "USD"],
    XAF: ["XOF", "CDF", "USD"],
    CDF: ["USD"],
  };
  return [currency, ...(extra[currency] ?? [])];
}
export function validateBank(
  v: z.infer<typeof bankInput>,
  options: PaymentOption[],
  hasCrossBorder = false,
) {
  if (v.account_type === "cross-border" && hasCrossBorder)
    throw new Error("You can add one cross-border account. Add a local account instead.");
  if (v.account_type === "cross-border" && !["USD", "EUR", "GBP"].includes(v.currency))
    throw new Error("Cross-border settlement accounts must use USD, EUR or GBP.");
  if (
    v.account_type === "local" &&
    !options.some((o) => o.country === v.country && o.currency === v.currency)
  )
    throw new Error("Choose an enabled local country and its currency.");
}
export const bankWithdrawalInput = z.object({
  id: z.uuidv4(),
  settlement_id: z.uuid(),
  amount: z.string().trim().min(1).max(23),
});
/** A bank withdrawal goes only to one of the business's own saved accounts, in that account's currency. */
export function validateBankWithdrawal(
  account: Record<string, unknown> | null | undefined,
  amount: string,
) {
  if (!account || typeof account["currency"] !== "string")
    throw new Error("Choose one of your saved bank accounts.");
  if (account["status"] === "rejected")
    throw new Error("This bank account was rejected. Choose another account.");
  if (!/^\d{1,18}(\.\d{1,2})?$/.test(amount) || !(Number(amount) > 0))
    throw new Error("Enter an amount with up to 2 decimal places.");
  return canonicalAmount(amount);
}
export type PaymentRequest = {
  method?: string;
  holder?: string;
  id: string;
  created_at: string;
  amount?: string;
  currency: string;
  provider?: string;
  country: string;
  phone?: string;
  status: string;
  account_type?: string;
  bank?: string;
  account?: string;
};
