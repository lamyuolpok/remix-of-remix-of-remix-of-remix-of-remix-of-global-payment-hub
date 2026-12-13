import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { toast } from "sonner";
import {
  Users, ArrowDownLeft, ArrowUpRight, ArrowRight, Plus, Wallet, Zap, CreditCard, Settings, LogOut, Lock, ShieldCheck, Eye, EyeOff, Smartphone, Landmark, Snowflake, Download, Palette, Upload, 
} from "lucide-react";
import { PawaPayMoney, RequestPage, Settlement, WithdrawMoney } from "@/components/pawapay-payments";
import { DetailsPage } from "@/components/details-page";
import { DetailsSkeleton, TableSkeleton, TilesSkeleton } from "@/components/skeletons";
import { VerifiedBadge } from "@/components/verified-badge";
import { useBalanceCurrencies, usePawaPay } from "@/lib/use-pawapay";
import { ContentLibrary, PaymentLinks } from "@/components/sell";
import { SIDEBAR_ICONS } from "@/components/sidebar-icons";
import { Developer, DocsLink, SettingsView, StatusBadge } from "@/components/account";
import { DEV_VIEWS, SETTINGS_VIEWS } from "@/lib/account";
import { Logo } from "@/components/logo";
import { CardFace } from "@/components/real-card-face";
import { DepositPayments } from "@/components/deposit-payments";
import { supabase } from "@/lib/db";
import { CARD_TEMPLATES, cardBackground, cardNumberText, fundedWallets } from "@/lib/cards";
import { cardFundingError } from "@/lib/whop";
import { fundRealCard, getLinkPayments, getRealCard, getRealCards, issueRealCard, setRealCardState } from "@/lib/whop.functions";
import { convert, UTILITY_TYPES, utilitiesFor, mergePriceList, utilityPriceList } from "@/lib/payments";
import { COUNTRIES, CURRENCIES, canMoveMoneyOut, RATES, filterTransactions, fmt, methodType, settlement, totalIn, transactionsCsv, walletBalances, type MethodType } from "@/lib/payments";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: z.object({ tab: z.string().optional(), action: z.string().optional(), type: z.string().optional(), status: z.string().optional(), from: z.string().optional(), to: z.string().optional(), cur: z.string().optional(), view: z.string().optional(), ucountry: z.string().optional(), utype: z.string().optional(), uprovider: z.string().optional(), card: z.string().optional(), folder: z.string().optional(), tx: z.string().optional(), req: z.string().optional(), payment: z.string().optional(), client_secret: z.string().optional() }),
  head: () => ({ meta: [
    { title: "Dashboard — Livra Payment" },
    { name: "description", content: "Manage your Livra Payment balances, pay-ins, payouts and virtual cards." },
    { property: "og:title", content: "Dashboard — Livra Payment" },
    { property: "og:description", content: "Your Livra Payment account, wallets and payment activity." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: Dashboard,
});

const TABS = [
  { id: "overview", label: "Overview", icon: SIDEBAR_ICONS.overview },
  { id: "deposit", label: "Deposit", icon: SIDEBAR_ICONS.deposit },
  { id: "withdraw", label: "Withdraw", icon: SIDEBAR_ICONS.withdraw },
  { id: "balance", label: "Balance", icon: SIDEBAR_ICONS.balance },
  { id: "transactions", label: "Transactions", icon: SIDEBAR_ICONS.transactions },
  { id: "methods", label: "Payment methods", icon: SIDEBAR_ICONS.methods },
  { id: "utilities", label: "Utilities", icon: SIDEBAR_ICONS.utilities },
  { id: "cards", label: "Virtual cards", icon: SIDEBAR_ICONS.cards },
  { id: "content", label: "Content", icon: SIDEBAR_ICONS.content },
  { id: "links", label: "Payment links", icon: SIDEBAR_ICONS.links },
  { id: "settlement", label: "Settlement", icon: SIDEBAR_ICONS.settlement },
  { id: "developer", label: "Developer", icon: SIDEBAR_ICONS.developer },
  { id: "settings", label: "Settings", icon: SIDEBAR_ICONS.settings },
] as const;
// Old links (?tab=payin etc.) map onto the new sections.
const LEGACY: Record<string, [string, string?]> = { payin: ["deposit"], payout: ["balance", "send"], exchange: ["balance", "exchange"], verify: ["settings"] };
const SUB_VIEWS: Record<string, readonly (readonly [string, string])[]> = { developer: DEV_VIEWS, settings: SETTINGS_VIEWS };

type Tx = { id: string; kind: string; method: string; amount: number; currency: string; counterparty: string | null; status: string; reference: string; created_at: string; card_id?: string | null };

function useProfile() {
  return useQuery({
    queryKey: ["profile"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const { data, error } = await supabase.from("profiles").select("*").eq("id", u.user?.id ?? "").maybeSingle();
      if (error) throw error;
      // Fall back to what the owner typed at sign-up if the profile has no name yet.
      const meta = (u.user?.user_metadata ?? {}) as Record<string, unknown>;
      const typed = (k: string) => (typeof meta[k] === "string" ? (meta[k] as string) : null);
      return { ...data, business_name: data?.business_name || typed("business_name"), full_name: data?.full_name || typed("full_name"), id: u.user?.id ?? "", email: u.user?.email ?? "" };
    },
  });
}
function useTx() {
  return useQuery({
    queryKey: ["transactions"],
    queryFn: async () => {
      // Card and wallet payments on payment links are confirmed by Whop on the server.
      const [{ data, error }, paid] = await Promise.all([supabase.from("transactions").select("*").order("created_at", { ascending: false }), getLinkPayments().catch(() => [] as Tx[])]);
      if (error) throw error;
      return [...paid, ...((data ?? []) as Tx[])].sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
  });
}

type Option = { value: string; label: string; hint?: string };
const CURRENCY_OPTIONS: Option[] = CURRENCIES.map((c) => ({ value: c, label: c, hint: COUNTRIES.filter((x) => x.currency === c).map((x) => x.name).join(", ") }));
/** Styled dropdown used for filters and currency pickers. Pass value/onChange, or name/defaultValue inside a form. */
function Pick({ options, label, value, onChange, name, defaultValue, id, className = "", dark = false }: { options: Option[]; label?: string; value?: string; onChange?: (v: string) => void; name?: string; defaultValue?: string; id?: string; className?: string; dark?: boolean }) {
  return (
    <Select {...(value !== undefined ? { value } : {})} {...(onChange ? { onValueChange: onChange } : {})} {...(name ? { name } : {})} {...(defaultValue !== undefined ? { defaultValue } : {})}>
      <SelectTrigger {...(id ? { id } : {})} {...(label ? { "aria-label": label } : {})}
        className={`h-10 gap-2 rounded-[6px] [&_[data-hint]]:hidden px-3 text-sm font-medium shadow-none transition-colors focus:ring-2 focus:ring-ring ${dark ? "border-ink-foreground/25 bg-ink-foreground/10 text-ink-foreground hover:bg-ink-foreground/15" : "border-input bg-card text-foreground hover:bg-muted"} ${className}`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-72 rounded-[8px] border-border p-1 shadow-soft">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} textValue={o.label} className="cursor-pointer rounded-[6px] py-2 pl-2.5 pr-8 text-sm focus:bg-secondary focus:text-foreground">
            <span className="font-medium">{o.label}</span>{o.hint && <span data-hint className="ml-2 text-xs text-muted-foreground">{o.hint}</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function useWallets() {
  return useQuery({
    queryKey: ["wallets"],
    queryFn: async () => {
      const { data, error } = await supabase.from("wallets").select("currency").order("created_at");
      if (error) throw error;
      return (data ?? []).map((w) => w.currency);
    },
  });
}
/** Wallet balances: opened wallets plus currencies with activity; a USD wallet stands in until there is one. */
function useBalances(): [string, number][] {
  const tx = useTx();
  const wallets = useWallets();
  const real = useRealCards();
  const allowed = useBalanceCurrencies();
  return useMemo(() => {
    if (!tx.data || !wallets.data) return [];
    // Money loaded on real cards (or already spent by them) has left the USD wallet.
    const onCards = (real.data?.cards ?? []).map((c) => ({ card_id: c.id, direction: "topup", amount: c.status === "canceled" ? c.spent : Math.max(c.loaded, c.spent), currency: "USD" })).filter((t) => t.amount > 0);
    const b = fundedWallets(walletBalances(tx.data, wallets.data), onCards);
    const supported = b.filter(([c]) => allowed.includes(c));
    return supported.length ? supported : [["USD", 0]];
  }, [tx.data, wallets.data, real.data, allowed]);
}

function AddWallet() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const have = new Set(useBalances().map(([c]) => c));
  const allowed = useBalanceCurrencies();
  const options = allowed.filter((c) => !have.has(c));
  const [picked, setPicked] = useState("");
  const currency = options.includes(picked) ? picked : (options[0] ?? "");
  const add = useMutation({
    mutationFn: async (currency: string) => {
      const { error } = await supabase.from("wallets").insert({ currency });
      if (error) throw error;
      return currency;
    },
    onSuccess: (currency) => { toast.success(`${currency} wallet added`); setOpen(false); qc.invalidateQueries({ queryKey: ["wallets"] }); },
    onError: (e: Error) => toast.error(e.message.includes("duplicate") ? "You already have that wallet." : e.message),
  });
  return (
    <>
      <Button size="sm" className="rounded-[6px]" onClick={() => setOpen(true)}><Plus />Add wallet</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100%_-_2rem)] max-w-sm rounded-[8px] sm:rounded-[8px]">
          <DialogHeader><DialogTitle>Add wallet</DialogTitle><DialogDescription>Choose the currency for your new wallet.</DialogDescription></DialogHeader>
          {options.length === 0 ? <p className="text-sm text-muted-foreground">You already have a wallet in every available currency.</p> : (
            <form className="space-y-4" onSubmit={(e) => {
              e.preventDefault();
              const c = z.string().regex(/^[A-Z]{3}$/).safeParse(currency);
              if (!c.success) { toast.error("Choose a currency"); return; }
              add.mutate(c.data);
            }}>
              <div><label className="text-xs text-muted-foreground" htmlFor="w-currency">Currency</label>
                <Pick id="w-currency" label="Currency" value={currency} onChange={setPicked} options={options.map((c) => CURRENCY_OPTIONS.find((o) => o.value === c) ?? { value: c, label: c })} className="mt-1 w-full" /></div>
              <Button type="submit" disabled={add.isPending} className="w-full rounded-[6px]">{add.isPending ? "Adding…" : "Add"}</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Dashboard() {
  const search = Route.useSearch();
  const legacy = LEGACY[search.tab ?? ""];
  const action = search.action ?? legacy?.[1] ?? "";
  const asked = legacy ? legacy[0] : (search.tab ?? "overview");
  // Old balance links for deposit and withdraw open their own pages.
  const tab = asked === "balance" && action === "receive" ? "deposit" : asked === "balance" && action === "withdraw" ? "withdraw" : asked;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const profile = useProfile();
  const p = profile.data;
  const verified = canMoveMoneyOut(p?.verification_status);
  const country = p?.country ?? "KE";
  const name = p?.full_name || p?.email || "";
  const business = p?.business_name || name;
  // Old ?tab=verify links open the verification page inside Settings.
  const view = search.tab === "verify" ? "verification" : (search.view ?? "");

  const requestTable = tab === "deposit" ? "deposit_requests" : tab === "withdraw" ? "withdrawal_requests" : tab === "settlement" ? "settlement_requests" : null;

  async function signOut() {
    await supabase.auth.signOut();
    qc.clear();
    navigate({ to: "/auth" });
  }

  return (
    <div className="min-h-screen bg-muted font-sans">
      <div className="flex min-h-screen w-full">
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-card p-4 md:flex">
          <Logo className="w-full px-2 [&_img]:min-w-0 [&_img]:max-w-full" />
          <p className="mt-6 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Menu</p>
          <nav className="mt-2 space-y-0.5">
            {TABS.map((t) => (
              <div key={t.id}>
              <Link to="/dashboard" search={{ tab: t.id }}
                className={`flex items-center gap-2.5 rounded-[6px] px-3 py-2 text-sm ${tab === t.id ? "bg-primary text-primary-foreground" : "text-secondary-foreground hover:bg-secondary"}`}>
                <t.icon className="h-5 w-5 shrink-0" />{t.label}
              </Link>
              {t.id === "cards" && tab === "cards" && (
                <div className="ml-5 mt-0.5 space-y-0.5 border-l border-border pl-2">
                  {CARD_VIEWS.map(([v, l]) => (
                    <Link key={v} to="/dashboard" search={{ tab: "cards", view: v }}
                      className={`block rounded-[6px] px-3 py-1.5 text-sm ${(search.view ?? "overview") === v || (v === "list" && (search.view === "details" || search.view === "edit")) ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:bg-secondary"}`}>{l}</Link>
                  ))}
                </div>
              )}
              {SUB_VIEWS[t.id] && tab === t.id && (
                <div className="ml-5 mt-0.5 space-y-0.5 border-l border-border pl-2">
                  {(SUB_VIEWS[t.id] ?? []).map(([v, l], i) => (
                    <Link key={v} to="/dashboard" search={{ tab: t.id, view: v }}
                      className={`block rounded-[6px] px-3 py-1.5 text-sm ${view === v || (i === 0 && !(SUB_VIEWS[t.id] ?? []).some(([x]) => x === view)) ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:bg-secondary"}`}>{l}</Link>
                  ))}
                  {t.id === "developer" && <DocsLink />}
                </div>
              )}
              {t.id === "utilities" && tab === "utilities" && (
                <div className="ml-5 mt-0.5 space-y-0.5 border-l border-border pl-2">
                  {UTIL_VIEWS.map(([v, l]) => (
                    <Link key={v} to="/dashboard" search={{ tab: "utilities", view: v }}
                      className={`block rounded-[6px] px-3 py-1.5 text-sm ${(search.view ?? "overview") === v ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:bg-secondary"}`}>{l}</Link>
                  ))}
                </div>
              )}
              </div>
            ))}
          </nav>
          <section aria-label="Account" className="mt-auto rounded-[8px] border border-border bg-secondary p-3 text-foreground">
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5">
              <span className="grid h-10 w-10 place-items-center overflow-hidden rounded-[6px] bg-primary text-sm font-semibold uppercase text-primary-foreground">
                {p?.logo_url ? <img src={p.logo_url} alt="" className="h-full w-full object-cover" /> : (business.slice(0, 1) || "?")}
              </span>
              <div className="min-w-0">
                <p className="flex min-w-0 items-center gap-1 text-sm font-semibold"><span className="truncate">{business}</span>{verified && <VerifiedBadge className="h-4 w-4" />}</p>
                <p className="truncate text-xs text-muted-foreground">{name}</p>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-1.5 text-xs">
              <span className={`h-2 w-2 rounded-full ${verified ? "bg-success" : "bg-muted-foreground"}`} />
              <span className="capitalize text-secondary-foreground">{p?.verification_status ?? "unverified"} account</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-1.5 border-t border-border pt-3">
              <Link to="/dashboard" search={{ tab: "settings" }} className="inline-flex items-center justify-center gap-1.5 rounded-[6px] border border-border bg-card px-2 py-1.5 text-xs font-medium hover:bg-muted"><Settings className="h-3.5 w-3.5" />Settings</Link>
              <button onClick={signOut} className="inline-flex items-center justify-center gap-1.5 rounded-[6px] border border-border bg-card px-2 py-1.5 text-xs font-medium hover:bg-muted"><LogOut className="h-3.5 w-3.5" />Sign out</button>
            </div>
          </section>
        </aside>

        <main className="min-w-0 flex-1">
          <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border bg-card px-4 py-4 sm:px-6">
            <div className="min-w-0">
              <p className="truncate text-xs text-muted-foreground">{tab === "overview" ? "Welcome back" : business}</p>
              <h1 className="flex min-w-0 items-center gap-1.5 text-lg font-semibold"><span className="truncate">{tab === "overview" ? business : (TABS.find((t) => t.id === tab)?.label ?? "Overview")}</span>{tab === "overview" && verified && <VerifiedBadge className="h-5 w-5" />}</h1>
            </div>
            <div className="flex items-center gap-2">
              {tab === "balance" && <AddWallet />}
              {tab === "cards" && <IssueCard />}
              <button onClick={signOut} className="rounded-full p-2 text-muted-foreground md:hidden" aria-label="Sign out"><LogOut className="h-4 w-4" /></button>
            </div>
          </header>
          <div className="space-y-4 p-3 sm:p-5 lg:p-6">
          <div className="flex gap-1.5 overflow-x-auto md:hidden">
            {TABS.map((t) => (
              <Link key={t.id} to="/dashboard" search={{ tab: t.id }} className={`shrink-0 rounded-full px-3 py-1.5 text-xs ${tab === t.id ? "bg-primary text-primary-foreground" : "bg-card"}`}>{t.label}</Link>
            ))}
          </div>

          {search.tx ? <TransactionPage id={search.tx} /> : search.req && requestTable ? <RequestPage table={requestTable} id={search.req} /> : <>
          {tab === "overview" && <Overview verified={verified} />}
          {tab === "deposit" && <DepositPayments country={country} verified={verified} />}
          {tab === "withdraw" && <MoveMoney kind="withdraw" country={country} verified={verified} />}
          {tab === "settlement" && <Settlement />}
          {tab === "balance" && <Balance action={action} verified={verified} country={country} />}
          {tab === "transactions" && <Transactions />}
          {tab === "methods" && <Methods country={country} />}
          {tab === "utilities" && <Utilities verified={verified} country={country} />}
          {tab === "cards" && <Cards />}
          {tab === "content" && <ContentLibrary folder={search.folder} />}
          {tab === "links" && <PaymentLinks />}
          {tab === "developer" && <Developer view={view} />}
          {tab === "settings" && <SettingsView profile={p} view={view} />}
          </>}
          </div>
        </main>
      </div>
    </div>
  );
}

function Balance({ action, verified, country }: { action: string; verified: boolean; country: string }) {
  const balances = useBalances();
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {balances.map(([c, v]) => (
          <div key={c} className={card}>
            <p className="text-xs text-muted-foreground">{c} wallet</p>
            <p className="mt-2 break-words text-2xl font-bold">{fmt(v, c)}</p>
            <WalletActions verified={verified} />
          </div>
        ))}
      </div>
      {action === "send" && <MoveMoney kind="payout" country={country} verified={verified} />}
      {action === "exchange" && <Exchange />}
    </div>
  );
}

function Transactions() {
  const f = Route.useSearch();
  const navigate = Route.useNavigate();
  const tx = useTx();
  const all = tx.data ?? [];
  const rows = filterTransactions(all, f);
  const statuses = Array.from(new Set(all.map((t) => t.status))).sort();
  const filtered = Boolean(f.from || f.to || (f.type && f.type !== "all") || (f.status && f.status !== "all"));
  const set = (key: "type" | "status" | "from" | "to", value: string) =>
    navigate({ to: ".", replace: true, search: (prev) => { const { [key]: _old, ...rest } = prev; return value && value !== "all" ? { ...rest, [key]: value } : rest; } });
  function exportCsv() {
    const url = URL.createObjectURL(new Blob(["\uFEFF" + transactionsCsv(rows)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `livra-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const field = "h-10 rounded-[6px] border border-input bg-card px-2.5 py-2 text-sm outline-hidden focus:ring-2 focus:ring-ring";
  const lab = "grid gap-1 text-xs text-muted-foreground";
  return (
    <div className={card + " min-w-0"}>
      <div className="grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap">
        <label className={lab}>From<input type="date" value={f.from ?? ""} max={f.to || undefined} onChange={(e) => set("from", e.target.value)} className={field} /></label>
        <label className={lab}>To<input type="date" value={f.to ?? ""} min={f.from || undefined} onChange={(e) => set("to", e.target.value)} className={field} /></label>
        <div className={lab}>Type<Pick label="Type" value={f.type ?? "all"} onChange={(v) => set("type", v)} className="min-w-36" options={[{ value: "all", label: "All types" }, { value: "payin", label: "Pay-ins" }, { value: "payout", label: "Payouts" }, { value: "withdraw", label: "Withdrawals" }]} /></div>
        <div className={lab}>Status<Pick label="Status" value={f.status ?? "all"} onChange={(v) => set("status", v)} className="min-w-36" options={[{ value: "all", label: "All statuses" }, ...statuses.map((x) => ({ value: x, label: x.charAt(0).toUpperCase() + x.slice(1) }))]} /></div>
        {filtered && <Button asChild variant="ghost" size="sm"><Link to="/dashboard" search={{ tab: "transactions" }}>Clear filters</Link></Button>}
        <Button size="sm" variant="outline" className="rounded-[6px] text-foreground sm:ml-auto" disabled={rows.length === 0} onClick={exportCsv}><Download />Export</Button>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{rows.length} of {all.length} transactions</p>
      <TxTable rows={rows} empty={all.length > 0 ? "No transactions match these filters." : undefined} />
    </div>
  );
}

function Methods({ country }: { country: string }) {
  const q = usePawaPay();
  if (q.isPending) return <TilesSkeleton />;
  if (q.isError) return <div><p role="alert" className="text-sm text-destructive">Payment methods could not be loaded.</p><Button variant="outline" onClick={() => void q.refetch()}>Try again</Button></div>;
  const options = q.data?.deposits ?? [];
  const countries = [...new Map(options.map(o => [o.country, o.countryName])).entries()];
  const mine = options.find((o) => o.country.startsWith(country.toUpperCase()))?.country;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {countries.map(([code, name]) => {
        const list = options.filter((o) => o.country === code);
        return (
          <div key={code} className={`${card} ${code === mine ? "ring-2 ring-primary" : ""}`}>
            <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">{name}</h2><span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">{[...new Set(list.map((o) => o.currency))].join(" · ")}</span></div>
            <div className="mt-3 flex flex-wrap gap-1.5">{[...new Map(list.map((o) => [o.provider, o])).values()].map((o) => <span key={o.provider} className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs">{o.logo && <img src={o.logo} alt="" width={28} height={14} className="h-5 w-9 object-contain" />}{o.name}</span>)}</div>
          </div>
        );
      })}
    </div>
  );
}

const UTIL_VIEWS = [["overview", "Overview"], ["airtime", "Airtime"], ["prices", "Price list"], ["create", "Create bill"], ["history", "History"]] as const;
type Bill = { id: string; name: string; category: string; country: string; currency: string; amount: number | null; account_ref: string | null; description: string | null; created_at: string };
function useBills() {
  return useQuery({ queryKey: ["bills"], queryFn: async () => { const { data, error } = await supabase.from("bills").select("*").order("created_at", { ascending: false }); if (error) throw error; return (data ?? []) as Bill[]; } });
}
const COUNTRY_OPTIONS: Option[] = COUNTRIES.map((c) => ({ value: c.code, label: c.name, hint: c.currency }));
const TYPE_OPTIONS: Option[] = [{ value: "all", label: "All types" }, ...UTILITY_TYPES.map((t) => ({ value: t, label: t })), { value: "Other", label: "Other" }];

function Utilities({ verified, country }: { verified: boolean; country: string }) {
  const search = Route.useSearch();
  const view = search.view ?? "overview";
  return (
    <div className="space-y-4">
      <div className="flex gap-1 md:hidden">
        {UTIL_VIEWS.map(([v, l]) => <Link key={v} to="/dashboard" search={{ tab: "utilities", view: v }} className={`rounded-full px-3 py-1.5 text-xs ${view === v ? "bg-primary text-primary-foreground" : "bg-card"}`}>{l}</Link>)}
      </div>
      {view === "prices" ? <PriceList country={country} /> : view === "airtime" ? <Airtime verified={verified} country={country} /> : view === "create" ? <CreateBill country={country} /> : view === "history" ? <UtilityHistory /> : <UtilityOverview verified={verified} country={country} />}
    </div>
  );
}

function UtilityOverview({ verified, country }: { verified: boolean; country: string }) {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const cc = search.ucountry ?? country;
  const type = search.utype ?? "all";
  const c = COUNTRIES.find((x) => x.code === cc) ?? COUNTRIES[0];
  const bills = useBills();
  const mine = (bills.data ?? []).filter((b) => b.country === cc && (type === "all" || b.category === type));
  const list = utilitiesFor(cc, type);
  const set = (k: "ucountry" | "utype", v: string) => navigate({ to: "/dashboard", search: { ...search, tab: "utilities", [k]: v } });
  return (
    <>
      <div className={card + " grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px_180px] sm:items-end"}>
        <div className="min-w-0"><h2 className="font-semibold">Utilities</h2><p className="text-sm text-muted-foreground">Airtime, power, water, TV and internet for {c?.name}.</p></div>
        <Pick label="Country" options={COUNTRY_OPTIONS} value={cc} onChange={(v) => set("ucountry", v)} />
        <Pick label="Type" options={TYPE_OPTIONS} value={type} onChange={(v) => set("utype", v)} />
      </div>
      {!verified && <Locked what="Bill payments" />}
      <div className="flex flex-wrap gap-2">
        {UTILITY_TYPES.map((utility) => <Button key={utility} asChild variant="outline" className="rounded-[6px]"><Link to="/dashboard" search={{ tab: "utilities", view: "prices", ucountry: cc, utype: utility }}><Zap className="h-4 w-4" />{utility}<ArrowRight className="h-4 w-4" /></Link></Button>)}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {list.map((u) => (
          <Link key={`${u.type}-${u.provider}`} to="/dashboard" search={{ tab: "utilities", view: "prices", ucountry: cc, utype: u.type, uprovider: u.provider }} className="min-w-0 rounded-[8px] border border-border bg-card p-4 text-left hover:border-primary focus-visible:outline-2 focus-visible:outline-ring">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{u.type}</p>
            <p className="mt-1 break-words font-semibold">{u.provider}</p>
            <ArrowRight className="mt-3 h-4 w-4 text-primary" />
          </Link>
        ))}
        {mine.map((b) => (
          <Link key={b.id} to="/dashboard" search={{ tab: "utilities", view: "prices", ucountry: cc, utype: b.category, uprovider: b.name }} className="min-w-0 rounded-[8px] border border-dashed border-primary/50 bg-card p-4 text-left hover:border-primary">
            <p className="text-[11px] uppercase tracking-wide text-primary">Your bill · {b.category}</p>
            <p className="mt-1 truncate font-semibold">{b.name}</p>
            {b.amount != null && <p className="text-xs text-muted-foreground">{fmt(b.amount, b.currency)}</p>}
          </Link>
        ))}
        {list.length + mine.length === 0 && <p className="col-span-full py-6 text-center text-sm text-muted-foreground">No utilities of this type here yet. <Link to="/dashboard" search={{ tab: "utilities", view: "create" }} className="text-primary underline">Create your own bill</Link></p>}
      </div>
    </>
  );
}

function PayBill({ item, currency, onClose }: { item: { provider: string; type: string; amount?: number | null; account?: string | null } | null; currency: string; onClose: () => void }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: async (f: FormData) => {
      const amount = Number(f.get("amount"));
      const account = String(f.get("account") ?? "").trim();
      if (!(amount > 0) || !account) throw new Error("Enter an amount and account number");
      const { error } = await supabase.from("transactions").insert({ kind: "payout", method: `${item?.type}: ${item?.provider}`, amount, currency, counterparty: account });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Bill paid"); qc.invalidateQueries({ queryKey: ["transactions"] }); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="w-[calc(100%_-_2rem)] max-w-md rounded-[8px]">
        <DialogHeader><DialogTitle>Pay {item?.provider}</DialogTitle><DialogDescription>{item?.type} · paid from your {currency} wallet</DialogDescription></DialogHeader>
        <form key={item?.provider} onSubmit={(e) => { e.preventDefault(); m.mutate(new FormData(e.currentTarget)); }} className="space-y-3">
          <label className="block text-sm">{item?.type === "Airtime" ? "Phone number" : "Account / meter number"}<input name="account" defaultValue={item?.account ?? ""} required className={input + " mt-1"} /></label>
          <label className="block text-sm">Amount ({currency})<input name="amount" type="number" min="1" step="any" defaultValue={item?.amount ?? ""} required className={input + " mt-1"} /></label>
          <Button type="submit" disabled={m.isPending} className="w-full rounded-[6px]">{m.isPending ? "Paying…" : "Pay bill"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Price = { id: string; network: string; country: string; currency: string; face_value: number; price: number };
function Airtime({ verified, country }: { verified: boolean; country: string }) {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const cc = search.ucountry ?? country;
  const cur = COUNTRIES.find((x) => x.code === cc)?.currency ?? "USD";
  const networks = utilitiesFor(cc, "Airtime").map((u) => u.provider);
  const balances = useBalances();
  const balance = (balances ?? []).find(([c]) => c === cur)?.[1] ?? 0;
  const tx = useTx();
  const rows = (tx.data ?? []).filter((t) => t.kind === "payout" && t.method.startsWith("Airtime: ") && t.currency === cur);
  const spent = rows.reduce((a, t) => a + Number(t.amount), 0);
  const prices = useQuery({ queryKey: ["airtime_prices", cc], queryFn: async () => { const { data, error } = await supabase.from("airtime_prices").select("*").eq("country", cc).eq("utility_type", "Airtime").order("network").order("face_value"); if (error) throw error; return (data ?? []) as Price[]; } });
  const [net, setNet] = useState("");
  const network = networks.includes(net) ? net : (networks[0] ?? "");
  const [pay, setPay] = useState<{ provider: string; type: string; amount?: number | null } | null>(null);
  const add = useMutation({
    mutationFn: async (f: FormData) => {
      const face = Number(f.get("face")), price = Number(f.get("price"));
      if (!network || !(face > 0) || !(price > 0)) throw new Error("Enter airtime value and your price");
      const { error } = await supabase.from("airtime_prices").insert({ network, country: cc, currency: cur, face_value: face, price, utility_type: "Airtime" });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Price added"); qc.invalidateQueries({ queryKey: ["airtime_prices"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("airtime_prices").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["airtime_prices"] }),
  });
  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="rounded-[8px] bg-ink p-5 text-ink-foreground">
          <div className="flex items-center justify-between gap-2"><p className="text-sm opacity-80">Airtime balance</p>
            <Pick dark label="Airtime country" options={COUNTRY_OPTIONS} value={cc} onChange={(v) => navigate({ to: "/dashboard", search: { tab: "utilities", view: "airtime", ucountry: v } })} className="w-40" /></div>
          <p className="mt-3 text-3xl font-semibold">{fmt(balance, cur)}</p>
          <p className="mt-1 text-xs opacity-70">From your {cur} wallet</p>
        </div>
        <div className={card}><p className="text-sm text-muted-foreground">Airtime sold</p><p className="mt-2 text-2xl font-semibold">{fmt(spent, cur)}</p><p className="text-xs text-muted-foreground">{rows.length} top-ups</p></div>
        <div className={card}><p className="text-sm text-muted-foreground">Networks</p><p className="mt-2 text-2xl font-semibold">{networks.length}</p><p className="truncate text-xs text-muted-foreground">{networks.join(", ") || "None in this country"}</p></div>
      </div>
      {!verified && <Locked what="Airtime top-ups" />}
      <div className={card}>
        <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Your price list</h2><Button asChild variant="outline" size="sm"><Link to="/dashboard" search={{ tab: "utilities", view: "prices", ucountry: cc, utype: "Airtime" }}>Price list<ArrowRight /></Link></Button></div>
        <p className="text-sm text-muted-foreground">Set what you charge customers for each airtime value.</p>
        <form onSubmit={(e) => { e.preventDefault(); add.mutate(new FormData(e.currentTarget)); e.currentTarget.reset(); }} className="mt-4 grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
          <div className="text-sm"><span>Network</span><Pick label="Network" options={networks.map((n) => ({ value: n, label: n }))} value={network} onChange={setNet} className="mt-1 w-full" /></div>
          <label className="block text-sm">Airtime value ({cur})<input name="face" type="number" min="1" step="any" required className={input + " mt-1"} /></label>
          <label className="block text-sm">Your price ({cur})<input name="price" type="number" min="1" step="any" required className={input + " mt-1"} /></label>
          <Button type="submit" disabled={add.isPending || !network} className="h-10 rounded-[6px]">Add price</Button>
        </form>
        {(prices.data ?? []).length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No prices set yet.</p> : (
          <div className="mt-4 overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-2">Network</th><th>Airtime</th><th>Your price</th><th>Margin</th><th /></tr></thead>
            <tbody className="divide-y divide-border">{(prices.data ?? []).map((r) => (
              <tr key={r.id}><td className="py-2.5 font-medium">{r.network}</td><td>{fmt(r.face_value, r.currency)}</td><td>{fmt(r.price, r.currency)}</td>
                <td className={r.price >= r.face_value ? "text-success" : "text-destructive"}>{fmt(r.price - r.face_value, r.currency)}</td>
                <td className="text-right whitespace-nowrap"><button disabled={!verified} onClick={() => setPay({ provider: r.network, type: "Airtime", amount: r.face_value })} className="rounded-full px-2 py-1 text-xs text-primary hover:bg-secondary disabled:opacity-50">Top up</button>
                  <button onClick={() => del.mutate(r.id)} className="rounded-full px-2 py-1 text-xs text-destructive hover:bg-destructive/10">Remove</button></td></tr>
            ))}</tbody></table></div>
        )}
      </div>
      <div className={card}><h2 className="font-semibold">Airtime transactions</h2><div className="mt-3"><TxTable rows={rows} empty="No airtime top-ups yet." /></div></div>
      <PayBill item={pay} currency={cur} onClose={() => setPay(null)} />
    </div>
  );
}

function PriceList({ country }: { country: string }) {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const profile = useProfile();
  const business = profile.data?.business_name || profile.data?.full_name || "Your business";
  const verified = canMoveMoneyOut(profile.data?.verification_status);
  const [pay, setPay] = useState<{ provider: string; type: string; amount: number } | null>(null);
  const cc = search.ucountry ?? country;
  const type = search.utype ?? "all";
  const selectedProvider = search.uprovider;
  const cur = COUNTRIES.find((x) => x.code === cc)?.currency ?? "USD";
  const q = useQuery({ queryKey: ["airtime_prices", cc, "all"], queryFn: async () => { const { data, error } = await supabase.from("airtime_prices").select("*").eq("country", cc); if (error) throw error; return data ?? []; } });
  const rows = utilityPriceList(mergePriceList(cc, (q.data ?? []).map((r) => ({ ...r, face_value: Number(r.face_value), price: Number(r.price) }))), type, selectedProvider);
  const [edit, setEdit] = useState<{ type: string; provider: string; face?: number; price?: number } | null>(null);
  const [t, setT] = useState("Airtime");
  const [prov, setProv] = useState("");
  const providers = [...new Set([...utilitiesFor(cc, t).map((u) => u.provider), ...(prov ? [prov] : [])])];
  const provider = providers.includes(prov) ? prov : (providers[0] ?? "");
  function open(r?: { type: string; provider: string; face?: number; price?: number }) {
    const ty = r?.type ?? (type !== "all" ? type : "Airtime");
    setT(ty); setProv(r?.provider ?? selectedProvider ?? ""); setEdit(r ?? { type: ty, provider: selectedProvider ?? "" });
  }
  const save = useMutation({
    mutationFn: async (f: FormData) => {
      const face = Number(f.get("face")), price = Number(f.get("price"));
      const network = provider || String(f.get("custom_provider") ?? "").trim();
      if (!network || !(face > 0) || !(price > 0)) throw new Error("Fill provider, value and price");
      const old = (q.data ?? []).find((r) => r.utility_type === t && r.network === network && Number(r.face_value) === face);
      const { error } = old
        ? await supabase.from("airtime_prices").update({ price }).eq("id", old.id)
        : await supabase.from("airtime_prices").insert({ utility_type: t, network, country: cc, currency: cur, face_value: face, price });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Price saved"); qc.invalidateQueries({ queryKey: ["airtime_prices"] }); setEdit(null); },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("airtime_prices").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Back to standard price"); qc.invalidateQueries({ queryKey: ["airtime_prices"] }); },
  });
  const set = (k: "ucountry" | "utype", v: string) => {
    const { uprovider: _provider, ...rest } = search;
    navigate({ to: "/dashboard", search: { ...rest, tab: "utilities", view: "prices", [k]: v } });
  };
  return (
    <div className="space-y-4">
      <Link to="/dashboard" search={{ tab: "utilities", view: "overview", ucountry: cc }} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">← Utilities</Link>
      <div className={card + " grid gap-3 lg:grid-cols-[minmax(0,1fr)_200px_170px_auto] lg:items-end"}>
        <div className="min-w-0"><p className="text-xs text-muted-foreground">{business}</p><h2 className="break-words text-lg font-semibold">{selectedProvider ? `${selectedProvider} price list` : type === "all" ? "Price list" : `${type} price list`}</h2><p className="text-sm text-muted-foreground">Standard prices apply until you set your own.</p></div>
        <Pick label="Price list country" options={COUNTRY_OPTIONS} value={cc} onChange={(v) => set("ucountry", v)} />
        <Pick label="Price list type" options={TYPE_OPTIONS} value={type} onChange={(v) => set("utype", v)} />
        <Button onClick={() => open()} className="h-10 rounded-[6px]"><Plus className="h-4 w-4" />Create price</Button>
      </div>
      <div className={card + " overflow-x-auto"}>
        {q.isLoading ? <TableSkeleton rows={4} /> : q.isError ? <p className="py-6 text-center text-sm text-destructive">Unable to load prices. Please reload.</p> : rows.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No prices yet{selectedProvider ? ` for ${selectedProvider}` : type !== "all" ? ` for ${type}` : ""}.</p> : (
          <table className="w-full min-w-[680px] text-sm [&_td]:pr-4 [&_th]:pr-4">
            <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-2">Type</th><th>Provider</th><th>Value</th><th>Price</th><th>Source</th><th /></tr></thead>
            <tbody className="divide-y divide-border">{rows.map((r) => (
              <tr key={`${r.type}${r.provider}${r.face}`}>
                <td className="py-2.5">{r.type}</td><td className="font-medium">{r.provider}</td><td>{fmt(r.face, cur)}</td><td className="font-semibold">{fmt(r.price, cur)}</td>
                <td><span className={`rounded-full px-2 py-0.5 text-[11px] ${r.custom ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{r.custom ? "Your price" : "Standard"}</span></td>
                <td className="whitespace-nowrap text-right">
                  <Button size="sm" variant="ghost" disabled={!verified} onClick={() => setPay({ provider: r.provider, type: r.type, amount: r.face })}>{verified ? <ArrowUpRight className="h-3 w-3" /> : <Lock className="h-3 w-3" />}Pay</Button>
                  <Button size="sm" variant="ghost" onClick={() => open(r)}>{r.custom ? "Edit" : "Customize"}</Button>
                  {r.custom && r.id && <Button size="sm" variant="ghost" onClick={() => del.mutate(r.id ?? "")} className="text-destructive">Remove</Button>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="w-[calc(100%_-_2rem)] max-w-md rounded-[8px]">
          <DialogHeader><DialogTitle>{edit?.provider ? "Customize price" : "Create price"}</DialogTitle><DialogDescription>{business} · {COUNTRIES.find((c) => c.code === cc)?.name} ({cur})</DialogDescription></DialogHeader>
          <form key={`${edit?.provider}${edit?.face}`} onSubmit={(e) => { e.preventDefault(); save.mutate(new FormData(e.currentTarget)); }} className="space-y-3">
            <div className="text-sm"><span>Type</span><Pick label="Price type" options={TYPE_OPTIONS.slice(1)} value={t} onChange={(v) => { setT(v); setProv(""); }} className="mt-1 w-full" /></div>
            {providers.length > 0
              ? <div className="text-sm"><span>Provider</span><Pick label="Price provider" options={providers.map((p) => ({ value: p, label: p }))} value={provider} onChange={setProv} className="mt-1 w-full" /></div>
              : <label className="block text-sm">Provider<input name="custom_provider" required defaultValue={edit?.provider ?? ""} className={input + " mt-1"} /></label>}
            <label className="block text-sm">Value ({cur})<input name="face" type="number" min="1" step="any" required defaultValue={edit?.face ?? ""} className={input + " mt-1"} /></label>
            <label className="block text-sm">Your price ({cur})<input name="price" type="number" min="1" step="any" required defaultValue={edit?.price ?? ""} className={input + " mt-1"} /></label>
            <Button type="submit" disabled={save.isPending} className="w-full rounded-[6px]">{save.isPending ? "Saving…" : "Save price"}</Button>
          </form>
        </DialogContent>
      </Dialog>
      <PayBill item={pay} currency={cur} onClose={() => setPay(null)} />
    </div>
  );
}

function CreateBill({ country }: { country: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [cc, setCc] = useState(country);
  const [cat, setCat] = useState<string>("Electricity");
  const cur = COUNTRIES.find((x) => x.code === cc)?.currency ?? "USD";
  const m = useMutation({
    mutationFn: async (f: FormData) => {
      const name = String(f.get("name") ?? "").trim();
      const amt = String(f.get("amount") ?? "");
      if (!name) throw new Error("Give the bill a name");
      const { error } = await supabase.from("bills").insert({ name, category: cat, country: cc, currency: cur, amount: amt ? Number(amt) : null, account_ref: String(f.get("account") ?? "").trim() || null, description: String(f.get("description") ?? "").trim() || null });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Bill created"); qc.invalidateQueries({ queryKey: ["bills"] }); navigate({ to: "/dashboard", search: { tab: "utilities", view: "history" } }); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(new FormData(e.currentTarget)); }} className={card + " grid max-w-3xl gap-4 sm:grid-cols-2"}>
      <div className="sm:col-span-2"><h2 className="font-semibold">Create your own bill</h2><p className="text-sm text-muted-foreground">Your customers and team can pay it like any utility.</p></div>
      <label className="block text-sm sm:col-span-2">Bill name<input name="name" required maxLength={120} placeholder="e.g. Estate service charge" className={input + " mt-1"} /></label>
      <div className="text-sm"><span>Type</span><Pick label="Bill type" options={TYPE_OPTIONS.slice(1)} value={cat} onChange={setCat} className="mt-1 w-full" /></div>
      <div className="text-sm"><span>Country</span><Pick label="Bill country" options={COUNTRY_OPTIONS} value={cc} onChange={setCc} className="mt-1 w-full" /></div>
      <label className="block text-sm">Amount ({cur}, optional)<input name="amount" type="number" min="1" step="any" className={input + " mt-1"} /></label>
      <label className="block text-sm">Account / reference (optional)<input name="account" className={input + " mt-1"} /></label>
      <label className="block text-sm sm:col-span-2">Description (optional)<textarea name="description" rows={2} className={input + " mt-1"} /></label>
      <Button type="submit" disabled={m.isPending} className="rounded-[6px] sm:col-span-2 sm:w-40">{m.isPending ? "Creating…" : "Create bill"}</Button>
    </form>
  );
}

function UtilityHistory() {
  const bills = useBills();
  const qc = useQueryClient();
  const tx = useTx();
  const paid = (tx.data ?? []).filter((t) => t.kind === "payout" && /^(Airtime|Electricity|Water|TV|Internet|Other): /.test(t.method));
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("bills").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Bill removed"); qc.invalidateQueries({ queryKey: ["bills"] }); },
  });
  return (
    <div className="space-y-4">
      <div className={card}>
        <h2 className="font-semibold">Bill payments</h2>
        <div className="mt-3"><TxTable rows={paid} empty="No bill payments yet." /></div>
      </div>
      <div className={card}>
        <h2 className="font-semibold">Your bills</h2>
        {(bills.data ?? []).length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No bills created yet.</p> : (
          <ul className="mt-3 divide-y divide-border">
            {(bills.data ?? []).map((b) => (
              <li key={b.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                <div className="min-w-0"><p className="truncate text-sm font-medium">{b.name}</p><p className="truncate text-xs text-muted-foreground">{b.category} · {COUNTRIES.find((c) => c.code === b.country)?.name ?? b.country} · {b.amount != null ? fmt(b.amount, b.currency) : "Any amount"}</p></div>
                <button onClick={() => del.mutate(b.id)} className="rounded-full px-2 py-1 text-xs text-destructive hover:bg-destructive/10">Remove</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

const card = "rounded-[8px] bg-card p-5";
const input = "w-full rounded-[6px] border border-input bg-card px-3 py-2.5 text-sm outline-hidden focus:ring-2 focus:ring-ring";

function WalletActions({ verified }: { verified: boolean }) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-2">
      <Button asChild size="sm" className="rounded-[6px]"><Link to="/dashboard" search={{ tab: "deposit" }}><Plus />Deposit</Link></Button>
      <Button asChild size="sm" variant="outline" className="rounded-[6px] text-foreground"><Link to="/dashboard" search={{ tab: "withdraw" }}><ArrowUpRight />Withdraw</Link></Button>
    </div>
  );
}

function Overview({ verified }: { verified: boolean }) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const currencies = useBalanceCurrencies();
  const cur = search.cur && currencies.includes(search.cur) ? search.cur : "USD";
  const tx = useTx();
  const cards = useQuery({ queryKey: ["cards"], queryFn: async () => {
    const { data, error } = await supabase.from("virtual_cards").select("*").order("created_at");
    if (error) throw error;
    return data ?? [];
  } });
  const balances = useBalances();
  const payins = (tx.data ?? []).filter((t) => t.kind === "payin").length;
  const payouts = (tx.data ?? []).filter((t) => t.kind === "payout").length;
  const customers = new Set((tx.data ?? []).map((t) => t.counterparty?.trim()).filter(Boolean)).size;
  const summaries = [
    { label: "Pay-ins", value: payins, detail: "Payments received", icon: ArrowDownLeft },
    { label: "Payouts", value: payouts, detail: "Payments sent", icon: ArrowUpRight },
    { label: "Cards", value: cards.data?.length ?? 0, detail: "Virtual cards", icon: CreditCard },
    { label: "Customers", value: customers, detail: "Transaction customers", icon: Users },
  ];
  return (
    <>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)]">
        <section aria-label="Balance summary" className="min-w-0 rounded-2xl bg-card-gradient p-5 text-primary-foreground shadow-soft">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs opacity-80"><span>Livra Wallet</span><Wallet className="h-4 w-4 shrink-0" /></div>
          <h2 className="mt-6 text-sm font-medium opacity-80">Wallet balance</h2>
          <div className="mt-1 grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
            <div className="min-w-0">
              <p className="break-words text-3xl font-bold">{balances.some(([c, v]) => v !== 0 && c !== cur && (!RATES[c] || !RATES[cur])) ? "Conversion unavailable" : fmt(totalIn(balances, cur), cur)}</p>
            </div>
            <Pick dark label="Display currency" value={cur} onChange={(v) => navigate({ to: ".", replace: true, search: (prev) => ({ ...prev, cur: v }) })} options={currencies.map((c) => CURRENCY_OPTIONS.find((o) => o.value === c) ?? { value: c, label: c })} className="w-24" />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Link to="/dashboard" search={{ tab: "deposit" }} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-accent px-3 text-sm font-semibold text-accent-foreground"><Plus className="h-4 w-4" />Deposit</Link>
            <Link to="/dashboard" search={{ tab: "withdraw" }} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-primary-foreground/15 px-3 text-sm font-semibold hover:bg-primary-foreground/25"><ArrowUpRight className="h-4 w-4" />Withdraw</Link>
          </div>
        </section>
        <div className="grid min-w-0 grid-cols-2 gap-3">
          {summaries.map((s) => (
            <section key={s.label} aria-label={s.label + " summary"} className="min-w-0 rounded-[8px] border border-border bg-card px-4 py-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><h2 className="min-w-0 text-xs font-medium text-muted-foreground">{s.label}</h2><s.icon className="h-4 w-4 shrink-0 text-primary" /></div>
              <p className="mt-2 text-2xl font-semibold">{s.value}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{s.detail}</p>
            </section>
          ))}
        </div>
      </div>
      <section className="min-w-0 rounded-[8px] border border-border bg-card px-4 py-4 sm:px-5">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><h2 className="min-w-0 font-semibold">Recent transactions</h2><Button asChild variant="ghost" size="sm"><Link to="/dashboard" search={{ tab: "transactions" }}>View all<ArrowRight /></Link></Button></div>
        <TxTable rows={(tx.data ?? []).slice(0, 8)} />
      </section>
    </>
  );
}

function TxTable({ rows, empty, loading: busy = false }: { rows: Tx[]; empty?: string | undefined; loading?: boolean }) {
  const navigate = Route.useNavigate();
  const loading = useTx().isPending || busy;
  if (loading) return <TableSkeleton />;
  if (rows.length === 0) return <p className="py-8 text-center text-sm text-muted-foreground">{empty ?? "No transactions yet."}</p>;
  const open = (id: string) => void navigate({ to: ".", search: (prev) => ({ ...prev, tx: id }) });
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground"><tr><th className="px-2 py-3">Price</th><th className="px-2">ID</th><th className="px-2">Customer</th><th className="px-2">Date</th><th className="px-2">Status</th><th className="relative w-10"><span className="sr-only">Details</span></th></tr></thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id} onClick={() => open(t.id)} className="cursor-pointer border-t border-border transition-colors hover:bg-muted/70">
              <td className={`whitespace-nowrap px-2 py-3 font-medium ${t.kind === "payin" ? "text-success" : ""}`}>{t.kind === "payin" ? "+" : "−"}{fmt(Number(t.amount), t.currency)}</td>
              <td className="px-2 font-mono text-xs"><Button variant="link" size="sm" className="h-auto max-w-40 justify-start truncate p-0 font-mono text-xs" onClick={(e) => { e.stopPropagation(); open(t.id); }} aria-label={`View transaction ${t.id}`}>{t.id}</Button></td>
              <td className="max-w-48 truncate px-2">{t.counterparty ?? "—"}</td>
              <td className="whitespace-nowrap px-2 text-xs text-muted-foreground">{new Date(t.created_at).toLocaleDateString()}</td>
              <td className="px-2"><TransactionStatus status={t.status} /></td>
              <td><ArrowRight className="h-4 w-4 text-muted-foreground" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One transaction on its own page (?tx=<id>), reached from any transaction table. */
function TransactionPage({ id }: { id: string }) {
  const navigate = Route.useNavigate();
  const tx = useTx();
  const t = tx.data?.find((x) => x.id === id);
  return (
    <DetailsPage title="Transaction details" subtitle="Payment record" loading={tx.isPending} missing={t ? "" : "This transaction could not be found."}
      onBack={() => void navigate({ to: ".", search: ({ tx: _tx, ...rest }) => rest })}
      amount={t ? `${t.kind === "payin" ? "+" : "−"}${fmt(Number(t.amount), t.currency)}` : undefined} status={t ? <TransactionStatus status={t.status} /> : null}
      rows={t ? [["ID", t.id], ["Reference", t.reference], ["Customer", t.counterparty ?? "—"], ["Date", new Date(t.created_at).toLocaleString()], ["Type", t.kind], ["Payment method", t.method], ["Currency", t.currency], ["Arrives", settlement(t.kind, t.method).eta]] : []} />
  );
}

function TransactionStatus({ status }: { status: string }) {
  const tone = ["completed", "success", "successful"].includes(status) ? "bg-success/10 text-success" : ["failed", "cancelled", "reversed"].includes(status) ? "bg-destructive/10 text-destructive" : "bg-secondary text-primary";
  return <span className={`inline-flex rounded-[6px] px-2 py-1 text-xs font-medium capitalize ${tone}`}>{status}</span>;
}

const txSchema = z.object({
  method: z.string().min(1).max(40),
  currency: z.string().length(3),
  amount: z.coerce.number().positive().max(10_000_000),
  counterparty: z.string().trim().min(3, "Fill in the payment information").max(120),
});

const METHOD_ICON = { mobile: Smartphone, bank: Landmark, card: CreditCard, other: Wallet } as const;
function MoveMoney(props: { kind: "payin" | "payout" | "withdraw"; country: string; verified: boolean }) {
  return props.kind === "withdraw" ? <WithdrawMoney country={props.country} verified={props.verified} /> : <PawaPayMoney {...props} />;
}

function Locked({ what }: { what: string }) {
  return (
    <div className={card + " py-14 text-center"}>
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-secondary text-primary"><Lock className="h-5 w-5" /></span>
      <h2 className="mt-4 text-lg font-semibold">{what} need a verified account</h2>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">Submit your business verification to unlock this service.</p>
      <Link to="/dashboard" search={{ tab: "settings", view: "verification" }} className="mt-5 inline-flex rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground">Verify account</Link>
    </div>
  );
}

function Exchange() {
  const [from, setFrom] = useState("USD"); const [to, setTo] = useState("KES"); const [amt, setAmt] = useState(100);
  const out = (amt / (RATES[from] ?? 1)) * (RATES[to] ?? 1);
  return (
    <div className={card + " max-w-xl space-y-3"}>
      <h2 className="font-semibold">Currency exchange</h2>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <input type="number" className={input} value={amt} onChange={(e) => setAmt(Number(e.target.value) || 0)} aria-label="Amount to convert" />
        <Pick label="From currency" value={from} onChange={setFrom} options={CURRENCY_OPTIONS} className="h-full w-24" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <div className="rounded-[6px] bg-secondary px-3 py-2.5 text-lg font-semibold">{fmt(out, to)}</div>
        <Pick label="To currency" value={to} onChange={setTo} options={CURRENCY_OPTIONS} className="h-full w-24" />
      </div>
      <p className="text-xs text-muted-foreground">Indicative rate: 1 {from} = {((RATES[to] ?? 1) / (RATES[from] ?? 1)).toFixed(4)} {to}</p>
    </div>
  );
}

const CARD_VIEWS = [["overview", "Overview"], ["list", "Cards"]] as const;
type VCard = { id: string; label: string; holder_name: string | null; last4: string; spend_limit: number; currency: string; frozen: boolean; template: string; color: string | null; bg_image: string | null; logo_url: string | null; created_at: string; whop_id: string; status: string; design_saved: boolean };

function useCards() {
  const read = useServerFn(getRealCards);
  const profile = useProfile();
  // Cards show the account holder's own name, never the Whop account owner's.
  const holder = profile.data?.business_name || profile.data?.full_name || null;
  const q = useQuery({ queryKey: ["cards"], queryFn: async () => {
    const [live, saved] = await Promise.all([read(), supabase.from("virtual_cards").select("*").order("created_at")]);
    // A design record is optional, never evidence that a real card exists.
    const designs = (saved.data ?? []) as (Partial<VCard> & { id: string })[];
    return live.cards.map((r): VCard => {
      const d = designs.find((x) => x.whop_id === r.id);
      return { id: d?.id ?? r.id, whop_id: r.id, label: r.label, holder_name: d?.holder_name ?? null, last4: r.last4 ?? "", spend_limit: r.loaded, currency: "USD", frozen: r.status === "frozen", status: r.status, template: d?.template ?? "classic", color: d?.color ?? null, bg_image: d?.bg_image ?? null, logo_url: d?.logo_url ?? null, created_at: r.created_at ?? "", design_saved: !!d };
    });
  } });
  return { ...q, data: q.data?.map((c) => ({ ...c, holder_name: holder ?? c.holder_name })) };
}

/** Real cards live at Whop; the server only returns the ones this business issued. */
function useRealCards() {
  const read = useServerFn(getRealCards);
  return useQuery({ queryKey: ["real-cards"], queryFn: () => read() });
}
type RealCard = Awaited<ReturnType<typeof getRealCard>>;

function CardFunding({ c, real }: { c: VCard; real: RealCard }) {
  const fund = useServerFn(fundRealCard);
  const qc = useQueryClient();
  const [direction, setDirection] = useState<"topup" | "pullout" | null>(null);
  const [amount, setAmount] = useState("");
  const available = direction === "topup" ? real.available : real.balance;
  const transfer = useMutation({
    mutationFn: async () => {
      if (!direction) throw new Error("Choose a transfer action");
      const refused = cardFundingError(direction, Number(amount), { loaded: real.loaded, spent: real.spent, canceled: real.status === "canceled" }, real.available);
      if (refused) throw new Error(refused);
      return fund({ data: { id: real.id, direction, amount: Number(amount) } });
    },
    onSuccess: async () => {
      toast.success(direction === "topup" ? "Card topped up" : "Funds returned to your balance");
      setDirection(null); setAmount("");
      await Promise.all([qc.invalidateQueries({ queryKey: ["cards"] }), qc.invalidateQueries({ queryKey: ["real-card", real.id] }), qc.invalidateQueries({ queryKey: ["real-cards"] })]);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return <>
    <div className="border-b border-border py-4">
      <p className="mt-1 text-xs text-muted-foreground">{fmt(real.available, "USD")} available to load from card and wallet payments you received in USD.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button className="rounded-[6px]" disabled={real.status === "canceled"} onClick={() => { setAmount(""); setDirection("topup"); }}><Plus className="h-4 w-4" />Top up</Button>
        <Button variant="outline" className="rounded-[6px]" disabled={real.status === "canceled"} onClick={() => { setAmount(""); setDirection("pullout"); }}><ArrowUpRight className="h-4 w-4" />Pull out to balance</Button>
      </div>
    </div>
    <Dialog open={direction !== null} onOpenChange={(open) => { if (!open && !transfer.isPending) setDirection(null); }}>
      <DialogContent className="w-[calc(100%_-_2rem)] rounded-[8px] sm:max-w-sm">
        <DialogHeader><DialogTitle>{direction === "topup" ? "Top up card" : "Pull out to balance"}</DialogTitle><DialogDescription>{direction === "topup" ? `From your balance to ${c.label}. Other currencies are converted to USD.` : `From ${c.label} back to your balance.`}</DialogDescription></DialogHeader>
        {real.status === "frozen" ? <p className="text-sm text-muted-foreground">Unfreeze this card before transferring funds.</p> : <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); transfer.mutate(); }}>
          <p className="text-sm text-muted-foreground">Available {direction === "topup" ? "to load" : "on card"} <span className="font-semibold text-foreground">{fmt(available, "USD")}</span></p>
          <div><label htmlFor="card-transfer-amount" className="text-xs text-muted-foreground">Amount (USD)</label><input id="card-transfer-amount" className={input} type="number" min="0.01" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <Button type="submit" disabled={transfer.isPending} className="w-full rounded-[6px]">{transfer.isPending ? "Transferring…" : direction === "topup" ? "Confirm top up" : "Confirm pull out"}</Button>
        </form>}
      </DialogContent>
    </Dialog>
  </>;
}


function Cards() {
  const search = Route.useSearch();
  const view = search.view ?? "overview";
  return (
    <div className="space-y-4">
      <div className="flex gap-1.5 md:hidden">
        {CARD_VIEWS.map(([v, l]) => <Link key={v} to="/dashboard" search={{ tab: "cards", view: v }} className={`rounded-full px-3 py-1.5 text-xs ${view === v ? "bg-primary text-primary-foreground" : "bg-card"}`}>{l}</Link>)}
      </div>
      {view === "details" && search.card ? <CardDetails key={search.card} id={search.card} /> : view === "edit" && search.card ? <CardEdit id={search.card} /> : view === "list" ? <CardList /> : <CardsOverview />}
    </div>
  );
}

function IssueCard() {
  const issue = useServerFn(issueRealCard);
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const real = useRealCards();
  const available = real.data?.available ?? 0;
  const create = useMutation({
    mutationFn: async (v: { label: string; amount: number }) => {
      // The card is issued by Whop first; our record only keeps its name and design.
      return issue({ data: { ...v, key } });
    },
    onSuccess: async (issued) => {
      toast.success(issued.issued ? "Real card issued" : "Whop is preparing your card");
      setOpen(false); setKey(""); setLabel(""); setAmount("");
      await Promise.all([qc.invalidateQueries({ queryKey: ["cards"] }), qc.invalidateQueries({ queryKey: ["real-cards"] })]);
      navigate({ to: "/dashboard", search: { tab: "cards", view: "details", card: issued.id } });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <>
      <Button onClick={() => { if (!key) setKey(crypto.randomUUID()); setOpen(true); }} className="rounded-full"><Plus className="h-4 w-4" />Issue card</Button>
      <Dialog open={open} onOpenChange={(o) => { if (!create.isPending) setOpen(o); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-[8px] sm:max-w-md">
          <DialogHeader><DialogTitle>Issue a card</DialogTitle><DialogDescription>Create a new real Whop card, with its own number. The card is created active. Optionally top it up now from your balance; any currency is converted to USD.</DialogDescription></DialogHeader>
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            const p = z.object({ label: z.string().trim().min(2).max(40), amount: z.coerce.number().min(0).max(100000) }).safeParse(f);
            if (!p.success) { toast.error("Enter a card name and a top up of zero or more"); return; }
            create.mutate(p.data);
          }}>
            <div><label className="text-xs text-muted-foreground" htmlFor="c-label">Card name</label><input id="c-label" name="label" value={label} onChange={(e) => { setLabel(e.target.value); setKey(crypto.randomUUID()); }} required className={input} placeholder="e.g. Online shopping" /></div>
            <div><label className="text-xs text-muted-foreground" htmlFor="c-amount">Top up now (USD, optional)</label><input id="c-amount" name="amount" value={amount || "0"} onChange={(e) => { setAmount(e.target.value); setKey(crypto.randomUUID()); }} type="number" min="0" step="0.01" required className={input} /></div>
            <p className="text-xs text-muted-foreground">No funds needed to create the card. Top up any amount later from your balance.</p>
            <p className="text-sm text-muted-foreground">Available to load (all balances in USD) {real.isLoading ? "…" : <span className="font-semibold text-foreground">{fmt(available, "USD")}</span>}</p>
            {real.error && <p role="alert" className="text-sm text-destructive">{real.error instanceof Error ? real.error.message : "Unable to check your balance."}</p>}
            {create.error && <p role="alert" className="text-sm text-destructive">{create.error.message}</p>}
            <p className="text-xs text-muted-foreground">Issued under the platform owner’s Whop identity. Whop may review issuance before providing card information.</p>
            <Button type="submit" disabled={create.isPending || real.isLoading || !!real.error} className="w-full rounded-[6px]">{create.isPending ? "Issuing…" : "Issue card"}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function CardRows({ list }: { list: VCard[] }) {
  if (list.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">No cards yet. Use "Issue card" at the top.</p>;
  return (
    <ul className="divide-y divide-border">
      {list.map((c) => (
        <li key={c.id}>
          <Link to="/dashboard" search={{ tab: "cards", view: "details", card: c.id }} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3 hover:bg-muted/50">
            <span style={{ background: cardBackground(c) }} className="h-8 w-12 shrink-0 rounded-[4px]" />
            <span className="min-w-0"><span className="block truncate font-medium">{c.label}</span><span className="block truncate text-xs text-muted-foreground">{c.holder_name ?? "—"} · •••• {c.last4}</span></span>
            <span className="text-right text-xs"><span className="block font-semibold">{fmt(Number(c.spend_limit), c.currency)}</span><span className={c.frozen ? "text-destructive" : "text-muted-foreground"}>{c.status}</span></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function CardsOverview() {
  const q = useCards();
  const list = q.data ?? [];
  const real = useRealCards();
  const total = (real.data?.cards ?? []).reduce((s, t) => s + t.spent, 0);
  const stats = [
    { label: "Cards", value: String(list.length) },
    { label: "Active", value: String(list.filter((c) => c.status === "active").length) },
    { label: "Frozen", value: String(list.filter((c) => c.frozen).length) },
    { label: "Card spend", value: fmt(total, "USD") },
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => <div key={s.label} className={card}><p className="text-xs text-muted-foreground">{s.label}</p><p className="mt-1 text-xl font-semibold">{s.value}</p></div>)}
      </div>
      <div className={card}>
        <div className="flex items-center justify-between"><h2 className="font-semibold">Recent cards</h2><Link to="/dashboard" search={{ tab: "cards", view: "list" }} className="text-sm text-primary">View all</Link></div>
        {q.isLoading ? <TableSkeleton /> : q.error ? <p role="alert" className="mt-3 text-sm text-destructive">{q.error instanceof Error ? q.error.message : "Unable to load Whop cards."}</p> : <CardRows list={list.slice(-5).reverse()} />}
            </div>
    </div>
  );
}

function CardList() {
  const q = useCards();
  return <div className={card}><h2 className="font-semibold">All cards</h2><div className="mt-2">{q.isLoading ? <TableSkeleton /> : q.error ? <p role="alert" className="text-sm text-destructive">{q.error instanceof Error ? q.error.message : "Unable to load Whop cards."}</p> : <CardRows list={q.data ?? []} />}</div></div>;
}

function CardDetails({ id }: { id: string }) {
  const read = useServerFn(getRealCard);
  const update = useServerFn(setRealCardState);
  const qc = useQueryClient();
  const q = useCards();
  const c = (q.data ?? []).find((x) => x.id === id || x.whop_id === id);
  const profile = useProfile();
  const whopId = c?.whop_id ?? "";
  const real = useQuery({ queryKey: ["real-card", whopId], enabled: !!whopId, queryFn: () => read({ data: { id: whopId, reveal: false } }) });
  const [secrets, setSecrets] = useState<RealCard["secrets"]>(null);
  useEffect(() => {
    setSecrets(null);
  }, [whopId]);
  useEffect(() => {
    if (!secrets) return;
    const hide = () => { if (document.hidden) setSecrets(null); };
    const timer = window.setTimeout(() => setSecrets(null), 60000);
    document.addEventListener("visibilitychange", hide);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", hide); };
  }, [secrets]);
  const reveal = useMutation({
    mutationFn: () => read({ data: { id: whopId, reveal: true } }),
    onSuccess: (r) => setSecrets(r.secrets),
    onError: (e: Error) => toast.error(e.message),
  });
  const state = useMutation({
    mutationFn: async (action: "freeze" | "unfreeze" | "cancel") => {
      await update({ data: { id: whopId, action } });

    },
    onSuccess: (_d, action) => { if (action === "cancel") toast.success("Card cancelled. Its unspent money is back in your balance."); setSecrets(null); qc.invalidateQueries({ queryKey: ["cards"] }); qc.invalidateQueries({ queryKey: ["real-card", whopId] }); qc.invalidateQueries({ queryKey: ["real-cards"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (q.isLoading) return <div className={card + " max-w-3xl"}><DetailsSkeleton /></div>;
  if (q.error) return <p role="alert" className={card + " text-sm text-destructive"}>{q.error instanceof Error ? q.error.message : "Unable to load your Whop cards."}</p>;
  if (!c) return <p className={card + " text-sm"}>Card not found. <Link to="/dashboard" search={{ tab: "cards", view: "list" }} className="text-primary underline">Back to cards</Link></p>;
  const r = real.data;
  const holder = profile.data?.business_name || profile.data?.full_name || c.holder_name;
  const canceled = r?.status === "canceled";
  const frozen = r ? r.status === "frozen" : c.frozen;
  const status = !r ? c.status : canceled ? "Cancelled" : frozen ? "Frozen" : r.status === "active" ? "Active" : r.status;
  const face = { ...c, frozen: frozen || canceled, last4: r?.last4 ?? c.last4, spend_limit: r?.loaded ?? c.spend_limit, holder_name: holder ?? null };
  const rows: [string, string][] = [["Card name", c.label], ["Name on card", face.holder_name ?? "—"], ["Number", cardNumberText(secrets?.number, face.last4, !!secrets)], ["Expiry date", secrets ? r?.expiry ?? "—" : "••/••"], ["Security code", secrets?.cvc ?? "•••"], ["Loaded", r ? fmt(r.loaded, "USD") : "—"], ["Spent", r ? fmt(r.spent, "USD") : "—"], ["Currency", "USD"], ["Status", status], ["Issued", c.created_at ? new Date(c.created_at).toLocaleDateString() : "—"]];
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-3">
        <Link to="/dashboard" search={{ tab: "cards", view: "list" }} className="text-sm text-muted-foreground hover:text-foreground">← All cards</Link>
        <CardFace c={face} big secrets={secrets} expiry={r?.expiry ?? null} status={status} onReveal={() => secrets ? setSecrets(null) : reveal.mutate()} revealing={reveal.isPending} revealDisabled={!r?.issued || canceled} />
        <div className={card + " grid grid-cols-2 gap-4"}>
          <div><p className="text-xs text-muted-foreground">Spend limit</p><p className="mt-1 text-xl font-semibold">{r ? fmt(r.loaded, "USD") : "—"}</p></div>
          <div><p className="text-xs text-muted-foreground">Balance</p><p className="mt-1 text-xl font-semibold">{r ? fmt(r.balance, "USD") : "—"}</p><p className="mt-1 text-[10px] text-muted-foreground">Limit minus pending and completed purchases</p></div>
        </div>
        {r && !r.issued && <p className="text-sm text-muted-foreground">Whop status: {r.status}. Card information appears only after Whop issues the card.</p>}
        {!whopId ? <p className={card + " text-sm text-muted-foreground"}>This card was made before real cards were available and cannot be used to pay. Issue a new card to get a real one.</p>
          : real.isLoading ? <div className="py-4"><DetailsSkeleton /></div>
          : !r ? <p className="py-4 text-sm text-destructive">{real.error instanceof Error ? real.error.message : "Unable to load this card."}</p>
          : <CardFunding c={c} real={r} />}
        {r && !canceled && <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" className="rounded-[6px]" disabled={state.isPending} onClick={() => state.mutate(frozen ? "unfreeze" : "freeze")}><Snowflake className="h-4 w-4" />{frozen ? "Unfreeze" : "Freeze"}</Button>

        </div>}
        <Button asChild className="w-full rounded-[6px]"><Link to="/dashboard" search={{ tab: "cards", view: "edit", card: c.id }}><Palette className="h-4 w-4" />Edit design</Link></Button>
        <dl className={card + " space-y-2 text-sm"}>{rows.map(([k, v]) => <div key={k} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3"><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 break-words text-right font-medium">{v}</dd></div>)}</dl>
        {r && !canceled && <Button variant="ghost" className="w-full rounded-[6px] text-destructive hover:text-destructive" disabled={state.isPending} onClick={() => { if (window.confirm("Cancel this card for good? Its unspent money returns to your balance.")) state.mutate("cancel"); }}>Cancel card</Button>}
      </div>
      <div className={card + " min-w-0"}><h2 className="font-semibold">Card transactions</h2><div className="mt-3"><TxTable rows={r?.tx ?? []} loading={!!whopId && real.isLoading} empty="No transactions on this card yet." /></div></div>
    </div>
  );
}

function CardEdit({ id }: { id: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const c = (useCards().data ?? []).find((x) => x.id === id || x.whop_id === id);
  const [d, setD] = useState<{ template: string; color: string | null; bg_image: string | null; logo_url: string | null } | null>(null);
  const [busy, setBusy] = useState("");
  const design = d ?? (c ? { template: c.template, color: c.color, bg_image: c.bg_image, logo_url: c.logo_url } : null);
  const save = useMutation({
    mutationFn: async () => {
      if (!design || !c) return;
      const result = c.design_saved
        ? await supabase.from("virtual_cards").update(design).eq("id", c.id)
        : await supabase.from("virtual_cards").insert({ ...design, label: c.label, whop_id: c.whop_id, holder_name: c.holder_name, last4: c.last4, currency: "USD" } as never);
      if (result.error) throw result.error;
    },
    onSuccess: () => { toast.success("Card design saved"); qc.invalidateQueries({ queryKey: ["cards"] }); navigate({ to: "/dashboard", search: { tab: "cards", view: "details", card: id } }); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!c || !design) return <div className={card + " max-w-3xl"}><DetailsSkeleton /></div>;
  const set = (p: Partial<typeof design>) => setD({ ...design, ...p });

  async function upload(kind: "bg_image" | "logo_url", file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) { toast.error("Choose an image under 5 MB"); return; }
    setBusy(kind);
    try {
      const { data: u } = await supabase.auth.getUser();
      const path = `${u.user?.id}/${id}/${kind}-${Date.now()}.${file.name.split(".").pop() ?? "png"}`;
      const up = await supabase.storage.from("card-designs").upload(path, file, { contentType: file.type });
      if (up.error) throw up.error;
      const s = await supabase.storage.from("card-designs").createSignedUrl(path, 60 * 60 * 24 * 365 * 5);
      if (s.error) throw s.error;
      set({ [kind]: s.data.signedUrl });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed"); }
    setBusy("");
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-3">
        <Link to="/dashboard" search={{ tab: "cards", view: "details", card: id }} className="text-sm text-muted-foreground hover:text-foreground">← Back to card</Link>
        <CardFace c={{ ...c, ...design }} big />
        <p className="text-xs text-muted-foreground">Preview. This design shows on the cards list and on the card details page.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" className="rounded-[6px]" onClick={() => setD(null)}>Reset</Button>
          <Button className="rounded-[6px]" disabled={save.isPending || busy !== ""} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save design"}</Button>
        </div>
      </div>
      <div className="min-w-0 space-y-4">
        <div className={card}>
          <h2 className="font-semibold">Templates</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {CARD_TEMPLATES.map((t) => (
              <button key={t.id} type="button" onClick={() => set({ template: t.id, color: null, bg_image: null })} aria-pressed={design.template === t.id && !design.color && !design.bg_image}
                className={`rounded-[8px] border-2 p-1 text-left text-xs ${design.template === t.id && !design.color && !design.bg_image ? "border-primary" : "border-transparent"}`}>
                <span style={{ background: t.bg }} className="block aspect-[1.586] w-full rounded-[6px]" /><span className="mt-1 block px-1">{t.name}</span>
              </button>
            ))}
          </div>
        </div>
        <div className={card + " grid gap-4 sm:grid-cols-3"}>
          <div><p className="text-sm font-semibold">Colour</p>
            <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><input type="color" aria-label="Card colour" value={design.color ?? "#3b2f9e"} onChange={(e) => set({ color: e.target.value, bg_image: null })} className="h-10 w-14 cursor-pointer rounded-[6px] border border-input bg-card" />{design.color ?? "Template colour"}</label></div>
          <div><p className="text-sm font-semibold">Background image</p>
            <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-[6px] bg-secondary px-3 py-2 text-sm"><Upload className="h-4 w-4" />{busy === "bg_image" ? "Uploading…" : "Upload background"}<input type="file" accept="image/*" className="sr-only" onChange={(e) => upload("bg_image", e.target.files?.[0])} /></label>
            {design.bg_image && <button type="button" onClick={() => set({ bg_image: null })} className="mt-1 block text-xs text-destructive">Remove background</button>}</div>
          <div><p className="text-sm font-semibold">Logo</p>
            <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-[6px] bg-secondary px-3 py-2 text-sm"><Upload className="h-4 w-4" />{busy === "logo_url" ? "Uploading…" : "Upload logo"}<input type="file" accept="image/*" className="sr-only" onChange={(e) => upload("logo_url", e.target.files?.[0])} /></label>
            {design.logo_url && <button type="button" onClick={() => set({ logo_url: null })} className="mt-1 block text-xs text-destructive">Remove logo</button>}</div>
        </div>
      </div>
    </div>
  );
}

