/** Pure record rules shared by the Firebase data layer (defaults, money-out gating, card numbers). */
import { methodType } from "@/lib/payments";

export type Row = Record<string, unknown>;
const uuid = () => crypto.randomUUID();
export const hex = (n: number) => uuid().replace(/-/g, "").slice(0, n);
export const now = () => new Date().toISOString();
const OWNER: Record<string, string> = { profiles: "id", team_members: "owner_id" };
export const ownerCol = (t: string) => OWNER[t] ?? "user_id";

export type InsertCtx = { verified: boolean; walletExists: boolean };

/** Column defaults and the checks the old database enforced with triggers and policies. */
export function prepareInsert(table: string, uid: string, v: Row, admin: boolean, ctx: InsertCtx): Row {
  const r: Row = { id: uuid(), created_at: now(), ...v };
  if (!admin && table !== "profiles" && table !== "team_members") r["user_id"] = uid;
  if (table === "team_members") { r["owner_id"] = uid; r["status"] = "invited"; r["access"] ??= []; }
  if (table === "wallets" && ctx.walletExists) throw new Error("This wallet is already open");
  if (table === "transactions") {
    if (!(Number(v["amount"]) > 0)) throw new Error("Enter an amount above zero");
    if (v["kind"] !== "payin" && !ctx.verified) throw new Error("Verify your business before moving money out");
    r["currency"] ??= "USD"; r["card_id"] ??= null; r["counterparty"] ??= null;
    r["reference"] = "TX" + hex(12).toUpperCase();
    r["status"] = v["kind"] === "payin" || methodType(String(v["method"])) === "mobile" ? "successful" : "with bank";
  }
  if (table === "virtual_cards") {
    // Real cards are issued by Whop on the server; this record only keeps the name and design.
    if (!/^icrd_/.test(String(v["whop_id"] ?? ""))) throw new Error("Cards are issued from the Cards page");
    Object.assign(r, { last4: String(v["last4"] ?? ""), frozen: false, currency: "USD", template: v["template"] ?? "indigo", spend_limit: v["spend_limit"] ?? 0 });
  }
  if (table === "payment_links") Object.assign(r, { slug: hex(10), active: true, methods: v["methods"] ?? [], currency: v["currency"] ?? "USD" });
  if (table === "webhook_endpoints") Object.assign(r, { secret: "whsec_" + hex(32), active: true, events: v["events"] ?? [] });
  if (table === "airtime_prices") r["utility_type"] ??= "Airtime";
  return r;
}

/** Wallet and card balances for one currency, used to check a card top up or pull out. */
export function transferBalances(tx: Row[], tr: Row[], cardId: unknown) {
  const sign = (t: Row) => (t["direction"] === "topup" ? 1 : -1) * Number(t["amount"]);
  const wallet = tx.filter((t) => !t["card_id"]).reduce((a, t) => a + (t["kind"] === "payin" ? 1 : -1) * Number(t["amount"]), 0) - tr.reduce((a, t) => a + sign(t), 0);
  const card = tr.filter((t) => t["card_id"] === cardId).reduce((a, t) => a + sign(t), 0) - tx.filter((t) => t["card_id"] === cardId).reduce((a, t) => a + (t["kind"] === "payin" ? -1 : 1) * Number(t["amount"]), 0);
  return { wallet, card };
}
