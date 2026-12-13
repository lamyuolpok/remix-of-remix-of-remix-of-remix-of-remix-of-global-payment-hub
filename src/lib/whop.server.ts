import { firebaseConfig } from "./firebase-config";
import { WHOP_ACCOUNT_ID, availableForCards, canChargeIn, cardBalance, cardFundingError, CARD_BASE, ownsWhopCard, whopCardLabel, whopCardName, whopMethodLabel, type CardMoney } from "./whop";

type Json = Record<string, unknown>;
type Session = { uid: string; token: string };

/** One call to Whop through the connector; the key never leaves the server. */
async function whop(path: string, init: { method?: string; body?: Json; idem?: string } = {}): Promise<Json> {
  const key = process.env["UDC_WHOP_API_KEY"], gateway = process.env["LOVABLE_API_KEY"];
  if (!key || !gateway) throw new Error("Whop is not connected yet.");
  let res: Response;
  try {
    res = await fetch(`https://connector-gateway.lovable.dev/udc_whop${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${gateway}`, "X-Connection-Api-Key": key, "Content-Type": "application/json", ...(init.idem ? { "Idempotency-Key": init.idem } : {}) },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(25000),
    });
  } catch { throw new Error("Whop did not respond. Retry the unchanged request so its original reference is reused."); }
  const text = await res.text();
  if (!res.ok) {
    console.error(`Whop request failed [${res.status}] ${init.method ?? "GET"} ${path.split("?")[0]}: ${text.slice(0, 600)}`);
    let message = "";
    try { message = String((JSON.parse(text) as { error?: { message?: string } }).error?.message ?? ""); } catch { /* not JSON */ }
    throw new Error(res.status < 500 && message ? message : `The payment service could not process this request (${res.status}).`);
  }
  return text ? (JSON.parse(text) as Json) : {};
}

const docs = () => `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents`;
type Value = { stringValue?: string; integerValue?: string; doubleValue?: number; booleanValue?: boolean };
const plain = (fields: Record<string, Value> | undefined) => Object.fromEntries(Object.entries(fields ?? {}).map(([k, v]) => [k, v.stringValue ?? v.doubleValue ?? v.integerValue ?? v.booleanValue]));

/** The payment link as the business saved it; the buyer never chooses the price. */
export async function publicLink(slug: string) {
  const res = await fetch(`${docs()}:runQuery`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "payment_links" }], where: { fieldFilter: { field: { fieldPath: "slug" }, op: "EQUAL", value: { stringValue: slug } } }, limit: 1 } }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error("This payment link could not be loaded.");
  const rows = (await res.json()) as { document?: { fields: Record<string, Value> } }[];
  const f = rows[0]?.document ? plain(rows[0].document.fields) : null;
  if (!f || f["active"] !== true) throw new Error("This payment link is no longer available");
  const amount = Number(f["amount"]), currency = String(f["currency"] ?? "");
  if (!(amount > 0)) throw new Error("This payment link has no amount");
  return { id: String(f["id"]), owner: String(f["user_id"]), title: String(f["title"] ?? ""), amount, currency: currency.toLowerCase() };
}

/** Charges the link's own price with the buyer's one-time token. The result is not proof of payment. */
export async function chargeLink(v: { slug: string; token: string; email?: string | undefined }, origin: string | undefined) {
  const link = await publicLink(v.slug);
  if (!canChargeIn(link.currency)) throw new Error(`Whop payments are not available in ${link.currency.toUpperCase()}`);
  const p = await whop("/payments", {
    method: "POST", idem: v.token,
    body: {
      account_id: WHOP_ACCOUNT_ID,
      variant: { currency: link.currency, initial_price: link.amount, billing_type: "one_time" },
      confirmation_token: v.token,
      ...(v.email ? { email: v.email } : {}),
      ...(origin?.startsWith("https://") ? { return_url: `${origin}/pay/${v.slug}` } : {}),
      metadata: { livra_slug: v.slug, livra_link: link.id, livra_owner: link.owner, livra_title: link.title.slice(0, 80) },
    },
  });
  return { id: String(p["id"]), status: String(p["status"]), clientSecret: String(p["client_secret"] ?? "") };
}

type Payment = { id: string; status: string; substatus?: string; account_id: string; metadata: Record<string, string> | null; total: { amount: string }; refunded_amount?: { amount: string } | number | null; currency: string; payment_method_type: string | null; customer_email?: string | null; created_at: string; failure_message?: string | null };
const refunded = (p: Payment) => (typeof p.refunded_amount === "object" && p.refunded_amount ? Number(p.refunded_amount.amount) : Number(p.refunded_amount ?? 0)) || 0;

