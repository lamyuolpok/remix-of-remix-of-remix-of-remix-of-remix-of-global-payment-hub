import { lazy, Suspense, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useSearch } from "@tanstack/react-router";
import { useEffect } from "react";
import { WHOP_CURRENCIES, paymentIdSchema } from "@/lib/whop";
import { whopDepositState } from "@/lib/whop.functions";
import { fmt } from "@/lib/payments";
import { PawaPayMoney } from "./pawapay-payments";
import { FormSkeleton } from "./skeletons";
import { MethodGrid, WHOP_TILES } from "./method-grid";
const WhopCheckout = lazy(() => import("./whop-checkout"));
const input = "mt-1 h-11 w-full rounded-[6px] border border-input bg-background px-3 text-sm outline-hidden focus:border-primary";

export function DepositPayments({ country, verified }: { country: string; verified: boolean }) {
  const [method, setMethod] = useState("mobile");
  const [currency, setCurrency] = useState("USD");
  const [amount, setAmount] = useState("");
  const [checkout, setCheckout] = useState<{ amount: number; currency: string } | null>(null);
  const [result, setResult] = useState<{ state: string; reference: string } | null>(null);
  const [error, setError] = useState("");
  const check = useServerFn(whopDepositState);
  const qc = useQueryClient();
  const search = useSearch({ from: "/_authenticated/dashboard" });
  const returned = paymentIdSchema.safeParse(search.payment).success ? search.payment : undefined;
  useEffect(() => {
    if (!returned) return;
    let live = true;
    setMethod("card");
    check({ data: { id: returned } }).then((r) => { if (live) { setResult(r); void qc.invalidateQueries({ queryKey: ["transactions"] }); void qc.invalidateQueries({ queryKey: ["real-cards"] }); } }).catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : "Unable to confirm deposit"); });
    return () => { live = false; };
  }, [returned, check, qc]);
  return <div className="space-y-4">
    <div className="rounded-xl bg-card p-5"><p className="mb-3 text-sm font-semibold">Deposit payment method</p><MethodGrid label="Deposit payment method" value={method} disabled={!!checkout || !!result} onChange={(v) => { if (!checkout && !result) setMethod(v); }} tiles={[...WHOP_TILES, { id: "mobile", label: "Mobile money", hint: "MTN, M-Pesa, Airtel & more", icon: "mobile" }]} /></div>
    {method === "mobile" ? <PawaPayMoney kind="payin" country={country} verified={verified} /> : <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"><section className="min-w-0 rounded-xl bg-card p-5">
      <h2 className="font-semibold">Deposit with {WHOP_TILES.find((t) => t.id === method)?.label}</h2>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {result ? <div className="mt-5 space-y-3"><h3 className="text-lg font-semibold">{result.state === "paid" ? "Deposit confirmed by Whop" : result.state === "failed" ? "Deposit failed" : "Deposit is being confirmed"}</h3><p className="break-all font-mono text-xs">Reference: {result.reference}</p>{result.state === "pending" && <button className="text-sm text-primary" onClick={() => check({ data: { id: result.reference } }).then((r) => { setResult(r); void qc.invalidateQueries({ queryKey: ["transactions"] }); void qc.invalidateQueries({ queryKey: ["real-cards"] }); }).catch((e: Error) => setError(e.message))}>Check deposit status</button>}<p className="text-sm text-muted-foreground">Only payments confirmed by Whop appear in your transactions and balance.</p></div>
      : checkout ? <div className="mt-5"><p className="mb-4 text-xl font-semibold">{fmt(checkout.amount, checkout.currency)}</p><Suspense fallback={<FormSkeleton />}><WhopCheckout key={method} method={method} target="deposit" title="Wallet deposit" amount={checkout.amount} currency={checkout.currency} payLabel={`Deposit ${fmt(checkout.amount, checkout.currency)}`} onDone={(r) => { setResult(r); void qc.invalidateQueries({ queryKey: ["transactions"] }); void qc.invalidateQueries({ queryKey: ["real-cards"] }); }} /></Suspense></div>
      : <form className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); if (!(Number(amount) > 0)) { setError("Enter a positive deposit amount"); return; } setError(""); setCheckout({ amount: Number(amount), currency }); }}>
        <label className="block text-sm font-medium">Deposit currency<select aria-label="Deposit currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className={input}>{[...WHOP_CURRENCIES].map((c) => <option key={c} value={c.toUpperCase()}>{c.toUpperCase()}</option>)}</select></label>
        <label className="block text-sm font-medium">Deposit amount<input type="number" min="0.01" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className={input} /></label>
        <button className="h-11 w-full rounded-full bg-primary font-semibold text-primary-foreground">Continue to payment</button>
      </form>}
    </section><aside className="rounded-xl bg-card p-5"><h2 className="font-semibold">Secure deposit</h2><p className="mt-3 text-sm text-muted-foreground">Pay right here — you won't leave Livra Payment. Apple Pay and Google Pay work on devices that support them.</p><p className="mt-3 text-sm text-muted-foreground">Card and bank details are entered in secure fields and are never stored by Livra Payment.</p></aside></div>}
  </div>;
}