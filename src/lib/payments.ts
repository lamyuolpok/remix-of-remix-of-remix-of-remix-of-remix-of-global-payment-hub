export type Country = { code: string; name: string; currency: string; methods: string[] };

export const COUNTRIES: Country[] = [
  { code: "KE", name: "Kenya", currency: "KES", methods: ["M-Pesa", "Airtel Money", "Paybill", "Till number", "Card", "Airtime", "Bank transfer"] },
  { code: "TZ", name: "Tanzania", currency: "TZS", methods: ["M-Pesa", "Tigo Pesa", "Airtel Money", "HaloPesa", "Card", "Airtime"] },
  { code: "UG", name: "Uganda", currency: "UGX", methods: ["MTN MoMo", "Airtel Money", "Card", "Airtime", "Bank transfer"] },
  { code: "RW", name: "Rwanda", currency: "RWF", methods: ["MTN MoMo", "Airtel Money", "Card"] },
  { code: "NG", name: "Nigeria", currency: "NGN", methods: ["Card", "Bank transfer", "USSD", "Opay", "Airtime"] },
  { code: "GH", name: "Ghana", currency: "GHS", methods: ["MTN MoMo", "Vodafone Cash", "AirtelTigo Money", "Card"] },
  { code: "ZA", name: "South Africa", currency: "ZAR", methods: ["Card", "Instant EFT", "SnapScan", "Bank transfer"] },
  { code: "ZM", name: "Zambia", currency: "ZMW", methods: ["MTN MoMo", "Airtel Money", "Zamtel Kwacha", "Card"] },
  { code: "US", name: "United States", currency: "USD", methods: ["Card", "ACH", "Apple Pay", "Google Pay"] },
  { code: "GB", name: "United Kingdom", currency: "GBP", methods: ["Card", "Faster Payments", "Apple Pay"] },
  { code: "EU", name: "Eurozone", currency: "EUR", methods: ["Card", "SEPA", "iDEAL", "Apple Pay"] },
];

export const CURRENCIES = Array.from(new Set(COUNTRIES.map((c) => c.currency)));

/** Payouts and withdrawals need a verified account; pay-ins work for everyone. */
export function canMoveMoneyOut(status: string | null | undefined): boolean {
  return status === "verified";
}

export function fmt(amount: number, currency: string) {
  return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
}

export type TxLike = { id: string; kind: string; method: string; amount: number; currency: string; counterparty: string | null; status: string; reference: string; created_at: string };

/** Wallet activity excludes card purchases, which spend the card's already-funded balance. */
export function walletBalances(tx: (Pick<TxLike, "kind" | "amount" | "currency"> & { card_id?: string | null })[], opened: string[]): [string, number][] {
  const m = new Map<string, number>(opened.map((c) => [c, 0]));
  for (const t of tx) {
    if (t.card_id) continue;
    m.set(t.currency, (m.get(t.currency) ?? 0) + (t.kind === "payin" ? 1 : -1) * Number(t.amount));
  }
  return [...m];
}

export type TxFilter = { type?: string | undefined; status?: string | undefined; from?: string | undefined; to?: string | undefined };