/** Asks Whop whether this link's payment really went through. */
export async function linkPaymentState(slug: string, id: string) {
  const p = (await whop(`/payments/${id}`)) as unknown as Payment;
  if (p.account_id !== WHOP_ACCOUNT_ID || p.metadata?.["livra_slug"] !== slug) throw new Error("Payment not found");
  const state = p.status === "paid" ? "paid" : ["void", "uncollectible"].includes(p.status) || ["failed", "canceled", "declined"].includes(p.substatus ?? "") ? "failed" : "pending";
  return { state: state as "paid" | "failed" | "pending", reference: p.id, message: state === "failed" ? p.failure_message ?? "" : "" };
}

/** An account holder chooses their own deposit amount; Whop stores the payment.
 * No browser write can create wallet credit. Status is checked with Whop. */
export async function chargeDeposit(s: Session, v: { amount: number; currency: string; token: string; email?: string | undefined }, origin: string | undefined) {
  if (!canChargeIn(v.currency) || !(v.amount > 0)) throw new Error("Choose an accepted currency and a positive deposit amount");
  const p = await whop("/payments", { method: "POST", idem: v.token, body: {
    account_id: WHOP_ACCOUNT_ID,
    variant: { currency: v.currency.toLowerCase(), initial_price: v.amount, billing_type: "one_time" },
    confirmation_token: v.token,
    ...(v.email ? { email: v.email } : {}),
    ...(origin?.startsWith("https://") ? { return_url: `${origin}/dashboard?tab=deposit` } : {}),
    metadata: { livra_owner: s.uid, livra_kind: "deposit", livra_title: "Wallet deposit", livra_amount: String(v.amount), livra_currency: v.currency.toUpperCase() },
  } });
  return { id: String(p["id"]), status: String(p["status"]), clientSecret: String(p["client_secret"] ?? "") };
}
export async function depositPaymentState(s: Session, id: string) {
  const p = (await whop(`/payments/${id}`)) as unknown as Payment;
  if (p.account_id !== WHOP_ACCOUNT_ID || p.metadata?.["livra_owner"] !== s.uid || p.metadata?.["livra_kind"] !== "deposit") throw new Error("Deposit not found");
  const state = p.status === "paid" ? "paid" : ["void", "uncollectible"].includes(p.status) || ["failed", "canceled", "declined"].includes(p.substatus ?? "") ? "failed" : "pending";
  return { state: state as "paid" | "failed" | "pending", reference: p.id, message: state === "failed" ? p.failure_message ?? "" : "" };
}

async function ownerPayments(uid: string) {
  const mine: Payment[] = [];
  let after = "";
  for (let page = 0; page < 10; page++) {
    const r = (await whop(`/payments?account_id=${WHOP_ACCOUNT_ID}&status=paid&first=100${after ? `&after=${encodeURIComponent(after)}` : ""}`)) as { data?: Payment[]; page_info?: { has_next_page?: boolean; end_cursor?: string | null } };
    mine.push(...(r.data ?? []).filter((p) => p.metadata?.["livra_owner"] === uid));
    if (!r.page_info?.has_next_page || !r.page_info.end_cursor) break;
    after = r.page_info.end_cursor;
  }
  return mine;
}

/** Paid card and wallet payments on the business's links, as pay-in rows for its transaction list. */
export async function linkPayments(s: Session) {
  return (await ownerPayments(s.uid)).map((p) => ({ id: p.id, amount: Math.round((Number(p.total.amount) - refunded(p)) * 100) / 100, currency: p.currency.toUpperCase(), method: whopMethodLabel(p.payment_method_type), counterparty: [p.customer_email, p.metadata?.["livra_title"]].filter(Boolean).join(" · ") || null, created_at: p.created_at }))
    .filter((p) => p.amount > 0)
    .map((p) => ({ ...p, kind: "payin", status: "successful", reference: p.id, card_id: null }));
}

type Card = { id: string; name: string | null; status: string | null; issued: boolean; last4: string | null; expiration_month: string | null; expiration_year: string | null; limit: { amount: number; frequency: string } | null; created_at: string | null; secrets?: { card_number: string; cvc: string; name_on_card: string | null } | null };
type CardTx = { id: string; card_id: string; usd_amount: number | null; local_amount: number | null; currency: string | null; merchant_name: string | null; status: string; created_at: string };

