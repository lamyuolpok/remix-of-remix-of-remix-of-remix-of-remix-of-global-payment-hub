import { useEffect, useMemo, useRef, useState } from "react";
import { BrandingElement, CardCvcElement, CardExpiryElement, CardFields, CardNumberElement, Payments, WhopElements, usePayments, useWhop } from "@whop/elements-react";
import { loadWhop } from "@whop/elements";
import type { PaymentRequestResource } from "@whop/elements/payments";
import { Lock } from "lucide-react";
import { DIAL_COUNTRIES } from "@/lib/phone";
import { WHOP_ACCOUNT_ID, minorUnits } from "@/lib/whop";
import { chargePayLink, payLinkState } from "@/lib/whop.functions";

type Outcome = { state: "paid" | "pending"; reference: string };
type Props = { slug: string; title: string; amount: number; currency: string; payLabel: string; onDone: (o: Outcome) => void };
type Wallet = "apple_pay" | "google_pay";
const WALLET_NAME: Record<Wallet, string> = { apple_pay: "Apple Pay", google_pay: "Google Pay" };

const regions = new Intl.DisplayNames(["en"], { type: "region" });
const BILLING_COUNTRIES = DIAL_COUNTRIES.map((c) => ({ code: c.code as string, name: regions.of(c.code) ?? c.code })).sort((a, b) => a.name.localeCompare(b.name));

const field = "mt-1 h-11 w-full rounded-[6px] border border-input bg-background px-3 text-sm outline-hidden transition focus:border-primary focus:ring-2 focus:ring-ring/30";
const label = "block text-sm font-medium";

/** Card, Apple Pay and Google Pay for one payment link, in our own layout. Card data stays in Whop's secure fields. */
export default function WhopCheckout(props: Props) {
  const elements = useMemo(() => loadWhop(), []);
  return (
    <WhopElements elements={elements} appearance={{ theme: { appearance: "light", accentColor: "iris", grayColor: "slate" } }}>
      <Payments accountId={WHOP_ACCOUNT_ID} currency={props.currency.toLowerCase()} amount={minorUnits(props.amount, props.currency)} returnUrl={typeof window === "undefined" ? "" : `${window.location.origin}/pay/${props.slug}`}>
        <Form {...props} />
      </Payments>
    </WhopElements>
  );
}

