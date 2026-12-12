import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { linkMethods, unlockedFiles } from "@/lib/payments";

/** Public: only the fields a buyer needs to see on the payment page. */
export const getPayLink = createServerFn({ method: "GET" })
  .inputValidator((d: { slug: string }) => z.object({ slug: z.string().regex(/^[a-z0-9]{4,32}$/) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: link } = await supabaseAdmin.from("payment_links").select("title, description, amount, currency, methods, content_id, user_id, active").eq("slug", data.slug).maybeSingle();
    if (!link || !link.active) return null;
    const { data: owner } = await supabaseAdmin.from("profiles").select("business_name, full_name, country, verification_status").eq("id", link.user_id).maybeSingle();
    let content: { name: string; kind: string; files: { name: string; mime: string | null; size: number | null }[] } | null = null;
    if (link.content_id) {
      const { data: items } = await supabaseAdmin.from("content_items").select("id, parent_id, kind, name, mime, size").eq("user_id", link.user_id);
      const root = (items ?? []).find((i) => i.id === link.content_id);
      if (root) content = { name: root.name, kind: root.kind, files: unlockedFiles(items ?? [], root.id).map((f) => ({ name: f.name, mime: f.mime, size: f.size })) };
    }
    return {
      title: link.title, description: link.description, amount: Number(link.amount), currency: link.currency,
      methods: linkMethods(link.methods), business: owner?.business_name || owner?.full_name || "Livra merchant",
      country: owner?.country ?? null, verified: owner?.verification_status === "verified", content,
    };
  });

/** Records a pay-in for the link owner and returns download links for paid content. */
export const payLink = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    slug: z.string().regex(/^[a-z0-9]{4,32}$/), method: z.string().min(1).max(40),
    name: z.string().trim().min(2).max(80), email: z.string().trim().email().max(120), account: z.string().trim().max(60).optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: link } = await supabaseAdmin.from("payment_links").select("id, title, amount, currency, methods, content_id, user_id, active").eq("slug", data.slug).maybeSingle();
    if (!link || !link.active) throw new Error("This payment link is no longer available");
    if (!linkMethods(link.methods).includes(data.method)) throw new Error("This payment method is not accepted here");
    const counterparty = [data.name, data.email, data.account].filter(Boolean).join(" · ");
    const { data: tx, error } = await supabaseAdmin.from("transactions").insert({ user_id: link.user_id, kind: "payin", method: data.method, amount: link.amount, currency: link.currency, counterparty }).select("reference").single();
    if (error) throw new Error("Payment could not be recorded");
    let files: { name: string; url: string }[] = [];
    if (link.content_id) {
      const { data: items } = await supabaseAdmin.from("content_items").select("id, parent_id, kind, name, storage_path").eq("user_id", link.user_id);
      const paid = unlockedFiles(items ?? [], link.content_id).filter((f) => f.storage_path);
      files = (await Promise.all(paid.map(async (f) => {
        const { data: s } = await supabaseAdmin.storage.from("content").createSignedUrl(f.storage_path!, 60 * 60 * 24, { download: f.name });
        return s ? { name: f.name, url: s.signedUrl } : null;
      }))).filter((x): x is { name: string; url: string } => x !== null);
    }
    return { reference: tx.reference, files };
  });