/** USD value of one unit of each currency, from a public rates feed. */
async function usdRates(): Promise<Record<string, number>> {
  const res = await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(10000) });
  const j = res.ok ? ((await res.json()) as { rates?: Record<string, number> }) : {};
  if (!j.rates) throw new Error("Exchange rates are unavailable right now. Try again shortly.");
  return j.rates;
}
async function paidInUsd(payments: Payment[]) {
  const rates = payments.some((p) => p.currency.toLowerCase() !== "usd") ? await usdRates() : {};
  return payments.reduce((sum, p) => {
    const net = Number(p.total.amount) - refunded(p), cur = p.currency.toUpperCase();
    const rate = cur === "USD" ? 1 : rates[cur];
    return rate ? sum + net / rate : sum;
  }, 0);
}

const ownerQ = `account_id=${WHOP_ACCOUNT_ID}`;
async function cardSpend(ids: string[]) {
  const spent = new Map<string, number>(), rows: CardTx[] = [];
  if (ids.length === 0) return { spent, rows };
  let after = "";
  for (let page = 0; page < 10; page++) {
    const r = (await whop(`/card_transactions?${ownerQ}&first=100${after ? `&after=${encodeURIComponent(after)}` : ""}`)) as { data?: CardTx[]; page_info?: { has_next_page?: boolean; end_cursor?: string | null } };
    for (const t of r.data ?? []) {
      if (!ids.includes(t.card_id)) continue;
      rows.push(t);
      if (t.status === "pending" || t.status === "completed") spent.set(t.card_id, (spent.get(t.card_id) ?? 0) + Number(t.usd_amount ?? 0));
    }
    if (!r.page_info?.has_next_page || !r.page_info.end_cursor) break;
    after = r.page_info.end_cursor;
  }
  return { spent, rows };
}
const money = (c: Card, spent: number): CardMoney => ({ loaded: c.limit?.frequency === "one_time" ? Number(c.limit.amount) : 0, spent: Math.max(0, spent), canceled: c.status === "canceled" || c.status === "denied", frozen: c.status === "frozen" });

/** Every real card of this business with its money, plus the USD it can still load. */
async function wallet(s: Session) {
  const all = ((await whop(`/cards?${ownerQ}`)) as { data?: Card[] }).data ?? [];
  const cards = all.filter((c) => ownsWhopCard(c.name, s.uid));
  const [{ spent, rows }, payments] = await Promise.all([cardSpend(cards.map((c) => c.id)), ownerPayments(s.uid)]);
  // Balances in every currency count, converted to USD at today's rate.
  const paidUsd = Math.floor((await paidInUsd(payments)) * 100) / 100;
  const withMoney = cards.map((c) => ({ card: c, money: money(c, spent.get(c.id) ?? 0) }));
  const committed = withMoney.reduce((sum, c) => sum + Math.max(0, (c.money.canceled ? c.money.spent : Math.max(c.money.loaded, c.money.spent)) - CARD_BASE), 0);
  return { cards: withMoney, rows, available: availableForCards(paidUsd, withMoney.map((c) => c.money)), overdrawn: committed - paidUsd > 0.001 };
}
const view = (c: Card, m: CardMoney) => ({ id: c.id, label: whopCardLabel(c.name), status: c.status ?? "pending", issued: c.issued, last4: c.last4, expiry: c.expiration_month && c.expiration_year ? `${c.expiration_month.padStart(2, "0")}/${c.expiration_year.slice(-2)}` : null, loaded: m.loaded, spent: m.spent, balance: cardBalance(m), created_at: c.created_at });

export async function cardsOverview(s: Session) {
  const w = await wallet(s);
  return { available: w.available, cards: w.cards.map(({ card, money: m }) => view(card, m)) };
}

async function mine(s: Session, id: string) {
  const w = await wallet(s);
  const found = w.cards.find((c) => c.card.id === id);
  if (!found) throw new Error("Card not found");
  return { ...w, ...found };
}

/** One card with its purchases; the full number and security code only when the owner asks to see them. */
export async function cardDetails(s: Session, id: string, reveal: boolean) {
  const { card, money: m, rows, available } = await mine(s, id);
  let secrets: { number: string; cvc: string; holder: string | null } | null = null;
  if (reveal) {
    const full = (await whop(`/cards/${id}?${ownerQ}`)) as unknown as Card;
    if (!ownsWhopCard(full.name, s.uid)) throw new Error("Card not found");
    if (!full.secrets) throw new Error("Card details are only available while the card is active.");
    secrets = { number: full.secrets.card_number, cvc: full.secrets.cvc, holder: full.secrets.name_on_card };
  }
  const tx = rows.filter((t) => t.card_id === id).map((t) => ({ id: t.id, kind: Number(t.usd_amount ?? 0) < 0 ? "payin" : "payout", method: "Card purchase", amount: Math.abs(Number(t.usd_amount ?? 0)), currency: "USD", counterparty: t.merchant_name, status: t.status === "completed" ? "successful" : t.status, reference: t.id, created_at: t.created_at }));
  return { ...view(card, m), available, secrets, tx };
}

