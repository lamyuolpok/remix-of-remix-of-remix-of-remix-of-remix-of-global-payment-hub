import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight, Smartphone, CreditCard, Link2, Repeat, Send, Download, Globe2, ShieldCheck, Zap, Receipt, Wallet, Check,
} from "lucide-react";
import { COUNTRIES } from "@/lib/payments";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Livra Payment — Global & African payment gateway" },
      { name: "description", content: "Accept pay-ins and send payouts with mobile money, cards, airtime, paybill, FX exchange, virtual cards and payment links in every African country and worldwide." },
      { property: "og:title", content: "Livra Payment — Global & African payment gateway" },
      { property: "og:description", content: "One API for mobile money, cards, airtime, paybill, payouts, virtual cards and payment links." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Home,
});

const SOLUTIONS = [
  { icon: Download, title: "Pay-ins", text: "Collect via M-Pesa, MoMo, cards, USSD and bank in one checkout." },
  { icon: Send, title: "Payouts", text: "Bulk-pay suppliers, staff and customers to wallets and banks." },
  { icon: CreditCard, title: "Virtual cards", text: "Issue USD cards for online shopping, ads and subscriptions." },
  { icon: Link2, title: "Payment links", text: "Share a link on WhatsApp or SMS and get paid in minutes." },
  { icon: Repeat, title: "FX exchange", text: "Convert between KES, NGN, GHS, USD, EUR and more at live rates." },
  { icon: Smartphone, title: "Airtime & paybill", text: "Sell airtime, pay bills and run paybill/till collections." },
];

