import { createFileRoute, Link } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";
import { z } from "zod";
import { ShieldCheck, Lock, CheckCircle2, Clock, Download, FileText, Folder, XCircle } from "lucide-react";
import { getPayLink, unlockLinkFiles } from "@/lib/paylinks";
import { fmt } from "@/lib/payments";
import { paymentIdSchema } from "@/lib/whop";
import { payLinkState } from "@/lib/whop.functions";
import { checkMobileLink } from "@/lib/mobile-links.functions";
import { useServerFn } from "@tanstack/react-start";
import { Logo } from "@/components/logo";
import { VerifiedBadge } from "@/components/verified-badge";
import { FormSkeleton } from "@/components/skeletons";

// The secure payment fields only run in the browser.
const PaymentLinkCheckout = lazy(() => import("@/components/payment-link-checkout").then((m) => ({ default: m.PaymentLinkCheckout })));

export const Route = createFileRoute("/pay/$slug")({
  // Whop adds payment and status when a buyer returns from a bank step.
  validateSearch: z.object({ payment: z.string().optional(), status: z.string().optional(), client_secret: z.string().optional(), mobile: z.string().optional() }),
  // Links are read with the browser's database client, so the page loads in the browser.
  ssr: false,
  loader: ({ params }) => getPayLink(params.slug),
  head: ({ loaderData }) => {
    const t = loaderData ? `Pay ${loaderData.business} — ${loaderData.title}` : "Payment link unavailable — Livra Payment";
    const d = loaderData ? `Pay ${fmt(loaderData.amount, loaderData.currency)} securely to ${loaderData.business} with Livra Payment.` : "This Livra Payment link is not available.";
    return { meta: [{ title: t }, { name: "description", content: d }, { property: "og:title", content: t }, { property: "og:description", content: d }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] };
  },
  pendingComponent: () => <main className="grid min-h-screen place-items-center bg-card p-6"><div className="w-full max-w-md"><FormSkeleton /></div></main>,
  errorComponent: Unavailable,
  notFoundComponent: Unavailable,
  component: PayPage,
});

function Unavailable() {
  return (
    <main className="grid min-h-screen place-items-center bg-background p-6 text-center">
      <div><h1 className="text-2xl font-bold">This payment link is unavailable</h1><p className="mt-2 text-muted-foreground">It may have been switched off by the business.</p><Link to="/" className="mt-6 inline-flex rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground">Go to Livra Payment</Link></div>
    </main>
  );
}

type Result = { state: "paid" | "pending" | "failed" | "checking"; reference: string; message?: string };

