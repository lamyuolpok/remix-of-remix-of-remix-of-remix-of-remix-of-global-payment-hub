import { useEffect, useMemo, useRef, useState } from "react";
import { BrandingElement, PaymentElement, Payments, WhopElements, usePayments, useWhop } from "@whop/elements-react";
import { loadWhop } from "@whop/elements";
import type { PaymentRequestResource } from "@whop/elements/payments";
import { useServerFn } from "@tanstack/react-start";
import { Lock } from "lucide-react";
import { WHOP_ACCOUNT_ID, minorUnits } from "@/lib/whop";
import { chargePayLink, chargeWhopDeposit, payLinkState, whopDepositState } from "@/lib/whop.functions";

type Outcome = { state: "paid" | "pending"; reference: string };
type Props = { slug?: string; target?: "link" | "deposit"; title: string; amount: number; currency: string; payLabel: string; onDone: (o: Outcome) => void; onAttempt?: (active: boolean) => void; method?: string };
type Wallet = "apple_pay" | "google_pay";
const WALLET_NAME: Record<Wallet, string> = { apple_pay: "Apple Pay", google_pay: "Google Pay" };

/** Our page owns the layout and pay action. Whop's secure fields resolve the
 * account/currency/amount/device matrix, including eligible non-card methods. */
export default function WhopCheckout(props: Props) {
  const elements = useMemo(() => loadWhop(), []);
  const returnUrl = typeof window === "undefined" ? "" : props.target === "deposit" ? `${window.location.origin}/dashboard?tab=deposit` : `${window.location.origin}/pay/${props.slug}`;
  return <WhopElements elements={elements} appearance={{ theme: { appearance: "light", accentColor: "iris", grayColor: "slate" } }}>
    <Payments accountId={WHOP_ACCOUNT_ID} currency={props.currency.toLowerCase()} amount={minorUnits(props.amount, props.currency)} returnUrl={returnUrl}>
      <Form {...props} />
    </Payments>
  </WhopElements>;
}

