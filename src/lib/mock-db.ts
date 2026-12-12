/**
 * In-browser mock backend: accounts, tables and files live in this browser's localStorage.
 * It mirrors the small part of the Supabase client API the app uses, so screens keep the same calls.
 * No data leaves the browser and nothing is shared between devices.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { methodType } from "@/lib/payments";

type Row = Record<string, unknown>;
type MockUser = { id: string; email: string; password: string; user_metadata: Record<string, unknown>; created_at: string };
type Store = { users: MockUser[]; session: string | null; tables: Record<string, Row[]>; files: Record<string, string> };

const KEY = "livra-mock-db";
const blank = (): Store => ({ users: [], session: null, tables: {}, files: {} });
const hasWindow = () => typeof window !== "undefined";

function load(): Store {
  if (!hasWindow()) return blank();
  try { return { ...blank(), ...(JSON.parse(localStorage.getItem(KEY) ?? "null") ?? {}) }; } catch { return blank(); }
}
function save(s: Store) {
  if (!hasWindow()) return;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { throw new Error("Browser storage is full — remove some files and try again"); }
}

const uuid = () => crypto.randomUUID();
const hex = (n: number) => uuid().replace(/-/g, "").slice(0, n);
const now = () => new Date().toISOString();
const err = (message: string) => ({ message, code: "mock", details: "", hint: "", name: "MockError" });
const OWNER: Record<string, string> = { profiles: "id", team_members: "owner_id" };
const ownerCol = (t: string) => OWNER[t] ?? "user_id";
const currentUser = (s: Store) => s.users.find((u) => u.id === s.session) ?? null;
const publicUser = (u: MockUser) => ({ id: u.id, email: u.email, user_metadata: u.user_metadata, created_at: u.created_at, aud: "authenticated", app_metadata: {} });

function isVerified(s: Store, uid: string) {
  return (s.tables["profiles"] ?? []).some((p) => p["id"] === uid && p["verification_status"] === "verified");
}

/** Column defaults and the rules the real database enforced with triggers and policies. */
function prepareInsert(s: Store, table: string, uid: string, v: Row, admin: boolean): Row {
  const r: Row = { id: uuid(), created_at: now(), ...v };
  if (!admin && table !== "profiles" && table !== "team_members") r["user_id"] = uid;
  if (table === "team_members") { r["owner_id"] = uid; r["status"] = "invited"; r["access"] ??= []; }
  if (table === "wallets" && (s.tables["wallets"] ?? []).some((w) => w["user_id"] === uid && w["currency"] === v["currency"])) throw new Error("This wallet is already open");
  if (table === "transactions") {
    if (!(Number(v["amount"]) > 0)) throw new Error("Enter an amount above zero");
    if (v["kind"] !== "payin" && !isVerified(s, String(r["user_id"]))) throw new Error("new row violates row-level security policy");
    r["currency"] ??= "USD"; r["card_id"] ??= null; r["counterparty"] ??= null;
    r["reference"] = "TX" + hex(12).toUpperCase();
    r["status"] = v["kind"] === "payin" || methodType(String(v["method"])) === "mobile" ? "successful" : "with bank";
  }
  if (table === "virtual_cards") {
    const num = "4" + Array.from({ length: 15 }, () => Math.floor(Math.random() * 10)).join("");
    const exp = new Date(); exp.setFullYear(exp.getFullYear() + 3);
    Object.assign(r, { number: num, last4: num.slice(-4), expiry: `${String(exp.getMonth() + 1).padStart(2, "0")}/${String(exp.getFullYear()).slice(-2)}`, frozen: false, currency: v["currency"] ?? "USD", template: v["template"] ?? "indigo", spend_limit: v["spend_limit"] ?? 1000 });
  }
  if (table === "payment_links") Object.assign(r, { slug: hex(10), active: true, methods: v["methods"] ?? [], currency: v["currency"] ?? "USD" });
  if (table === "webhook_endpoints") Object.assign(r, { secret: "whsec_" + hex(32), active: true, events: v["events"] ?? [] });
  if (table === "airtime_prices") r["utility_type"] ??= "Airtime";
  return r;
}

type Filter = (r: Row) => boolean;

class Query implements PromiseLike<{ data: unknown; error: ReturnType<typeof err> | null }> {
  private filters: Filter[] = [];
  private orders: [string, boolean][] = [];
  private op: "select" | "insert" | "update" | "delete" = "select";
  private payload: Row | Row[] | null = null;
  private returning = false;
  private mode: "one" | "maybe" | null = null;
  constructor(private table: string, private admin = false) {}

