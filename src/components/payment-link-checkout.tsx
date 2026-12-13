import { lazy, Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { usePawaPay } from "@/lib/use-pawapay";
import { mobileChoices, paymentChoices } from "@/lib/payment-choices";
import { MethodGrid, WHOP_TILES } from "./method-grid";
import { canonicalAmount, validatePayment, type PaymentOption } from "@/lib/pawapay";
import { checkMobileLink, payMobileLink } from "@/lib/mobile-links.functions";
import { FormSkeleton } from "./skeletons";
const WhopCheckout = lazy(() => import("./whop-checkout"));
type Props = { slug: string; title: string; amount: number; currency: string; payLabel: string; onDone: (o: { state: "paid" | "pending"; reference: string }) => void; onReference: (id: string) => void };
const input = "mt-1 h-11 w-full rounded-[6px] border border-input bg-background px-3 text-sm outline-hidden focus:border-primary";

export function PaymentLinkCheckout(props: Props) {
  const catalogue = usePawaPay();
  const choices = paymentChoices(catalogue.data?.deposits ?? [], props.currency);
  const [picked, setPicked] = useState("");
  const [locked, setLocked] = useState(false);
  const selected = choices.some((o) => o.id === picked) ? picked : choices[0]?.id ?? "";
  const option = mobileChoices(catalogue.data?.deposits ?? [], props.currency).find((o) => `${o.country}:${o.provider}` === selected);
  return <div className="space-y-5">
    {choices.length ? <MethodGrid label="Payment method" value={selected} onChange={setPicked} disabled={locked} tiles={choices.map((c) => WHOP_TILES.find((t) => t.id === c.id) ?? (() => { const o = mobileChoices(catalogue.data?.deposits ?? [], props.currency).find((m) => `${m.country}:${m.provider}` === c.id); return { id: c.id, label: o?.name ?? c.label, hint: "Mobile money", logo: o?.logo || undefined, icon: "mobile" as const }; })())} />
      : <p className="text-sm text-muted-foreground">{catalogue.isLoading ? "Loading payment methods…" : `No payment methods available in ${props.currency}`}</p>}
    {catalogue.isError && <p role="alert" className="text-xs text-destructive">Mobile-money networks could not be loaded. <button type="button" className="underline" onClick={() => void catalogue.refetch()}>Try again</button></p>}
    {WHOP_TILES.some((t) => t.id === selected) ? <Suspense fallback={<FormSkeleton />}><WhopCheckout key={`${props.slug}:${props.currency}:${selected}`} {...props} method={selected} onAttempt={setLocked} /></Suspense> : option ? <MobileLinkCheckout key={selected} {...props} option={option} onAttempt={setLocked} /> : catalogue.isLoading ? <FormSkeleton /> : <p className="text-sm text-muted-foreground">Ask the business for a link in another accepted currency.</p>}
  </div>;
}

function MobileLinkCheckout({ option, onAttempt, ...props }: Props & { option: PaymentOption; onAttempt: (active: boolean) => void }) {
  const start = useServerFn(payMobileLink), check = useServerFn(checkMobileLink);
  const [draft, setDraft] = useState<{ id: string; phone: string; code: string } | null>(null);
  const [active, setActive] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const status = useQuery({ queryKey: ["mobile-link", props.slug, active], enabled: !!active, retry: false,
    queryFn: async () => { const r = await check({ data: { slug: props.slug, id: active } }); if (r.state === "paid") props.onDone({ state: "paid", reference: r.reference }); return r; },
    refetchInterval: (q) => q.state.data?.state === "pending" || !q.state.data ? 10000 : false,
  });
  async function pay(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError("");
    const f = new FormData(e.currentTarget);
    try {
      const next = draft ?? { id: crypto.randomUUID(), phone: validatePayment(option, canonicalAmount(String(props.amount)), String(f.get("phone") ?? "")), code: String(f.get("code") ?? "") };
      setDraft(next); setBusy(true); onAttempt(true);
      await start({ data: { slug: props.slug, confirmed: true, id: next.id, country: option.country, provider: option.provider, currency: props.currency, amount: String(props.amount), phone: next.phone, ...(next.code ? { preAuthorisationCode: next.code } : {}) } });
      setActive(next.id);
      props.onReference(next.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Mobile-money payment failed"); }
    finally { setBusy(false); }
  }
  return <form className="space-y-4" onSubmit={pay}>
    <div className="flex items-center gap-3 rounded-lg bg-muted p-3">{option.logo && <img src={option.logo} alt="" className="h-8 w-16 object-contain" />}<div><p className="text-sm font-semibold">{option.name}</p><p className="text-xs text-muted-foreground">{option.countryName} · {props.currency}</p></div></div>
    <label className="block text-sm font-medium">Mobile number<input name="phone" type="tel" required disabled={!!draft} placeholder={`Full number starting with ${option.prefix}`} className={input} /></label>
    {option.authType === "PREAUTH" && <label className="block text-sm font-medium">Pre-authorisation code<input name="code" required disabled={!!draft} className={input} /></label>}
    {!active && <label className="flex items-start gap-2 text-sm"><input type="checkbox" required className="mt-1" />I approve this {props.amount} {props.currency} mobile-money payment.</label>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {active ? <div className="space-y-3 rounded-lg bg-muted p-4"><p className="text-sm">{status.data?.state === "failed" ? status.data.message : "Approve the payment on your phone. We will confirm it with pawaPay."}</p><p className="break-all font-mono text-xs">Reference: {active}</p>{status.isError && <p role="alert" className="text-sm text-destructive">{status.error instanceof Error ? status.error.message : "Unable to check payment"}</p>}<button type="button" onClick={() => void status.refetch()} disabled={status.isFetching} className="text-sm font-semibold text-primary">{status.isFetching ? "Checking…" : "Check payment status"}</button></div>
      : <button disabled={busy} className="h-12 w-full rounded-lg bg-primary font-semibold text-primary-foreground disabled:opacity-60">{busy ? "Submitting…" : draft ? "Retry same mobile payment" : props.payLabel}</button>}
    <p className="text-xs text-muted-foreground">Do not start a second payment while this request is being confirmed.</p>
  </form>;
}