function Home() {
  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <section className="mx-auto max-w-7xl px-4 pt-4 sm:px-6">
        <div className="bg-hero relative overflow-hidden rounded-[2rem] p-5 sm:p-8">
          <nav className="flex items-center justify-between gap-4">
            <Logo />
            <div className="hidden items-center gap-7 text-sm text-secondary-foreground md:flex">
              <a href="#solutions">Solutions</a><a href="#coverage">Coverage</a><a href="#developers">Developers</a>
            </div>
            <div className="flex items-center gap-2">
              <Link to="/auth" className="hidden rounded-full px-4 py-2 text-sm font-medium sm:inline">Sign in</Link>
              <Link to="/auth" search={{ mode: "signup" }} className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground">
                Get started <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </nav>

          <div className="grid gap-10 pb-6 pt-14 lg:grid-cols-[1.1fr_1fr] lg:pt-20">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full bg-card/70 px-3 py-1 text-xs font-medium text-secondary-foreground">
                <Globe2 className="h-3.5 w-3.5 text-primary" /> 54 African markets · 150+ global currencies
              </span>
              <h1 className="mt-5 text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl">
                Move money in Africa.<br /><span className="text-primary">Get paid worldwide.</span>
              </h1>
              <p className="mt-5 max-w-lg text-base text-secondary-foreground">
                One payment gateway for pay-ins, payouts, mobile money, cards, airtime, paybill, FX exchange, virtual cards and payment links.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link to="/auth" search={{ mode: "signup" }} className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground">
                  Open free account <span className="grid h-6 w-6 place-items-center rounded-full bg-ink text-ink-foreground"><ArrowRight className="h-3.5 w-3.5" /></span>
                </Link>
                <a href="#solutions" className="rounded-full bg-card/70 px-5 py-3 text-sm font-medium">See solutions</a>
              </div>
              <div className="mt-6 flex flex-wrap gap-4 text-xs text-secondary-foreground">
                {["No setup fee", "Test pay-ins instantly", "KYC unlocks payouts"].map((t) => (
                  <span key={t} className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary" />{t}</span>
                ))}
              </div>
            </div>

            <div className="relative grid grid-cols-2 gap-3 self-end">
              <div className="col-span-2 rounded-3xl bg-card-gradient p-5 text-primary-foreground shadow-soft">
                <div className="flex items-center justify-between text-xs opacity-80"><span>Livra Virtual</span><span>VISA</span></div>
                <p className="mt-8 font-mono text-lg tracking-widest">•••• •••• •••• 4821</p>
                <div className="mt-4 flex justify-between text-xs opacity-80"><span>Available $2,480.00</span><span>12/29</span></div>
              </div>
              <div className="rounded-3xl bg-card p-4 shadow-soft">
                <p className="text-xs text-muted-foreground">Today's pay-ins</p>
                <p className="mt-1 text-2xl font-bold">KES 1.2M</p>
                <div className="mt-3 flex h-12 items-end gap-1">
                  {[30, 50, 40, 70, 55, 90, 75].map((h, i) => (
                    <div key={i} className="flex-1 rounded-sm bg-primary/70" style={{ height: `${h}%` }} />
                  ))}
                </div>
              </div>
              <div className="rounded-3xl bg-ink p-4 text-ink-foreground">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-accent text-accent-foreground"><Smartphone className="h-4 w-4" /></span>
                <p className="mt-3 text-sm">M-Pesa payment received</p>
                <p className="text-xl font-semibold text-accent">+ KES 4,500</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="grid gap-8 md:grid-cols-2">
          <h2 className="text-3xl font-semibold leading-tight sm:text-4xl">
            A global gateway built for <span className="text-primary">African</span> businesses and <span className="text-primary">global</span> ambitions.
          </h2>
          <p className="self-end text-muted-foreground">
            Like Pesapal and Stripe in one place: local rails in every country, international cards and wallets, and a dashboard that shows every shilling, naira and dollar in real time.
          </p>
        </div>
        <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat icon={Wallet} label="Payment methods" value="120+" note="Mobile money, cards, bank, USSD" />
          <div className="rounded-3xl bg-accent p-6 text-accent-foreground">
            <Zap className="h-5 w-5" /><p className="mt-6 text-sm">Success rate</p><p className="text-4xl font-bold">98.6%</p><p className="text-sm">Smart routing across providers</p>
          </div>
          <div className="rounded-3xl bg-card-gradient p-6 text-primary-foreground">
            <Globe2 className="h-5 w-5" /><p className="mt-6 text-sm">Countries</p><p className="text-4xl font-bold">54+</p><p className="text-sm opacity-80">Plus 150 currencies worldwide</p>
          </div>
          <Stat icon={ShieldCheck} label="Settlement" value="T+0" note="Same-day payouts once verified" />
        </div>
      </section>

      <section id="solutions" className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid gap-6 rounded-[2rem] bg-secondary p-6 sm:p-10 lg:grid-cols-[1fr_2.2fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">Our solutions</p>
            <h2 className="mt-3 text-3xl font-semibold">Everything you need to <span className="text-primary">collect and pay</span>.</h2>
            <p className="mt-3 text-sm text-muted-foreground">From a single payment link to millions of payouts a month.</p>
            <Link to="/auth" search={{ mode: "signup" }} className="mt-6 inline-flex items-center gap-2 rounded-full bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground">Create account <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SOLUTIONS.map((s) => (
              <div key={s.title} className="rounded-3xl bg-card p-5">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-secondary text-primary"><s.icon className="h-5 w-5" /></span>
                <p className="mt-4 font-semibold">{s.title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="coverage" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">Local coverage</p>
        <h2 className="mt-3 text-3xl font-semibold">The right method in every country</h2>
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {COUNTRIES.map((c) => (
            <div key={c.code} className="rounded-3xl border border-border bg-card p-5">
              <div className="flex items-center justify-between"><p className="font-semibold">{c.name}</p><span className="rounded-full bg-secondary px-2 py-0.5 text-xs">{c.currency}</span></div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {c.methods.map((m) => <span key={m} className="rounded-full bg-muted px-2.5 py-1 text-xs text-secondary-foreground">{m}</span>)}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section id="developers" className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid gap-6 rounded-[2rem] bg-ink p-6 text-ink-foreground sm:p-10 lg:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-accent">Developers</p>
            <h2 className="mt-3 text-3xl font-semibold">One API. Every rail.</h2>
            <p className="mt-3 text-sm opacity-70">Start collecting payments right away; verify to unlock payouts. Webhooks, refunds and reconciliation built in.</p>
            <ul className="mt-5 space-y-2 text-sm">
              {[[Receipt, "Instant receipts & webhooks"], [ShieldCheck, "PCI-DSS & KYC compliance"], [Repeat, "Automatic FX & settlement"]].map(([I, t]) => {
                const Icon = I as typeof Receipt;
                return <li key={t as string} className="flex items-center gap-2"><Icon className="h-4 w-4 text-accent" />{t as string}</li>;
              })}
            </ul>
          </div>
          <pre className="overflow-x-auto rounded-2xl bg-card/10 p-5 text-xs leading-relaxed">{`POST /v1/payins
{
  "amount": 4500,
  "currency": "KES",
  "method": "mpesa",
  "phone": "+254712345678",
  "reference": "ORDER-1029"
}

→ 200 { "status": "successful", "id": "TX9F3A2C1B" }`}</pre>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="bg-hero flex flex-col items-start justify-between gap-6 rounded-[2rem] p-8 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-2xl font-semibold sm:text-3xl">Ready to accept payments <span className="text-primary">everywhere?</span></h2>
            <p className="mt-2 text-sm text-secondary-foreground">Start collecting payments today. Verify to unlock payouts and withdrawals.</p>
          </div>
          <Link to="/auth" search={{ mode: "signup" }} className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground">Sign up free <ArrowRight className="h-4 w-4" /></Link>
        </div>
        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <Logo /><span>© {new Date().getFullYear()} Livra Payment. All rights reserved.</span>
        </footer>
      </section>
    </div>
  );
}

function Stat({ icon: Icon, label, value, note }: { icon: typeof Wallet; label: string; value: string; note: string }) {
  return (
    <div className="rounded-3xl bg-secondary p-6">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-card text-primary"><Icon className="h-5 w-5" /></span>
      <p className="mt-4 text-sm">{label}</p><p className="text-4xl font-bold">{value}</p><p className="text-sm text-muted-foreground">{note}</p>
    </div>
  );
}

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 font-bold tracking-tight">
      <span className="grid h-8 w-8 place-items-center rounded-xl bg-primary text-primary-foreground">L</span> LIVRA PAYMENT
    </Link>
  );
}
