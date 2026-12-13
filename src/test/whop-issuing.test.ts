import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cardsOverview, issueCard } from "@/lib/whop.server";
import { WHOP_ACCOUNT_ID, whopCardName, issueCardInput } from "@/lib/whop";

const session = { uid: "verified-business", token: "test-session" };
const input = { label: "Shopping", amount: 10, key: "e1e013e9-238d-4c50-aa68-1fc6f8328b31" };
const created = { id: "icrd_test123456", name: whopCardName(input.label, session.uid, input.key), status: "active", issued: true, last4: "4321", expiration_month: "12", expiration_year: "2030", limit: { amount: 10, frequency: "one_time" }, created_at: "2026-12-13T00:00:00Z" };
let verified: boolean;
let cards: typeof created[];
let paid: number;
let pending: boolean;
let posts: Record<string, unknown>[];
let unsafeLimit: boolean;
let frozen: boolean;

beforeEach(() => {
  verified = true; cards = []; paid = 10; pending = false; posts = []; unsafeLimit = false; frozen = false;
  vi.stubEnv("UDC_WHOP_API_KEY", "test-connection-key");
  vi.stubEnv("LOVABLE_API_KEY", "test-gateway-key");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    let data: unknown;
    if (u.hostname === "firestore.googleapis.com") data = { fields: { verification_status: { stringValue: verified ? "verified" : "pending" } } };
    else if (u.pathname.endsWith("/accounts/me")) data = { owner: { id: "user_platformOwner", name: "Platform Owner" } };
    else if (u.pathname.endsWith("/payments")) data = { data: [{ id: "pay_test", status: "paid", total: { amount: String(paid) }, currency: "usd", metadata: { livra_owner: session.uid } }] };
    else if (u.pathname.endsWith("/card_transactions")) data = { data: [] };
    else if (u.pathname.endsWith("/cards") && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push(body);
      cards.push({ ...created, limit: { amount: Number(body["spend_limit"]), frequency: unsafeLimit ? "monthly" : "one_time" }, issued: !pending, status: pending ? "pending" : "active" });
      data = cards[0];
    } else if (u.pathname.endsWith("/cards")) data = { data: cards };
    else if (u.pathname.endsWith(`/${created.id}`) && init?.method === "PATCH") { frozen = JSON.parse(String(init.body))["frozen"] === true; data = {}; }
    else throw new Error(`Unexpected request: ${u.pathname}`);
    return new Response(JSON.stringify(data), { status: 200 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("real Whop issuing", () => {
  it("issues a new card through Whop under the agreed owner identity, rather than topping up", async () => {
    const r = await issueCard(session, input);
    expect(r.id).toBe(created.id);
    expect(r.issued).toBe(true);
    expect(posts).toEqual([{ account_id: WHOP_ACCOUNT_ID, assigned_user_id: "user_platformOwner", name: created.name, spend_limit: 10, spend_limit_frequency: "one_time" }]);
  });
  it("refuses unverified businesses before issuing anything", async () => {
    verified = false;
    await expect(issueCard(session, input)).rejects.toThrow("Verify your business");
    expect(posts).toHaveLength(0);
  });
  it("refuses limits beyond the business's confirmed funds", async () => {
    paid = 9;
    await expect(issueCard(session, input)).rejects.toThrow("Not enough funds");
    expect(posts).toHaveLength(0);
  });
  it("finds the original issued card when the same request is retried after its funds were reserved", async () => {
    await issueCard(session, input);
    const r = await issueCard(session, input);
    expect(r.id).toBe(created.id);
    expect(posts).toHaveLength(1);
  });
  it("returns real cards without needing a local design record and never returns another user's cards", async () => {
    cards = [created, { ...created, id: "icrd_other123456", name: whopCardName("Other", "other-business") }];
    const r = await cardsOverview(session);
    expect(r.cards.map((c) => c.id)).toEqual([created.id]);
    expect(r.cards[0]?.balance).toBe(10);
  });
  it("does not call a pending Whop card issued", async () => {
    pending = true;
    const r = await issueCard(session, input);
    expect(r.issued).toBe(false);
    expect(r.status).toBe("pending");
  });
  it("rejects invalid initial limits before a request reaches Whop", () => {
    expect(issueCardInput.safeParse({ ...input, amount: 0 }).success).toBe(true);
    expect(issueCardInput.safeParse({ ...input, amount: -1 }).success).toBe(false);
    expect(issueCardInput.safeParse({ ...input, amount: 1.005 }).success).toBe(false);
    expect(issueCardInput.safeParse({ ...input, amount: 1 }).success).toBe(true);
  });
  it("creates a real zero-limit card even with zero available funds", async () => {
    paid = 0;
    const r = await issueCard(session, { ...input, amount: 0 });
    expect(r.id).toBe(created.id);
    expect(r.loaded).toBe(0);
    expect(r.balance).toBe(0);
    expect(posts[0]?.["spend_limit"]).toBe(0);
    expect(posts).toHaveLength(1);
  });
  it("freezes a zero-balance card if Whop does not confirm its zero one-time spend limit", async () => {
    paid = 0; unsafeLimit = true;
    await expect(issueCard(session, { ...input, amount: 0 })).rejects.toThrow("frozen for safety");
    expect(frozen).toBe(true);
  });
});