  select(_cols?: string) { if (this.op !== "select") this.returning = true; return this; }
  insert(v: Row | Row[]) { this.op = "insert"; this.payload = v; return this; }
  update(v: Row) { this.op = "update"; this.payload = v; return this; }
  delete() { this.op = "delete"; return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
  not(c: string, op: string, v: unknown) { this.filters.push((r) => (op === "is" && v === null ? r[c] != null : r[c] !== v)); return this; }
  order(c: string, o?: { ascending?: boolean }) { this.orders.push([c, o?.ascending ?? true]); return this; }
  maybeSingle() { this.mode = "maybe"; return this; }
  single() { this.mode = "one"; return this; }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  then<A = any, B = never>(ok?: ((v: { data: unknown; error: ReturnType<typeof err> | null }) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve().then(() => this.run()).then(ok, bad);
  }
  private run(): { data: unknown; error: ReturnType<typeof err> | null } {
    try {
      const s = load();
      const user = currentUser(s);
      if (!user && !this.admin) throw new Error("Sign in required");
      const uid = user?.id ?? "";
      const rows = (s.tables[this.table] ??= []);
      const mine: Filter = this.admin ? () => true : (r) => r[ownerCol(this.table)] === uid;
      const match = (r: Row) => mine(r) && this.filters.every((f) => f(r));
      let out: Row[];
      if (this.op === "insert") {
        const list = Array.isArray(this.payload) ? this.payload : [this.payload ?? {}];
        out = list.map((v) => prepareInsert(s, this.table, uid, v, this.admin));
        rows.push(...out);
      } else if (this.op === "update") {
        const v = { ...(this.payload as Row) };
        if (this.table === "profiles") { delete v["verification_status"]; delete v["phone"]; }
        out = rows.filter(match);
        out.forEach((r) => Object.assign(r, v, { id: r["id"] }));
      } else if (this.op === "delete") {
        out = rows.filter(match);
        const gone = new Set(out);
        if (this.table === "content_items") {
          const kill = (id: unknown) => rows.filter((r) => r["parent_id"] === id).forEach((c) => { gone.add(c); kill(c["id"]); });
          out.forEach((r) => kill(r["id"]));
        }
        s.tables[this.table] = rows.filter((r) => !gone.has(r));
      } else {
        out = rows.filter(match).map((r) => ({ ...r }));
        for (const [c, asc] of [...this.orders].reverse()) {
          out.sort((a, b) => { const x = a[c] as never, y = b[c] as never; return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1); });
        }
      }
      if (this.op !== "select") save(s);
      if (this.op !== "select" && !this.returning) return { data: null, error: null };
      if (this.mode) {
        if (this.mode === "one" && out.length !== 1) throw new Error("Record not found");
        return { data: out[0] ?? null, error: null };
      }
      return { data: out, error: null };
    } catch (e) {
      return { data: null, error: err(e instanceof Error ? e.message : "Something went wrong") };
    }
  }
}

type AuthEvent = "SIGNED_IN" | "SIGNED_OUT" | "USER_UPDATED";
const listeners = new Set<(e: AuthEvent) => void>();
const emit = (e: AuthEvent) => listeners.forEach((l) => l(e));

const auth = {
  async getUser() { const u = currentUser(load()); return { data: { user: u ? publicUser(u) : null }, error: null }; },
  async getSession() { const u = currentUser(load()); return { data: { session: u ? { user: publicUser(u) } : null }, error: null }; },
  async signUp({ email, password, options }: { email: string; password: string; options?: { data?: Record<string, unknown> } }) {
    const s = load();
    const e = email.trim().toLowerCase();
    if (s.users.some((u) => u.email === e)) return { data: { user: null, session: null }, error: err("An account with this email already exists") };
    if (password.length < 8) return { data: { user: null, session: null }, error: err("Password must be at least 8 characters") };
    const meta = options?.data ?? {};
    const u: MockUser = { id: uuid(), email: e, password, user_metadata: meta, created_at: now() };
    s.users.push(u);
    (s.tables["profiles"] ??= []).push({ id: u.id, full_name: meta["full_name"] ?? null, business_name: meta["business_name"] ?? null, country: meta["country"] ?? null, phone: meta["phone"] ?? null, logo_url: null, website: null, support_email: null, verification_status: "unverified", created_at: now() });
    s.session = u.id; save(s); emit("SIGNED_IN");
    return { data: { user: publicUser(u), session: { user: publicUser(u) } }, error: null };
  },
  async signInWithPassword({ email, password }: { email: string; password: string }) {
    const s = load();
    const u = s.users.find((x) => x.email === email.trim().toLowerCase() && x.password === password);
    if (!u) return { data: { user: null, session: null }, error: err("Invalid login credentials") };
    s.session = u.id; save(s); emit("SIGNED_IN");
    return { data: { user: publicUser(u), session: { user: publicUser(u) } }, error: null };
  },
  async updateUser({ password }: { password?: string }) {
    const s = load(); const u = currentUser(s);
    if (!u) return { data: { user: null }, error: err("Sign in required") };
    if (password) { if (password.length < 8) return { data: { user: null }, error: err("Password must be at least 8 characters") }; u.password = password; }
    save(s); emit("USER_UPDATED");
    return { data: { user: publicUser(u) }, error: null };
  },
  async signOut() { const s = load(); s.session = null; save(s); emit("SIGNED_OUT"); return { error: null }; },
  onAuthStateChange(cb: (e: AuthEvent) => void) { listeners.add(cb); return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } }; },
};

