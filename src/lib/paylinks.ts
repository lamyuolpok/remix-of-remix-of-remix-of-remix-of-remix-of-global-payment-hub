import { z } from "zod";
import { mockAdmin } from "@/lib/mock-db";
import { linkMethods, unlockedFiles } from "@/lib/payments";

type Link = { id: string; title: string; description: string | null; amount: number; currency: string; methods: string[]; content_id: string | null; user_id: string; active: boolean; slug: string };
type Owner = { business_name: string | null; full_name: string | null; country: string | null; verification_status: string };
type Item = { id: string; parent_id: string | null; kind: string; name: string; mime: string | null; size: number | null; storage_path: string | null; user_id: string };

async function find(slug: string) {
  const { data } = await mockAdmin.from("payment_links").select("*").eq("slug", slug).maybeSingle();
  return data as Link | null;
}
async function items(userId: string) {
  const { data } = await mockAdmin.from("content_items").select("*").eq("user_id", userId);
  return (data ?? []) as Item[];
}

/** Only the fields a buyer needs to see on the payment page. */
export async function getPayLink(slug: string) {
  if (!/^[a-z0-9]{4,32}$/.test(slug)) return null;
  const link = await find(slug);
  if (!link || !link.active) return null;
  const { data } = await mockAdmin.from("profiles").select("*").eq("id", link.user_id).maybeSingle();
  const owner = data as Owner | null;
  let content: { name: string; kind: string; files: { name: string; mime: string | null; size: number | null }[] } | null = null;
  if (link.content_id) {
    const all = await items(link.user_id);
    const root = all.find((i) => i.id === link.content_id);
    if (root) content = { name: root.name, kind: root.kind, files: unlockedFiles(all, root.id).map((f) => ({ name: f.name, mime: f.mime, size: f.size })) };
  }
  return {
    title: link.title, description: link.description, amount: Number(link.amount), currency: link.currency,
    methods: linkMethods(link.methods), business: owner?.business_name || owner?.full_name || "Livra merchant",
    country: owner?.country ?? null, verified: owner?.verification_status === "verified", content,
  };
}

const paySchema = z.object({
  slug: z.string().regex(/^[a-z0-9]{4,32}$/), method: z.string().min(1).max(40),
  name: z.string().trim().min(2).max(80), email: z.string().trim().email().max(120), account: z.string().trim().max(60).optional(),
});

/** Records a pay-in for the link owner and returns download links for paid content. */
export async function payLink(input: z.input<typeof paySchema>) {
  const data = paySchema.parse(input);
  const link = await find(data.slug);
  if (!link || !link.active) throw new Error("This payment link is no longer available");
  if (!linkMethods(link.methods).includes(data.method)) throw new Error("This payment method is not accepted here");
  const counterparty = [data.name, data.email, data.account].filter(Boolean).join(" · ");
  const reference = "TX" + crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
  const { error } = await mockAdmin.from("transactions").insert({ user_id: link.user_id, kind: "payin", method: data.method, amount: link.amount, currency: link.currency, counterparty, card_id: null, status: "successful", reference });
  if (error) throw new Error("Payment could not be recorded");
  const files: { name: string; url: string }[] = [];
  if (link.content_id) {
    for (const f of unlockedFiles(await items(link.user_id), link.content_id)) {
      if (!f.storage_path) continue;
      const { data: s } = await mockAdmin.storage.from("content").createSignedUrl(f.storage_path);
      if (s) files.push({ name: f.name, url: s.signedUrl });
    }
  }
  return { reference, files };
}
