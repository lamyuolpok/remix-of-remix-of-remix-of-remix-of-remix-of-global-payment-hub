import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Smartphone, Landmark, CreditCard, Wallet, ShieldCheck, Lock, CheckCircle2, Download, FileText, Folder, BadgeCheck } from "lucide-react";
import { getPayLink, payLink } from "@/lib/paylinks.functions";
import { fmt, methodType } from "@/lib/payments";

export const Route = createFileRoute("/pay/$slug")({
  loader: ({ params }) => getPayLink({ data: { slug: params.slug } }),
  head: ({ loaderData }) => {
    const t = loaderData ? `Pay ${loaderData.business} — ${loaderData.title}` : "Payment link unavailable — Livra Payment";
    const d = loaderData ? `Pay ${fmt(loaderData.amount, loaderData.currency)} securely to ${loaderData.business} with Livra Payment.` : "This Livra Payment link is not available.";
    return { meta: [{ title: t }, { name: "description", content: d }, { property: "og:title", content: t }, { property: "og:description", content: d }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] };
  },
  component: PayPage,
});

const ICON = { mobile: Smartphone, bank: Landmark, card: CreditCard, other: Wallet };

function PayPage() {
  const link = Route.useLoaderData();
  const { slug } = Route.useParams();
  const pay = useServerFn(payLink);
  const [method, setMethod] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<{ reference: string; files: { name: string; url: string }[] } | null>(null);

  if (!link) return (
    <main className="grid min-h-screen place-items-center bg-background p-6 text-center">
      <div><h1 className="text-2xl font-bold">This payment link is unavailable</h1><p className="mt-2 text-muted-foreground">It may have been switched off by the business.</p><Link to="/" className="mt-6 inline-flex rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground">Go to Livra Payment</Link></div>
    </main>
  );
  const type = method ? methodType(method) : null;
  const accountLabel = type === "mobile" ? "Mobile money number" : type === "bank" ? "Bank account / reference" : type === "card" ? "Last 4 digits of card" : "Account reference";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (!method) { setErr("Choose how you want to pay"); return; }
    if (type === "card" && !/^\d{4}$/.test(f["account"] ?? "")) { setErr("Enter only the last 4 digits of your card"); return; }
    setErr(""); setBusy(true);
    try { setDone(await pay({ data: { slug, method, name: f["name"] ?? "", email: f["email"] ?? "", account: f["account"] ?? "" } })); }
    catch (x) { setErr(x instanceof Error ? x.message : "Payment failed"); }
    finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-10 lg:py-12">
        <section className="relative overflow-hidden rounded-3xl bg-auth-panel p-6 text-primary-foreground sm:p-10">
          <div className="flex items-center gap-2 font-bold"><span className="grid h-8 w-8 place-items-center rounded-[6px] bg-accent text-accent-foreground">L</span>LIVRA PAYMENT</div>
          <p className="mt-10 text-sm uppercase tracking-widest opacity-80">You are paying</p>
          <h1 className="mt-2 flex items-center gap-2 text-2xl font-bold sm:text-3xl">{link.business}{link.verified && <BadgeCheck className="h-6 w-6 text-accent" aria-label="Verified business" />}</h1>
          <div className="mt-8 rounded-2xl bg-background/10 p-5 backdrop-blur">
            <p className="text-sm opacity-80">{link.title}</p>
            <p className="mt-1 text-4xl font-bold tracking-tight">{fmt(link.amount, link.currency)}</p>
            {link.description && <p className="mt-3 text-sm leading-relaxed opacity-90">{link.description}</p>}
          </div>
          {link.content && (
            <div className="mt-5 rounded-2xl bg-background/10 p-5">
              <p className="flex items-center gap-2 font-semibold">{link.content.kind === "folder" ? <Folder className="h-4 w-4" /> : <FileText className="h-4 w-4" />}{link.content.name}</p>
              <p className="mt-1 text-xs opacity-80">{link.content.files.length} file{link.content.files.length === 1 ? "" : "s"} unlocked after payment</p>
              <ul className="mt-3 max-h-40 space-y-1 overflow-auto text-sm">{link.content.files.map((f, i) => <li key={i} className="flex items-center gap-2 truncate opacity-90"><Lock className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{f.name}</span></li>)}</ul>
            </div>
          )}
          <p className="mt-8 flex items-center gap-2 text-xs opacity-80"><ShieldCheck className="h-4 w-4" />Secured by Livra Payment</p>
        </section>

        <section className="rounded-3xl bg-card p-6 sm:p-8">
          {done ? (
            <div className="text-center">
              <CheckCircle2 className="mx-auto h-14 w-14 text-primary" />
              <h2 className="mt-4 text-2xl font-bold">Payment successful</h2>
              <p className="mt-1 text-muted-foreground">{fmt(link.amount, link.currency)} paid to {link.business}</p>
              <p className="mt-3 inline-flex rounded-full bg-secondary px-3 py-1 font-mono text-xs">Ref {done.reference}</p>
              {done.files.length > 0 && (
                <div className="mt-6 text-left"><h3 className="font-semibold">Your files</h3><p className="text-xs text-muted-foreground">Links work for 24 hours.</p>
                  <ul className="mt-3 divide-y divide-border rounded-[8px] border border-border">{done.files.map((f, i) => (
                    <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3"><span className="truncate text-sm">{f.name}</span><a href={f.url} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"><Download className="h-3.5 w-3.5" />Download</a></li>
                  ))}</ul></div>
              )}
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-6">
              <div><h2 className="text-xl font-bold">Your information</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <label className="text-sm">Full name<input name="name" required minLength={2} className="mt-1 w-full rounded-[6px] border border-input bg-background px-3 py-2.5 text-sm outline-hidden focus:ring-2 focus:ring-ring" /></label>
                  <label className="text-sm">Email<input name="email" type="email" required className="mt-1 w-full rounded-[6px] border border-input bg-background px-3 py-2.5 text-sm outline-hidden focus:ring-2 focus:ring-ring" /></label>
                </div>
              </div>
              <div><h2 className="text-xl font-bold">Amount</h2>
                <div className="mt-3 flex items-baseline justify-between rounded-[8px] bg-secondary px-4 py-3"><span className="text-sm text-muted-foreground">{link.title}</span><span className="text-lg font-bold">{fmt(link.amount, link.currency)}</span></div>
              </div>
              <div><h2 className="text-xl font-bold">Payment method</h2>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {link.methods.map((m) => { const I = ICON[methodType(m)]; return (
                    <button type="button" key={m} onClick={() => setMethod(m)} aria-pressed={method === m}
                      className={`flex min-h-20 flex-col items-start justify-between rounded-[8px] border p-3 text-left text-sm font-medium transition ${method === m ? "border-primary bg-primary/10 ring-2 ring-primary" : "border-border hover:border-primary/60"}`}>
                      <I className="h-5 w-5 text-primary" />{m}
                    </button>); })}
                </div>
              </div>
              {method && <label className="block text-sm">{accountLabel}<input name="account" required inputMode={type === "card" || type === "mobile" ? "numeric" : "text"} maxLength={type === "card" ? 4 : 60} className="mt-1 w-full rounded-[6px] border border-input bg-background px-3 py-2.5 text-sm outline-hidden focus:ring-2 focus:ring-ring" /></label>}
              {err && <p className="text-sm text-destructive">{err}</p>}
              <button disabled={busy} className="w-full rounded-full bg-primary px-5 py-3.5 text-base font-semibold text-primary-foreground disabled:opacity-60">{busy ? "Processing…" : `Pay ${fmt(link.amount, link.currency)}`}</button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