async function requireVerified(s: Session) {
  const res = await fetch(`${docs()}/profiles/${s.uid}`, { headers: { Authorization: `Bearer ${s.token}` }, signal: AbortSignal.timeout(15000) });
  const status = res.ok ? plain(((await res.json()) as { fields?: Record<string, Value> }).fields)["verification_status"] : null;
  if (status !== "verified") throw new Error("Verify your business before using real cards");
}

/** Issues a real card loaded from the business's USD balance. */
export async function issueCard(s: Session, v: { label: string; amount: number; key: string }) {
  await requireVerified(s);
  if (!Number.isFinite(v.amount) || v.amount < 0 || Math.abs(v.amount * 100 - Math.round(v.amount * 100)) > 1e-6) throw new Error("Enter a top up of zero or more, with at most two decimal places");
  const before = await wallet(s);
  const name = whopCardName(v.label, s.uid, v.key);
  const existing = before.cards.find((x) => x.card.name === name);
  if (existing) return { ...view(existing.card, existing.money), holder: null };
  if (v.amount > before.available) throw new Error("Not enough funds in your balance for this top up");
  const owner = ((await whop("/accounts/me")) as { owner?: { id?: string; name?: string } }).owner;
  if (!owner?.id) throw new Error("Card issuing is not set up on the Whop account.");
  // Whop needs at least $1; that base is covered by the platform, the rest is the user's top up.
  const limit = Math.round((CARD_BASE + v.amount) * 100) / 100;
  const c = (await whop("/cards", { method: "POST", idem: v.key, body: { account_id: WHOP_ACCOUNT_ID, assigned_user_id: owner.id, name, spend_limit: limit, spend_limit_frequency: "one_time" } })) as unknown as Card;
  if (!c.id) throw new Error("Whop is still reviewing card issuing for this account. Try again later.");
  if (v.amount > 0 && (await wallet(s)).overdrawn) {
    await whop(`/cards/${c.id}`, { method: "PATCH", body: { account_id: WHOP_ACCOUNT_ID, spend_limit: CARD_BASE, spend_limit_frequency: "one_time" } });
    throw new Error("Not enough funds in your balance. The card was created without the top up.");
  }
  return { ...view(c, money(c, 0)), holder: owner.name ?? null };
}

/** Moves money between the USD balance and a card by changing what the card may spend in total. */
export async function fundCard(s: Session, v: { id: string; direction: "topup" | "pullout"; amount: number }) {
  await requireVerified(s);
  const { card, money: m, available } = await mine(s, v.id);
  if (card.status === "frozen") throw new Error("Unfreeze this card before transferring funds");
  const refused = cardFundingError(v.direction, v.amount, m, available);
  if (refused) throw new Error(refused);
  const next = Math.round((m.loaded + (v.direction === "topup" ? v.amount : -v.amount)) * 100) / 100;
  await whop(`/cards/${v.id}`, { method: "PATCH", body: { account_id: WHOP_ACCOUNT_ID, spend_limit: next, spend_limit_frequency: "one_time" } });
  if (v.direction === "topup") {
    if ((await wallet(s)).overdrawn) {
      await whop(`/cards/${v.id}`, { method: "PATCH", body: { account_id: WHOP_ACCOUNT_ID, spend_limit: m.loaded, spend_limit_frequency: "one_time" } });
      throw new Error("Not enough funds in your USD balance");
    }
  }
  return { loaded: next };
}

export async function setCardState(s: Session, id: string, action: "freeze" | "unfreeze" | "cancel") {
  const { card } = await mine(s, id);
  if (action === "unfreeze") {
    if (!card.limit || card.limit.frequency !== "one_time" || !(Number(card.limit.amount) >= 0)) throw new Error("A confirmed spend limit is required before this card can be unfrozen");
    await requireVerified(s);
  }
  await whop(`/cards/${id}`, { method: "PATCH", body: { account_id: WHOP_ACCOUNT_ID, ...(action === "cancel" ? { canceled: true } : { frozen: action === "freeze" }) } });
  // A card whose limit is not covered by the user's balance drops to what it already spent plus the platform base.
  if (action === "unfreeze" && (await wallet(s)).overdrawn) {
    const spent = (await mine(s, id)).money.spent;
    await whop(`/cards/${id}`, { method: "PATCH", body: { account_id: WHOP_ACCOUNT_ID, spend_limit: Math.round((spent + CARD_BASE) * 100) / 100, spend_limit_frequency: "one_time" } });
  }
  return { ok: true };
}