async function rpc(name: string, args: Record<string, unknown> = {}) {
  const s = load(); const u = currentUser(s);
  if (!u) return { data: null, error: err("Sign in required") };
  try {
    if (name === "submit_verification") {
      // Mock review: there is no reviewer, so a submitted business is approved straight away.
      const p = (s.tables["profiles"] ?? []).find((r) => r["id"] === u.id);
      if (p && p["verification_status"] !== "verified") p["verification_status"] = "verified";
      save(s); return { data: null, error: null };
    }
    if (name === "issue_api_key") {
      const keys = (s.tables["api_keys"] ??= []);
      const have = keys.find((k) => k["user_id"] === u.id);
      if (have && !args["p_rotate"]) return { data: null, error: null };
      const secret = "sk_live_" + hex(32) + hex(32);
      if (have) Object.assign(have, { secret_hint: secret.slice(-4), rotated_at: now() });
      else keys.push({ user_id: u.id, publishable_key: "pk_live_" + hex(32), secret_hint: secret.slice(-4), rotated_at: now(), created_at: now() });
      save(s); return { data: secret, error: null };
    }
    if (name === "transfer_card_funds") {
      const dir = String(args["p_direction"]); const amount = Number(args["p_amount"]);
      if (!(amount > 0)) throw new Error("Enter an amount above zero");
      const c = (s.tables["virtual_cards"] ?? []).find((r) => r["id"] === args["p_card_id"] && r["user_id"] === u.id);
      if (!c) throw new Error("Card not found");
      if (!isVerified(s, u.id)) throw new Error("Verify your account before transferring card funds");
      if (c["frozen"]) throw new Error("Unfreeze this card before transferring funds");
      const cur = c["currency"];
      const tx = (s.tables["transactions"] ?? []).filter((t) => t["user_id"] === u.id && t["currency"] === cur);
      const tr = (s.tables["card_transfers"] ??= []).filter((t) => t["user_id"] === u.id && t["currency"] === cur);
      const sign = (t: Row) => (t["direction"] === "topup" ? 1 : -1) * Number(t["amount"]);
      const wallet = tx.filter((t) => !t["card_id"]).reduce((a, t) => a + (t["kind"] === "payin" ? 1 : -1) * Number(t["amount"]), 0) - tr.reduce((a, t) => a + sign(t), 0);
      const card = tr.filter((t) => t["card_id"] === c["id"]).reduce((a, t) => a + sign(t), 0) - tx.filter((t) => t["card_id"] === c["id"]).reduce((a, t) => a + (t["kind"] === "payin" ? -1 : 1) * Number(t["amount"]), 0);
      if (dir === "topup" && amount > wallet) throw new Error(`Not enough funds in your ${String(cur)} wallet`);
      if (dir === "pullout" && amount > card) throw new Error("Not enough funds on this card");
      const ref = "CT" + hex(12).toUpperCase();
      s.tables["card_transfers"]!.push({ id: uuid(), user_id: u.id, card_id: c["id"], direction: dir, amount, currency: cur, reference: ref, created_at: now() });
      save(s); return { data: ref, error: null };
    }
    throw new Error(`Unknown action ${name}`);
  } catch (e) { return { data: null, error: err(e instanceof Error ? e.message : "Something went wrong") }; }
}

const readAsDataUrl = (f: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error("Could not read the file")); r.readAsDataURL(f); });

const storage = {
  from(bucket: string) {
    const key = (p: string) => `${bucket}/${p}`;
    return {
      async upload(path: string, file: Blob) {
        try { const s = load(); s.files[key(path)] = await readAsDataUrl(file); save(s); return { data: { path }, error: null }; }
        catch (e) { return { data: null, error: err(e instanceof Error ? e.message : "Upload failed") }; }
      },
      async createSignedUrl(path: string) {
        const url = load().files[key(path)];
        return url ? { data: { signedUrl: url }, error: null } : { data: null, error: err("File not found") };
      },
      async remove(paths: string[]) { const s = load(); paths.forEach((p) => delete s.files[key(p)]); save(s); return { data: [], error: null }; },
    };
  },
};

const client = { auth, rpc, storage, from: (t: string) => new Query(t) };

/** Drop-in for the Supabase browser client, backed by localStorage. */
export const supabase = client as unknown as SupabaseClient<Database>;
/** Unscoped access for the public payment page (reads any business's links in this browser). */
export const mockAdmin = { from: (t: string) => new Query(t, true), storage };
