import { createFileRoute, Link } from "@tanstack/react-router";
import { WEBHOOK_EVENTS } from "@/lib/account";

export const Route = createFileRoute("/docs")({
  head: () => ({ meta: [
    { title: "API documentation — Livra Payment" },
    { name: "description", content: "Livra Payment API reference: authentication, pay-ins, payouts, payment links, webhooks and errors." },
    { property: "og:title", content: "API documentation — Livra Payment" },
    { property: "og:description", content: "Accept pay-ins, send payouts and receive webhooks with the Livra Payment API." },
    { property: "og:type", content: "article" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Docs,
});

const SECTIONS = [
  { id: "authentication", title: "Authentication", text: "Every request is sent to https://api.livrapayment.com/v1 over HTTPS and carries your secret key as a bearer token. Keep the secret key on your server only; rotate it from Developer → API keys if it is ever exposed.", code: `curl https://api.livrapayment.com/v1/balance \\
  -H "Authorization: Bearer sk_live_..."` },
  { id: "payins", title: "Pay-ins", text: "Collect a payment from a customer by mobile money, card, bank transfer or airtime. The method must be one that is available in the customer's country.", code: `POST /v1/payins
{
  "amount": 4500,
  "currency": "KES",
  "method": "mpesa",
  "phone": "+254712345678",
  "reference": "ORDER-1042"
}` },
  { id: "payouts", title: "Payouts and withdrawals", text: "Send money to a mobile wallet or bank account. Mobile money arrives immediately, bank transfers take 1–3 working days. Your account must be verified.", code: `POST /v1/payouts
{
  "amount": 12000,
  "currency": "UGX",
  "method": "mtn_momo",
  "phone": "+256772123456"
}` },
  { id: "links", title: "Payment links", text: "Create a hosted payment page and share its address. Choose the currency and the methods your customer may pay with.", code: `POST /v1/payment_links
{
  "title": "Consultation fee",
  "amount": 50,
  "currency": "USD",
  "methods": ["Card", "M-Pesa"]
}` },
  { id: "errors", title: "Errors", text: "Errors use standard HTTP status codes: 400 for an invalid request, 401 for a missing or wrong key, 403 when the account must be verified first, 404 when the record does not exist and 5xx when something failed on our side.", code: `{
  "error": { "code": "verification_required", "message": "Verify your account to send payouts." }
}` },
];

function Docs() {
  const pre = "mt-3 overflow-x-auto rounded-[6px] bg-ink p-4 font-mono text-xs leading-relaxed text-ink-foreground";
  const nav = [...SECTIONS.slice(0, 4).map((s) => [s.id, s.title] as const), ["webhooks", "Webhooks"] as const, ["errors", "Errors"] as const];
  return (
    <div className="min-h-screen bg-muted font-sans">
      <header className="border-b border-border bg-card">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 sm:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-2 font-bold"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-[6px] bg-primary text-primary-foreground">L</span><span className="truncate">LIVRA PAYMENT <span className="font-normal text-muted-foreground">Docs</span></span></Link>
          <Link to="/dashboard" search={{ tab: "developer" }} className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Dashboard</Link>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label="Documentation" className="top-6 flex gap-1 overflow-x-auto lg:sticky lg:block lg:space-y-0.5 lg:self-start">
          {nav.map(([id, title]) => <a key={id} href={`#${id}`} className="block shrink-0 rounded-[6px] px-3 py-2 text-sm text-secondary-foreground hover:bg-card">{title}</a>)}
        </nav>
        <main className="min-w-0 space-y-4">
          <div className="rounded-[8px] bg-card p-5 sm:p-6">
            <h1 className="text-2xl font-bold tracking-tight">API documentation</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Accept pay-ins, send payouts, create payment links and get notified by webhooks across Africa and the world, with one integration.</p>
          </div>
          {SECTIONS.slice(0, 4).map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-6 rounded-[8px] bg-card p-5 sm:p-6">
              <h2 className="text-lg font-semibold">{s.title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{s.text}</p>
              <pre className={pre}>{s.code}</pre>
            </section>
          ))}
          <section id="webhooks" className="scroll-mt-6 rounded-[8px] bg-card p-5 sm:p-6">
            <h2 className="text-lg font-semibold">Webhooks</h2>
            <p className="mt-2 text-sm text-muted-foreground">Add an address under Developer → Webhooks and choose its events. Each delivery is a POST with a JSON body and a Livra-Signature header: an HMAC-SHA256 of the raw body made with that webhook's signing secret. Check the signature before trusting the event and answer with a 2xx status.</p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead><tr className="text-xs text-muted-foreground"><th className="py-2 pr-4 font-medium">Event</th><th className="py-2 font-medium">Sent when</th></tr></thead>
                <tbody>{WEBHOOK_EVENTS.map(([id, label]) => <tr key={id} className="border-t border-border"><td className="py-2 pr-4 font-mono text-xs">{id}</td><td className="py-2">{label}</td></tr>)}</tbody>
              </table>
            </div>
            <pre className={pre}>{`{
  "event": "payin.successful",
  "data": { "reference": "TX8F2A61C09D", "amount": 4500, "currency": "KES", "method": "M-Pesa" }
}`}</pre>
          </section>
          {SECTIONS.slice(4).map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-6 rounded-[8px] bg-card p-5 sm:p-6">
              <h2 className="text-lg font-semibold">{s.title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{s.text}</p>
              <pre className={pre}>{s.code}</pre>
            </section>
          ))}
        </main>
      </div>
    </div>
  );
}
