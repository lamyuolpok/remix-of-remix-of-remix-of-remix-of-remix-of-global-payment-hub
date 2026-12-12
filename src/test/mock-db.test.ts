import { beforeEach, describe, expect, it } from "vitest";
import { supabase } from "@/lib/mock-db";

const signUp = () => supabase.auth.signUp({ email: `a${Math.random()}@x.com`, password: "longenough1", options: { data: { business_name: "Acme" } } });

describe("mock backend", () => {
  beforeEach(() => localStorage.clear());

  it("creates a signed-in account with a business profile", async () => {
    const { data } = await signUp();
    expect(data.session).not.toBeNull();
    const p = await supabase.from("profiles").select("*").maybeSingle();
    expect(p.data?.business_name).toBe("Acme");
  });

  it("blocks payouts until the business is verified, pay-ins always work", async () => {
    await signUp();
    const payin = await supabase.from("transactions").insert({ kind: "payin", method: "M-Pesa", amount: 100, currency: "KES" });
    expect(payin.error).toBeNull();
    const out = await supabase.from("transactions").insert({ kind: "payout", method: "M-Pesa", amount: 10, currency: "KES" });
    expect(out.error).not.toBeNull();
    await supabase.rpc("submit_verification");
    const ok = await supabase.from("transactions").insert({ kind: "payout", method: "Bank transfer", amount: 10, currency: "KES" }).select("status").single();
    expect(ok.data?.status).toBe("with bank");
  });

  it("keeps each account's records private", async () => {
    await signUp();
    await supabase.from("bills").insert({ name: "Rent", category: "Other", country: "KE", currency: "KES" });
    await supabase.auth.signOut();
    await signUp();
    const { data } = await supabase.from("bills").select("*");
    expect(data).toEqual([]);
  });
});