function Form({ slug = "", target = "link", title, amount, currency, payLabel, onDone, onAttempt, method = "card" }: Props) {
  const wallet: Wallet | null = method === "apple_pay" || method === "google_pay" ? method : null;
  const payments = usePayments();
  const whop = useWhop();
  const chargeLink = useServerFn(chargePayLink), chargeDeposit = useServerFn(chargeWhopDeposit);
  const linkState = useServerFn(payLinkState), depositState = useServerFn(whopDepositState);
  const [complete, setComplete] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [wallets, setWallets] = useState<{ type: Wallet; art?: { color: string; image: string } | undefined }[] | null>(null);
  const request = useRef<PaymentRequestResource | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const attempt = useRef<{ token: string; email?: string | undefined } | null>(null);

  useEffect(() => {
    if (!whop) return;
    let live = true;
    const pr = whop.payments.paymentRequest.create({ accountId: WHOP_ACCOUNT_ID, currency: currency.toLowerCase(), amount: minorUnits(amount, currency), lineItems: [{ label: title, amount: minorUnits(amount, currency) }] });
    request.current = pr;
    pr.canMakePayment({ types: ["apple_pay", "google_pay"] }).then((a) => {
      if (!live) return;
      const order = (a.order ?? ["apple_pay", "google_pay"]).filter((t): t is Wallet => t !== "paypal_express");
      setWallets(order.filter((t) => t === "apple_pay" ? a.applePay : a.googlePay).map((t) => ({ type: t, art: a.wallets?.[t]?.button?.dark })));
    }).catch(() => { if (live) setWallets([]); });
    return () => { live = false; };
  }, [whop, amount, currency, title]);

  async function settle(token: string, email?: string) {
    if (!whop) throw new Error("Payment fields are still loading");
    attempt.current = { token, email };
    onAttempt?.(true);
    const payment = target === "deposit"
      ? await chargeDeposit({ data: { amount, currency, token, ...(email ? { email } : {}) } })
      : await chargeLink({ data: { slug, token, ...(email ? { email } : {}) } });
    if (payment.status !== "paid" && payment.clientSecret) {
      const step = await whop.payments.handleNextAction({ clientSecret: payment.clientSecret });
      if (step.redirected) return;
      if (step.status !== "succeeded" && step.status !== "processing") {
        attempt.current = null;
        onAttempt?.(false);
        throw new Error(step.lastPaymentError?.message ?? "The payment was not completed.");
      }
    }
    for (let i = 0; i < 8; i++) {
      const s = target === "deposit" ? await depositState({ data: { id: payment.id } }) : await linkState({ data: { slug, id: payment.id } });
      if (s.state === "paid") return onDone({ state: "paid", reference: s.reference });
      if (s.state === "failed") { attempt.current = null; onAttempt?.(false); throw new Error(s.message || "The payment did not go through."); }
      await new Promise((r) => setTimeout(r, 1500));
    }
    onDone({ state: "pending", reference: payment.id });
  }
  const fail = (x: unknown) => {
    if ((x as { code?: string } | null)?.code !== "payment_request_cancelled") setErr(x instanceof Error && x.message ? x.message : "The payment did not go through. Please try again.");
  };
  function payWallet(type: Wallet) {
    if (!request.current || busy) return;
    setErr("");
    const email = emailRef.current?.value.trim();
    if (attempt.current) { setBusy(type); settle(attempt.current.token, attempt.current.email).catch(fail).finally(() => setBusy("")); return; }
    // Native wallet sheets must open within the click, before awaiting anything.
    const sheet = request.current.show(type, email ? { email } : undefined);
    setBusy(type);
    sheet.then((r) => settle(r.ctok, r.payer.email ?? email)).catch(fail).finally(() => setBusy(""));
  }
  async function pay(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!payments || busy) return;
    setErr(""); setBusy("payment");
    try {
      if (attempt.current) await settle(attempt.current.token, attempt.current.email);
      else {
        const email = emailRef.current?.value.trim() ?? "";
        const { confirmationToken } = await payments.createConfirmationToken({ billingDetails: { email } });
        await settle(confirmationToken, email);
      }
    } catch (x) { fail(x); }
    finally { setBusy(""); }
  }
  return <form onSubmit={pay} className="space-y-5">
    <label className="block text-sm font-medium">Email<input ref={emailRef} name="email" type="email" autoComplete="email" required placeholder="you@example.com" className="mt-1 h-11 w-full rounded-[6px] border border-input bg-background px-3 text-sm outline-hidden focus:border-primary focus:ring-2 focus:ring-ring/30" /></label>
    {wallet ? (wallets === null ? <div className="h-12 animate-pulse rounded-lg bg-muted" /> : wallets.filter((w) => w.type === wallet).map((w) => <button key={w.type} type="button" disabled={!!busy} onClick={() => payWallet(w.type)} aria-label={`Pay with ${WALLET_NAME[w.type]}`} style={{ background: w.art?.color ?? "#000" }} className="flex h-12 w-full items-center justify-center rounded-lg text-base font-semibold text-white transition hover:opacity-90 disabled:opacity-60">{busy === w.type ? "Processing…" : w.art ? <img src={w.art.image} alt="" className="h-6" /> : WALLET_NAME[w.type]}</button>)[0] ?? <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{WALLET_NAME[wallet]} isn't available on this device or browser. Choose Card instead.</p>)
    : <div><p className="mb-2 text-sm font-medium">{method === "bank" ? "Bank details" : "Card details"}</p><PaymentElement layout="horizontal" separated wallets={{ applePay: "never", googlePay: "never", payPal: "never" }} fields={{ billingDetails: "minimal" }} onChange={(e) => setComplete(e.complete)} onError={(e) => setErr(e.message)} fallback={<div className="h-40 animate-pulse rounded-lg bg-muted" />} /></div>}
    {err && <p role="alert" className="rounded-[6px] bg-destructive/10 px-3 py-2 text-sm text-destructive">{err}</p>}
    {!wallet && <button disabled={(!complete && !attempt.current) || !!busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary text-base font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60"><Lock className="h-4 w-4" />{busy === "payment" ? "Processing…" : attempt.current ? "Retry same payment" : payLabel}</button>}
    <BrandingElement />
  </form>;
}