/** Calendar day (YYYY-MM-DD) of a timestamp in the viewer's time zone. */
export function localDay(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Filters by type, status and an inclusive date range; empty or "all" means no filter. */
export function filterTransactions<T extends Pick<TxLike, "kind" | "status" | "created_at">>(rows: T[], f: TxFilter): T[] {
  const on = (v: string | undefined) => v !== undefined && v !== "" && v !== "all";
  return rows.filter((t) => {
    if (on(f.type) && t.kind !== f.type) return false;
    if (on(f.status) && t.status !== f.status) return false;
    const day = localDay(t.created_at);
    if (on(f.from) && day < (f.from ?? "")) return false;
    if (on(f.to) && day > (f.to ?? "")) return false;
    return true;
  });
}

/** CSV export; cells that a spreadsheet would run as a formula are prefixed with an apostrophe. */
export function transactionsCsv(rows: TxLike[]): string {
  const cell = (v: string | number | null) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["ID", "Reference", "Date", "Type", "Status", "Amount", "Currency", "Method", "Customer"];
  const lines = rows.map((t) => [t.id, t.reference, new Date(t.created_at).toISOString(), t.kind, t.status, Number(t.amount), t.currency, t.method, t.counterparty].map(cell).join(","));
  return [head.join(","), ...lines].join("\r\n");
}

// Indicative rates, units per 1 USD.
export const RATES: Record<string, number> = { USD: 1, EUR: 0.92, GBP: 0.79, KES: 129, TZS: 2600, UGX: 3700, RWF: 1350, NGN: 1550, GHS: 15.5, ZAR: 18.2, ZMW: 26 };

/** Converts an amount between currencies through USD; unknown currencies convert 1:1 with USD. */
export function convert(amount: number, from: string, to: string): number {
  return (amount / (RATES[from] ?? 1)) * (RATES[to] ?? 1);
}

/** Sum of all wallet balances expressed in one currency. */
export function totalIn(balances: [string, number][], currency: string): number {
  return balances.reduce((sum, [c, v]) => sum + convert(v, c, currency), 0);
}

export const MOBILE_MONEY = ["M-Pesa", "Airtel Money", "Tigo Pesa", "HaloPesa", "MTN MoMo", "Vodafone Cash", "AirtelTigo Money", "Zamtel Kwacha", "Opay", "Paybill", "Till number"];
export const BANK_METHODS = ["Bank transfer", "ACH", "SEPA", "Faster Payments", "Instant EFT", "iDEAL", "USSD"];

export type MethodType = "mobile" | "bank" | "card" | "other";

export function methodType(method: string): MethodType {
  if (MOBILE_MONEY.includes(method)) return "mobile";
  if (BANK_METHODS.includes(method)) return "bank";
  return method === "Card" ? "card" : "other";
}

/**
 * Status and timing of a new transaction. Deposits and mobile money are immediate; bank takes 1-3 working days; the rest depends on the provider.
 * The database trigger set_transaction_status applies the same status rule; keep MOBILE_MONEY in sync with it.
 */
export function settlement(kind: string, method: string): { status: "successful" | "with bank"; eta: string } {
  const type = methodType(method);
  if (kind === "payin" || type === "mobile") return { status: "successful", eta: "Immediately" };
  return { status: "with bank", eta: type === "bank" ? "1\u20133 working days" : "Depends on the provider" };
}

export const UTILITY_TYPES = ["Airtime", "Electricity", "Water", "TV", "Internet"] as const;
/** Bill providers per country and utility type (sample catalogue). */
export const UTILITIES: Record<string, Partial<Record<(typeof UTILITY_TYPES)[number], string[]>>> = {
  KE: { Airtime: ["Safaricom", "Airtel KE", "Telkom"], Electricity: ["KPLC Prepaid", "KPLC Postpaid"], Water: ["Nairobi Water"], TV: ["DStv", "GOtv", "StarTimes", "Zuku"], Internet: ["Safaricom Home", "Zuku Fibre"] },
  TZ: { Airtime: ["Vodacom", "Tigo", "Airtel TZ"], Electricity: ["TANESCO LUKU"], Water: ["DAWASA"], TV: ["DStv", "Azam TV"] },
  UG: { Airtime: ["MTN UG", "Airtel UG"], Electricity: ["UMEME Yaka"], Water: ["NWSC"], TV: ["DStv", "GOtv"] },
  RW: { Airtime: ["MTN RW", "Airtel RW"], Electricity: ["REG Cash Power"], Water: ["WASAC"] },
  NG: { Airtime: ["MTN NG", "Glo", "Airtel NG", "9mobile"], Electricity: ["IKEDC", "EKEDC", "AEDC"], TV: ["DStv", "GOtv", "StarTimes"], Internet: ["Spectranet", "Smile"] },
  GH: { Airtime: ["MTN GH", "Vodafone GH", "AirtelTigo"], Electricity: ["ECG Prepaid"], Water: ["Ghana Water"], TV: ["DStv"] },
  ZA: { Airtime: ["Vodacom", "MTN ZA", "Cell C"], Electricity: ["Eskom Prepaid"], TV: ["DStv"], Internet: ["Telkom", "Rain"] },
  ZM: { Airtime: ["MTN ZM", "Airtel ZM", "Zamtel"], Electricity: ["ZESCO"], TV: ["DStv", "GOtv"] },
  US: { Electricity: ["Con Edison", "PG&E"], Internet: ["Comcast Xfinity", "AT&T"] },
  GB: { Electricity: ["British Gas", "Octopus Energy"], Water: ["Thames Water"], Internet: ["BT", "Virgin Media"] },
};
export function utilitiesFor(country: string, type?: string): { type: string; provider: string }[] {
  const all = Object.entries(UTILITIES[country] ?? {}).flatMap(([t, ps]) => (ps ?? []).map((provider) => ({ type: t, provider })));
  return type && type !== "all" ? all.filter((u) => u.type === type) : all;
}

/** Standard price list per country: [type, provider, value]; price defaults to face value. */
export const STANDARD_PRICES: Record<string, [string, string, number][]> = {
  KE: [["Airtime", "Safaricom", 50], ["Airtime", "Safaricom", 100], ["Airtime", "Airtel KE", 100], ["Electricity", "KPLC Prepaid", 500], ["TV", "DStv", 2500], ["TV", "GOtv", 1100]],
  TZ: [["Airtime", "Vodacom", 1000], ["Electricity", "TANESCO LUKU", 10000], ["TV", "Azam TV", 19000]],
  UG: [["Airtime", "MTN UG", 2000], ["Electricity", "UMEME Yaka", 20000], ["TV", "GOtv", 35000]],
  NG: [["Airtime", "MTN NG", 500], ["Airtime", "Glo", 500], ["Electricity", "IKEDC", 5000], ["TV", "DStv", 9000]],
  GH: [["Airtime", "MTN GH", 10], ["Electricity", "ECG Prepaid", 100]],
  ZA: [["Airtime", "Vodacom", 50], ["Electricity", "Eskom Prepaid", 200]],
};
export type PriceRow = { type: string; provider: string; face: number; price: number; custom: boolean; id?: string };
/** Each utility and provider has a scoped price list; absent filters show all prices. */
export function utilityPriceList(rows: PriceRow[], type?: string, provider?: string): PriceRow[] {
  return rows.filter((row) => (!type || type === "all" || row.type === type) && (!provider || row.provider === provider));
}
/** Business prices override the standard price for the same type, provider and value. */
export function mergePriceList(country: string, custom: { id: string; utility_type: string; network: string; face_value: number; price: number }[]): PriceRow[] {
  const key = (t: string, p: string, f: number) => `${t}|${p}|${f}`;
  const own = new Map(custom.map((c) => [key(c.utility_type, c.network, Number(c.face_value)), c]));
  const std = (STANDARD_PRICES[country] ?? []).filter(([t, p, f]) => !own.has(key(t, p, f))).map(([t, p, f]) => ({ type: t, provider: p, face: f, price: f, custom: false }));
  const mine = custom.map((c) => ({ type: c.utility_type, provider: c.network, face: Number(c.face_value), price: Number(c.price), custom: true, id: c.id }));
  return [...mine, ...std].sort((a, b) => a.type.localeCompare(b.type) || a.provider.localeCompare(b.provider) || a.face - b.face);
}

/** Every payment method offered in any supported country. */
export const ALL_METHODS = Array.from(new Set(COUNTRIES.flatMap((c) => c.methods)));
/** Methods a buyer may use on a payment link; an owner who picked none accepts all. */
export function linkMethods(methods: string[] | null | undefined): string[] {
  const own = (methods ?? []).filter((m) => ALL_METHODS.includes(m));
  return own.length ? own : ALL_METHODS;
}
/** Files unlocked by paying for an item: the file itself, or every file inside a folder and its sub-folders. */
export function unlockedFiles<T extends { id: string; parent_id: string | null; kind: string }>(items: T[], rootId: string): T[] {
  const root = items.find((i) => i.id === rootId);
  if (!root) return [];
  if (root.kind === "file") return [root];
  const out: T[] = [];
  const walk = (pid: string) => items.filter((i) => i.parent_id === pid).forEach((i) => (i.kind === "file" ? out.push(i) : walk(i.id)));
  walk(rootId);
  return out;
}