function PayPage() {
  const navigate = Route.useNavigate();
  const checkWhop = useServerFn(payLinkState), checkMobile = useServerFn(checkMobileLink);
  const link = Route.useLoaderData();
  const { slug } = Route.useParams();
  const back = Route.useSearch();
  const mobile = z.uuidv4().safeParse(back.mobile).success ? back.mobile : undefined;
  const returned = mobile ?? (paymentIdSchema.safeParse(back.payment).success ? back.payment : undefined);
  const [result, setResult] = useState<Result | null>(returned ? { state: "checking", reference: returned } : null);
  const [files, setFiles] = useState<{ name: string; url: string }[]>([]);

  // A buyer who comes back from a bank step: the address bar is never proof, so ask the server.
  useEffect(() => {
    if (!returned) return;
    let live = true, tries = 0;
    const check = () => (mobile ? checkMobile({ data: { slug, id: returned } }) : checkWhop({ data: { slug, id: returned } })).then((s) => {
      if (!live) return;
      if (s.state === "pending" && ++tries < 8) { setTimeout(check, 2000); return; }
      setResult({ state: s.state, reference: s.reference, message: s.message });
    }).catch(() => { if (live) setResult({ state: "pending", reference: returned, message: "Unable to confirm yet. Check this payment again before starting another." }); });
    check();
    return () => { live = false; };
  }, [returned, slug, mobile, checkMobile, checkWhop]);
  // Files unlock only once the server has confirmed the payment.
  const paid = result?.state === "paid";
  useEffect(() => { if (paid) unlockLinkFiles(slug).then(setFiles).catch(() => setFiles([])); }, [paid, slug]);

  if (!link) return <Unavailable />;
  const price = fmt(link.amount, link.currency);
  const pill = "absolute h-24 rotate-[-38deg] rounded-full";

  return (
    <div className="min-h-screen bg-card font-sans">
      <div className="grid min-h-screen w-full gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-0 lg:p-4">
        <aside className="bg-auth-panel relative flex flex-col gap-4 overflow-hidden rounded-2xl p-5 text-primary-foreground sm:p-8 lg:sticky lg:top-4 lg:h-[calc(100dvh-2rem)] lg:gap-6 lg:rounded-3xl lg:p-10">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <span className={`${pill} -top-6 right-40 w-80 bg-primary-foreground/10`} />
            <span className={`${pill} top-10 -right-16 w-96 bg-primary/70`} />
            <span className={`${pill} -bottom-10 right-6 w-72 bg-primary-foreground/10`} />
            <span className={`${pill} -bottom-16 -right-20 w-72 bg-primary/60`} />
          </div>
          <Logo framed className="relative self-start" />
          <div className="relative w-full max-w-md lg:mx-auto lg:my-auto">
            <p className="flex items-center gap-1.5 text-sm font-medium text-primary-foreground/80">Pay <span className="font-semibold text-primary-foreground">{link.business}</span>{link.verified && <VerifiedBadge className="h-4 w-4" />}</p>
            <p className="mt-1 break-words text-3xl font-extrabold tracking-tight lg:mt-3 lg:text-5xl">{price}</p>
            <div className="mt-4 space-y-3 border-t border-primary-foreground/20 pt-4 text-sm lg:mt-8 lg:pt-6">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4"><div className="min-w-0"><p className="font-semibold">{link.title}</p>{link.description && <p className="mt-1 line-clamp-3 leading-relaxed text-primary-foreground/75">{link.description}</p>}</div><p className="font-semibold">{price}</p></div>
              {link.content && (
                <div className="rounded-xl bg-background/10 p-4">
                  <p className="flex items-center gap-2 font-semibold">{link.content.kind === "folder" ? <Folder className="h-4 w-4 shrink-0" /> : <FileText className="h-4 w-4 shrink-0" />}<span className="truncate">{link.content.name}</span></p>
                  <p className="mt-1 text-xs text-primary-foreground/75">{link.content.files.length} file{link.content.files.length === 1 ? "" : "s"} unlocked after payment</p>
                  <ul className="mt-3 hidden space-y-1 lg:block [&>li:nth-child(n+5)]:hidden">{link.content.files.map((f, i) => <li key={i} className="flex items-center gap-2 text-primary-foreground/90"><Lock className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{f.name}</span></li>)}</ul>
                </div>
              )}
              <div className="flex justify-between border-t border-primary-foreground/20 pt-3 text-base font-semibold"><span>Total due</span><span>{price}</span></div>
            </div>
          </div>
          <p className="relative hidden items-center gap-2 text-xs text-primary-foreground/80 lg:flex"><ShieldCheck className="h-4 w-4" />Secured by Livra Payment</p>
        </aside>

        <main className="flex flex-col items-center justify-center px-1 py-4 sm:px-8 lg:py-8">
          <div className="w-full max-w-md">
            {result ? <Outcome result={result} price={price} business={link.business} files={files} slug={slug} /> : (
              <>
                <h1 className="text-xl font-semibold">Choose how to pay</h1>
                <p className="mb-6 mt-1 text-sm text-muted-foreground">Available methods match your payment currency.</p>
                <Suspense fallback={<FormSkeleton />}>
                  <PaymentLinkCheckout slug={slug} title={link.title} amount={link.amount} currency={link.currency} payLabel={`Pay ${price}`} onReference={(id) => { setResult({ state: "checking", reference: id }); navigate({ to: "/pay/$slug", params: { slug }, search: { mobile: id }, replace: true }); }} onDone={(o) => setResult(o)} />
                </Suspense>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

function Outcome({ result, price, business, files, slug }: { result: Result; price: string; business: string; files: { name: string; url: string }[]; slug: string }) {
  if (result.state === "checking") return <div role="status" aria-label="Confirming your payment"><FormSkeleton /></div>;
  if (result.state === "failed") return (
    <div className="text-center">
      <XCircle className="mx-auto h-14 w-14 text-destructive" />
      <h1 className="mt-4 text-2xl font-bold">Your payment did not go through</h1>
      <p className="mt-1 text-muted-foreground">{result.message || "No money was taken. You can try again with another payment method."}</p>
      <Link to="/pay/$slug" params={{ slug }} search={{}} reloadDocument className="mt-6 inline-flex rounded-[8px] bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground">Try again</Link>
    </div>
  );
  if (result.state === "pending") return (
    <div className="text-center">
      <Clock className="mx-auto h-14 w-14 text-primary" />
      <h1 className="mt-4 text-2xl font-bold">Confirming your payment</h1>
      <p className="mt-1 text-muted-foreground">{result.message || "Your payment is still being processed. Do not start another payment until it is confirmed."}</p>
      <p className="mt-3 inline-flex rounded-full bg-secondary px-3 py-1 font-mono text-xs">Ref {result.reference}</p>
      <Link to="/pay/$slug" params={{ slug }} search={result.reference.startsWith("pay_") ? { payment: result.reference } : { mobile: result.reference }} reloadDocument className="mt-5 block text-sm font-semibold text-primary">Check payment status</Link>
    </div>
  );
  return (
    <div className="text-center">
      <CheckCircle2 className="mx-auto h-14 w-14 text-primary" />
      <h1 className="mt-4 text-2xl font-bold">Payment successful</h1>
      <p className="mt-1 text-muted-foreground">{price} paid to {business}</p>
      <p className="mt-3 inline-flex rounded-full bg-secondary px-3 py-1 font-mono text-xs">Ref {result.reference}</p>
      {files.length > 0 && (
        <div className="mt-6 text-left"><h2 className="font-semibold">Your files</h2><p className="text-xs text-muted-foreground">Links work for 24 hours.</p>
          <ul className="mt-3 divide-y divide-border rounded-[8px] border border-border">{files.map((f, i) => (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3"><span className="truncate text-sm">{f.name}</span><a href={f.url} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"><Download className="h-3.5 w-3.5" />Download</a></li>
          ))}</ul></div>
      )}
    </div>
  );
}