function Form({ slug, title, amount, currency, payLabel, onDone }: Props) {
  const payments = usePayments();
  const whop = useWhop();
  const [cardReady, setCardReady] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [wallets, setWallets] = useState<{ type: Wallet; art?: { color: string; image: string } | undefined }[] | null>(null);
  const request = useRef<PaymentRequestResource | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  // Ask which wallets this device can pay with before showing any wallet button.
  useEffect(() => {
    if (!whop) return;
    let live = true;
    const pr = whop.payments.paymentRequest.create({ accountId: WHOP_ACCOUNT_ID, currency: currency.toLowerCase(), amount: minorUnits(amount, currency), lineItems: [{ label: title, amount: minorUnits(amount, currency) }] });
    request.current = pr;
    pr.canMakePayment({ types: ["apple_pay", "google_pay"] }).then((a) => {
      if (!live) return;
      const order = (a.order ?? ["apple_pay", "google_pay"]).filter((t): t is Wallet => t !== "paypal_express");
      setWallets(order.filter((t) => (t === "apple_pay" ? a.applePay : a.googlePay)).map((t) => ({ type: t, art: a.wallets?.[t]?.button?.dark })));
    }).catch(() => { if (live) setWallets([]); });
    return () => { live = false; };
  }, [whop, amount, currency, title]);

  /** Charges the token on the server, finishes any bank step, then asks the server whether Whop confirmed it. */
  async function settle(token: string, email?: string) {
    if (!whop) throw new Error("Payment fields are still loading");
    const payment = await chargePayLink({ data: { slug, token, ...(email ? { email } : {}) } });
    if (payment.status !== "paid") {
      const step = await whop.payments.handleNextAction({ clientSecret: payment.clientSecret });
      if (step.redirected) return;
      if (step.status !== "succeeded" && step.status !== "processing") throw new Error(step.lastPaymentError?.message ?? "The payment was not completed. You were not charged.");
    }
    for (let i = 0; i < 8; i++) {
      const s = await payLinkState({ data: { slug, id: payment.id } });
      if (s.state === "paid") return onDone({ state: "paid", reference: s.reference });
      if (s.state === "failed") throw new Error(s.message || "The payment did not go through. You were not charged.");
      await new Promise((r) => setTimeout(r, 1500));
    }
    onDone({ state: "pending", reference: payment.id });
  }
  const fail = (x: unknown) => {
    const code = (x as { code?: string } | null)?.code;
    if (code !== "payment_request_cancelled") setErr(x instanceof Error && x.message ? x.message : "The payment did not go through. Please try again.");
  };

  function payWallet(type: Wallet) {
    if (!request.current || busy) return;
    setErr("");
    const email = emailRef.current?.value.trim();
    // The sheet must open inside the click itself, before anything is awaited.
    const sheet = request.current.show(type, email ? { email } : undefined);
    setBusy(type);
    sheet.then((r) => settle(r.ctok, r.payer.email ?? email)).catch(fail).finally(() => setBusy(""));
  }

  async function payCard(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!payments || busy) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setErr(""); setBusy("card");
    try {
      const { confirmationToken } = await payments.createConfirmationToken({ billingDetails: { email: f["email"] ?? "", name: f["name"] ?? "", address: { country: f["country"] ?? "", line1: f["line1"] ?? "", postal_code: f["postal"] ?? "" } } });
      await settle(confirmationToken, f["email"]);
    } catch (x) { fail(x); }
    finally { setBusy(""); }
  }

  return (
    <form onSubmit={payCard} className="space-y-5">
      {wallets === null ? <div className="h-12 animate-pulse rounded-[8px] bg-muted" /> : wallets.length > 0 && (
        <div className="space-y-2">
          {wallets.map((w) => (
            <button key={w.type} type="button" disabled={!!busy} onClick={() => payWallet(w.type)} aria-label={`Pay with ${WALLET_NAME[w.type]}`} style={{ background: w.art?.color ?? "#000" }}
              className="flex h-12 w-full items-center justify-center rounded-[8px] text-base font-semibold text-white transition hover:opacity-90 disabled:opacity-60">
              {busy === w.type ? "Processing…" : w.art ? <img src={w.art.image} alt="" className="h-6" /> : WALLET_NAME[w.type]}
            </button>
          ))}
          <div className="flex items-center gap-3 pt-2 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />Or pay with card<span className="h-px flex-1 bg-border" /></div>
        </div>
      )}

      <label className={label}>Email<input ref={emailRef} name="email" type="email" autoComplete="email" required placeholder="you@example.com" className={field} /></label>

      <div>
        <p className={label}>Card information</p>
        <CardFields onChange={(c) => setCardReady(c.complete)}>
          <div className="mt-1 grid grid-cols-2 gap-2">
            <CardNumberElement className="col-span-2 min-h-11" fallback={<div className="h-11 animate-pulse rounded-[6px] bg-muted" />} />
            <CardExpiryElement className="min-h-11" fallback={<div className="h-11 animate-pulse rounded-[6px] bg-muted" />} />
            <CardCvcElement className="min-h-11" fallback={<div className="h-11 animate-pulse rounded-[6px] bg-muted" />} />
          </div>
        </CardFields>
      </div>

      <label className={label}>Name on card<input name="name" autoComplete="cc-name" required minLength={2} maxLength={80} className={field} /></label>

      <div>
        <p className={label}>Billing address</p>
        <select name="country" aria-label="Country" autoComplete="country" required defaultValue="" className={field}>
          <option value="" disabled>Country</option>
          {BILLING_COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
        <div className="mt-2 grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
          <input name="line1" aria-label="Street address" autoComplete="address-line1" required minLength={3} maxLength={120} placeholder="Street address" className={field + " mt-0"} />
          <input name="postal" aria-label="Postal code" autoComplete="postal-code" required maxLength={12} placeholder="Postal code" className={field + " mt-0"} />
        </div>
      </div>

      {err && <p role="alert" className="rounded-[6px] bg-destructive/10 px-3 py-2 text-sm text-destructive">{err}</p>}
      <button disabled={!cardReady || !!busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-[8px] bg-primary text-base font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60">
        <Lock className="h-4 w-4" />{busy === "card" ? "Processing…" : payLabel}
      </button>
      <BrandingElement />
    </form>
  );
}
