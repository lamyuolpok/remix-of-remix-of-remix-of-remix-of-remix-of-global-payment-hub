/** Card design templates; a custom colour or uploaded background overrides the template. */
export const CARD_TEMPLATES: { id: string; name: string; bg: string }[] = [
  { id: "indigo", name: "Indigo", bg: "linear-gradient(135deg,#3b2f9e,#6d5ce8)" },
  { id: "classic", name: "Classic blue", bg: "#2b4697" },
  { id: "midnight", name: "Midnight", bg: "linear-gradient(135deg,#0f1020,#2b2d55)" },
  { id: "lime", name: "Lime", bg: "linear-gradient(135deg,#3f6212,#a3e635)" },
  { id: "sunset", name: "Sunset", bg: "linear-gradient(135deg,#c2410c,#f472b6)" },
  { id: "ocean", name: "Ocean", bg: "linear-gradient(135deg,#0e7490,#38bdf8)" },
  { id: "gold", name: "Gold", bg: "linear-gradient(120deg,#6f5a1f 0%,#b8963f 42%,#d9bd6a 60%,#8a7029 100%)" },
  { id: "rose", name: "Rose", bg: "linear-gradient(135deg,#9f1239,#fb7185)" },
  { id: "carbon", name: "Carbon", bg: "linear-gradient(135deg,#1f2937,#6b7280)" },
];

export type CardDesign = { template?: string | null; color?: string | null; bg_image?: string | null };

/** Background for a card: uploaded image first, then custom colour, then template. */
export function cardBackground(d: CardDesign): string {
  if (d.bg_image) return `center / cover no-repeat url("${d.bg_image}")`;
  if (d.color) return d.color;
  return (CARD_TEMPLATES.find((t) => t.id === d.template) ?? CARD_TEMPLATES[0])?.bg ?? "";
}

export type CardTransfer = { card_id: string; direction: string; amount: number; currency: string };

/** Internal funding moves money between a wallet and card, never creating money. */
export function fundedWallets(wallets: [string, number][], transfers: CardTransfer[]): [string, number][] {
  const balances = new Map(wallets);
  for (const t of transfers) balances.set(t.currency, (balances.get(t.currency) ?? 0) + (t.direction === "topup" ? -1 : 1) * Number(t.amount));
  return [...balances];
}

/** Card number as shown on the card face: masked until the holder reveals it, then grouped in fours. */
export function cardNumberText(number: string | null | undefined, last4: string, shown: boolean): string {
  if (!shown) return `•••• •••• •••• ${last4}`;
  const digits = (number ?? "").replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19) return `•••• •••• •••• ${last4}`;
  return (digits.match(/.{1,4}/g) ?? [digits]).join(" ");
}

export function cardFunds(id: string, transfers: CardTransfer[], purchases: { kind: string; amount: number; currency: string }[], currency: string): number {
  const funded = transfers.filter((t) => t.card_id === id && t.currency === currency).reduce((sum, t) => sum + (t.direction === "topup" ? 1 : -1) * Number(t.amount), 0);
  return funded - purchases.filter((t) => t.currency === currency).reduce((sum, t) => sum + (t.kind === "payin" ? -1 : 1) * Number(t.amount), 0);
}
