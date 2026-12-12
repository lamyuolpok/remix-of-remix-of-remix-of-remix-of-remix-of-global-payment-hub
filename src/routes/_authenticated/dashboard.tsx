import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import {
  Users, ArrowDownLeft, ArrowUpRight, ArrowRight, Plus, LayoutGrid, Wallet, ArrowLeftRight, Globe2, Zap, CreditCard, Code2, Settings, LogOut, Lock, ShieldCheck, Smartphone, Landmark, Snowflake, Download, Palette, Upload, FolderOpen, Link2,
} from "lucide-react";
import { ContentLibrary, PaymentLinks } from "@/components/sell";
import { Developer, DocsLink, SettingsView, StatusBadge } from "@/components/account";
import { DEV_VIEWS, SETTINGS_VIEWS } from "@/lib/account";
import { PhoneInput } from "@/components/phone-input";
import { toE164 } from "@/lib/phone";
import { supabase } from "@/integrations/supabase/client";
import { CARD_TEMPLATES, cardBackground, cardFunds, fundedWallets } from "@/lib/cards";
import { convert, UTILITY_TYPES, utilitiesFor, mergePriceList, utilityPriceList } from "@/lib/payments";
import { COUNTRIES, CURRENCIES, canMoveMoneyOut, RATES, filterTransactions, fmt, methodType, settlement, totalIn, transactionsCsv, walletBalances, type MethodType } from "@/lib/payments";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: z.object({ tab: z.string().optional(), action: z.string().optional(), type: z.string().optional(), status: z.string().optional(), from: z.string().optional(), to: z.string().optional(), cur: z.string().optional(), view: z.string().optional(), ucountry: z.string().optional(), utype: z.string().optional(), uprovider: z.string().optional(), card: z.string().optional(), folder: z.string().optional() }),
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
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "deposit", label: "Deposit", icon: ArrowDownLeft },
  { id: "withdraw", label: "Withdraw", icon: ArrowUpRight },
  { id: "balance", label: "Balance", icon: Wallet },
  { id: "transactions", label: "Transactions", icon: ArrowLeftRight },
  { id: "methods", label: "Payment methods", icon: Globe2 },
  { id: "utilities", label: "Utilities", icon: Zap },
  { id: "cards", label: "Virtual cards", icon: CreditCard },
  { id: "content", label: "Content", icon: FolderOpen },
  { id: "links", label: "Payment links", icon: Link2 },
  { id: "developer", label: "Developer", icon: Code2 },
  { id: "settings", label: "Settings", icon: Settings },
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
      const { data, error } = await supabase.from("transactions").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Tx[];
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
  const transfers = useCardTransfers();
  return useMemo(() => {
    if (!tx.data || !wallets.data || !transfers.data) return [];
    const b = fundedWallets(walletBalances(tx.data, wallets.data), transfers.data);
    return b.length ? b : [["USD", 0]];
  }, [tx.data, wallets.data, transfers.data]);
}

function AddWallet() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const have = new Set(useBalances().map(([c]) => c));
  const options = CURRENCIES.filter((c) => !have.has(c));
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
                <Pick id="w-currency" label="Currency" value={currency} onChange={setPicked} options={CURRENCY_OPTIONS.filter((o) => options.includes(o.value))} className="mt-1 w-full" /></div>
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

  async function signOut() {
    await supabase.auth.signOut();
    qc.clear();
    navigate({ to: "/auth" });
  }

  return (
    <div className="min-h-screen bg-muted font-sans">
      <div className="flex min-h-screen w-full">
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-card p-4 md:flex">
          <Link to="/" className="flex items-center gap-2 px-2 font-bold"><span className="grid h-8 w-8 place-items-center rounded-[6px] bg-primary text-primary-foreground">L</span> LIVRA PAYMENT</Link>
          <p className="mt-6 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Menu</p>
          <nav className="mt-2 space-y-0.5">
            {TABS.map((t) => (
              <div key={t.id}>
              <Link to="/dashboard" search={{ tab: t.id }}
                className={`flex items-center gap-2.5 rounded-[6px] px-3 py-2 text-sm ${tab === t.id ? "bg-primary text-primary-foreground" : "text-secondary-foreground hover:bg-secondary"}`}>
                <t.icon className="h-4 w-4" />{t.label}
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
                <p className="truncate text-sm font-semibold">{business}</p>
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
              <h1 className="truncate text-lg font-semibold">{tab === "overview" ? business : (TABS.find((t) => t.id === tab)?.label ?? "Overview")}</h1>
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

          {tab === "overview" && <Overview verified={verified} />}
          {tab === "deposit" && <MoveMoney kind="payin" country={country} verified={verified} />}
          {tab === "withdraw" && <MoveMoney kind="withdraw" country={country} verified={verified} />}
          {tab === "balance" && <Balance action={action} verified={verified} country={country} />}
          {tab === "transactions" && <Transactions />}
          {tab === "methods" && <Methods country={country} />}
          {tab === "utilities" && <Utilities verified={verified} country={country} />}
          {tab === "cards" && <Cards />}
          {tab === "content" && <ContentLibrary folder={search.folder} />}
          {tab === "links" && <PaymentLinks />}
          {tab === "developer" && <Developer view={view} />}
          {tab === "settings" && <SettingsView profile={p} view={view} />}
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
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {COUNTRIES.map((c) => (
        <div key={c.code} className={`${card} ${c.code === country ? "ring-2 ring-primary" : ""}`}>
          <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">{c.name}</h2><span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">{c.currency}</span></div>
          <div className="mt-3 flex flex-wrap gap-1.5">{c.methods.map((m) => <span key={m} className="rounded-full border border-border px-2.5 py-1 text-xs">{m}</span>)}</div>
        </div>
      ))}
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
        {q.isLoading ? <p className="py-6 text-center text-sm text-muted-foreground">Loading prices…</p> : q.isError ? <p className="py-6 text-center text-sm text-destructive">Unable to load prices. Please reload.</p> : rows.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No prices yet{selectedProvider ? ` for ${selectedProvider}` : type !== "all" ? ` for ${type}` : ""}.</p> : (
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
  const cur = search.cur && CURRENCIES.includes(search.cur) ? search.cur : "USD";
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
              <p className="break-words text-3xl font-bold">{fmt(totalIn(balances, cur), cur)}</p>
            </div>
            <Pick dark label="Display currency" value={cur} onChange={(v) => navigate({ to: ".", replace: true, search: (prev) => ({ ...prev, cur: v }) })} options={CURRENCY_OPTIONS} className="w-24" />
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

function TxTable({ rows, empty }: { rows: Tx[]; empty?: string | undefined }) {
  const [selected, setSelected] = useState<Tx | null>(null);
  if (rows.length === 0) return <p className="py-8 text-center text-sm text-muted-foreground">{empty ?? "No transactions yet."}</p>;
  return (
    <>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground"><tr><th className="px-2 py-3">Price</th><th className="px-2">ID</th><th className="px-2">Customer</th><th className="px-2">Date</th><th className="px-2">Status</th><th className="relative w-10"><span className="sr-only">Details</span></th></tr></thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} onClick={() => setSelected(t)} className="cursor-pointer border-t border-border transition-colors hover:bg-muted/70">
                <td className={`whitespace-nowrap px-2 py-3 font-medium ${t.kind === "payin" ? "text-success" : ""}`}>{t.kind === "payin" ? "+" : "−"}{fmt(Number(t.amount), t.currency)}</td>
                <td className="px-2 font-mono text-xs"><Button variant="link" size="sm" className="h-auto max-w-40 justify-start truncate p-0 font-mono text-xs" onClick={(e) => { e.stopPropagation(); setSelected(t); }} aria-label={`View transaction ${t.id}`}>{t.id}</Button></td>
                <td className="max-w-48 truncate px-2">{t.counterparty ?? "—"}</td>
                <td className="whitespace-nowrap px-2 text-xs text-muted-foreground">{new Date(t.created_at).toLocaleDateString()}</td>
                <td className="px-2"><TransactionStatus status={t.status} /></td>
                <td><ArrowRight className="h-4 w-4 text-muted-foreground" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Dialog open={selected !== null} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent className="max-h-[85dvh] w-[calc(100%_-_2rem)] overflow-y-auto rounded-[8px] sm:rounded-[8px]">
          <DialogHeader><DialogTitle>Transaction details</DialogTitle><DialogDescription>Payment record</DialogDescription></DialogHeader>
          {selected && <>
            <div className="flex items-center justify-between gap-3 border-b border-border pb-4"><p className="text-2xl font-semibold">{fmt(Number(selected.amount), selected.currency)}</p><TransactionStatus status={selected.status} /></div>
            <dl className="space-y-4 text-sm">
              {[['ID', selected.id], ['Reference', selected.reference], ['Customer', selected.counterparty ?? '—'], ['Date', new Date(selected.created_at).toLocaleString()], ['Type', selected.kind], ['Payment method', selected.method], ['Currency', selected.currency]].map(([label, value]) => <div key={label} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></div>)}
            </dl>
          </>}
        </DialogContent>
      </Dialog>
    </>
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
const METHOD_FIELDS: Record<MethodType, { name: string; label: string; placeholder: string; inputMode?: "tel" | "numeric"; pattern?: string; maxLength?: number }[]> = {
  mobile: [{ name: "phone", label: "Mobile number", placeholder: "+254 712 345 678", inputMode: "tel" }, { name: "holder", label: "Account name", placeholder: "Name on the mobile wallet" }],
  bank: [{ name: "bank", label: "Bank name", placeholder: "e.g. Equity Bank" }, { name: "account", label: "Account number", placeholder: "Account number", inputMode: "numeric" }, { name: "holder", label: "Account holder name", placeholder: "Name on the account" }],
  card: [{ name: "holder", label: "Cardholder name", placeholder: "Name on the card" }, { name: "last4", label: "Last 4 digits of the card", placeholder: "1234", inputMode: "numeric", pattern: "[0-9]{4}", maxLength: 4 }],
  other: [{ name: "account", label: "Account or reference", placeholder: "Account, phone or reference" }],
};

function MoveMoney({ kind, country, verified }: { kind: "payin" | "payout" | "withdraw"; country: string; verified: boolean }) {
  const qc = useQueryClient();
  const [needVerify, setNeedVerify] = useState(false);
  const [cc, setCc] = useState(country);
  const c = COUNTRIES.find((x) => x.code === cc) ?? COUNTRIES[0] ?? { code: "KE", name: "Kenya", currency: "KES", methods: ["M-Pesa", "Card"] };
  const [picked, setPicked] = useState("");
  const method = c.methods.includes(picked) ? picked : (c.methods[0] ?? "Card");
  const type = methodType(method);
  const fields = METHOD_FIELDS[type];
  const eta = settlement(kind, method).eta;
  const tx = useTx();
  const m = useMutation({
    mutationFn: async (v: z.infer<typeof txSchema>) => {
      const { data, error } = await supabase.from("transactions").insert({ kind, ...v }).select("status").single();
      if (error) throw error;
      return data.status;
    },
    onSuccess: (status) => { toast.success(`${kind === "payin" ? "Deposit" : kind === "payout" ? "Payout" : "Withdrawal"} submitted — status: ${status}`); qc.invalidateQueries({ queryKey: ["transactions"] }); },
    onError: (e: Error) => toast.error(e.message.includes("row-level") ? "Your account must be verified first." : e.message),
  });
  const title = kind === "payin" ? "Deposit money" : kind === "payout" ? "Send a payout" : "Withdraw money";
  const step = "mb-2 flex items-center gap-2 text-sm font-semibold";
  const num = "grid h-5 w-5 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-semibold text-primary";
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <form className={card + " min-w-0 space-y-5"} onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const info = fields.map((f) => String(fd.get(f.name) ?? "").trim());
        if (info.some((v) => v === "")) { toast.error("Fill in the payment information"); return; }
        const p = txSchema.safeParse({ method, currency: c.currency, amount: fd.get("amount"), counterparty: info.join(" · ") });
        if (!p.success) { toast.error(p.error.issues[0]?.message ?? "Check the form"); return; }
        // Money out needs a verified account; the database enforces the same rule.
        if (kind !== "payin" && !verified) { setNeedVerify(true); return; }
        m.mutate(p.data);
      }}>
        <h2 className="font-semibold">{title}</h2>
        <div>
          <p className={step}><span className={num}>1</span>Country</p>
          <Pick label="Country" value={c.code} onChange={setCc} className="w-full" options={COUNTRIES.map((x) => ({ value: x.code, label: x.name, hint: x.currency }))} />
        </div>
        <div>
          <p className={step}><span className={num}>2</span>Method</p>
          <div role="radiogroup" aria-label="Method" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {c.methods.map((mm) => {
              const Icon = METHOD_ICON[methodType(mm)];
              const on = mm === method;
              return (
                <button key={mm} type="button" role="radio" aria-checked={on} onClick={() => setPicked(mm)}
                  className={`flex min-w-0 flex-col items-start gap-1.5 rounded-[6px] border p-2.5 text-left transition-colors ${on ? "border-primary bg-secondary" : "border-border hover:bg-muted"}`}>
                  <Icon className={`h-4 w-4 ${on ? "text-primary" : "text-muted-foreground"}`} />
                  <span className="w-full truncate text-xs font-semibold">{mm}</span>
                  <span className="w-full truncate text-[11px] text-muted-foreground">{settlement(kind, mm).eta}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <p className={step}><span className={num}>3</span>Amount</p>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <input name="amount" type="number" step="0.01" min="1" placeholder="0.00" className={input} required aria-label="Amount" />
            <span className="grid place-items-center rounded-[6px] bg-secondary px-3 text-sm font-medium">{c.currency}</span>
          </div>
        </div>
        <div>
          <p className={step}><span className={num}>4</span>{method} information</p>
          <div key={type} className="grid gap-2 sm:grid-cols-2">
            {fields.map((f, i) => (
              <input key={f.name} name={f.name} placeholder={f.placeholder} aria-label={f.label} required maxLength={f.maxLength ?? 40}
                {...(f.inputMode ? { inputMode: f.inputMode } : {})} {...(f.pattern ? { pattern: f.pattern, title: f.label } : {})}
                className={`${input} ${fields.length % 2 === 1 && i === fields.length - 1 ? "sm:col-span-2" : ""}`} />
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-[6px] bg-muted px-3 py-2.5 text-sm">
          <span className="text-muted-foreground">{kind === "payin" ? "Arrives in your wallet" : "Arrives"}</span>
          <span className="font-semibold">{eta}</span>
        </div>
        <button disabled={m.isPending} className="w-full rounded-full bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60">
          {m.isPending ? "Processing…" : kind === "payin" ? "Submit deposit" : kind === "payout" ? "Send payout" : "Submit withdrawal"}
        </button>
      </form>
      <div className={card + " min-w-0"}><h2 className="font-semibold">{kind === "payin" ? "Deposit" : kind === "payout" ? "Payout" : "Withdrawal"} history</h2><TxTable rows={(tx.data ?? []).filter((t) => t.kind === kind)} /></div>
      <Dialog open={needVerify} onOpenChange={setNeedVerify}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Verify your account to {kind === "payout" ? "send payouts" : "withdraw"}</DialogTitle>
            <DialogDescription>{kind === "payout" ? "Payouts" : "Withdrawals"} are available once your business is verified. Your request was not submitted.</DialogDescription>
          </DialogHeader>
          <Button asChild className="rounded-[6px]"><Link to="/dashboard" search={{ tab: "settings", view: "verification" }}>Verify account</Link></Button>
        </DialogContent>
      </Dialog>
    </div>
  );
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
type VCard = { id: string; label: string; holder_name: string | null; phone: string | null; email: string | null; billing_country: string | null; billing_city: string | null; billing_address: string | null; postal_code: string | null; last4: string; spend_limit: number; currency: string; frozen: boolean; template: string; color: string | null; bg_image: string | null; logo_url: string | null; created_at: string };

function useCards() {
  return useQuery({ queryKey: ["cards"], queryFn: async () => { const { data, error } = await supabase.from("virtual_cards").select("*").order("created_at"); if (error) throw error; return (data ?? []) as VCard[]; } });
}

function useCardTransfers() {
  return useQuery({ queryKey: ["card-transfers"], queryFn: async () => {
    const { data, error } = await supabase.from("card_transfers").select("id,card_id,direction,amount,currency,reference,created_at").order("created_at", { ascending: false });
    if (error) throw error;
    return data ?? [];
  } });
}

function CardFunding({ c, balance }: { c: VCard; balance: number }) {
  const qc = useQueryClient();
  const profile = useProfile();
  const wallets = useBalances();
  const [direction, setDirection] = useState<"topup" | "pullout" | null>(null);
  const [amount, setAmount] = useState("");
  const verified = canMoveMoneyOut(profile.data?.verification_status);
  const available = direction === "topup" ? wallets.find(([currency]) => currency === c.currency)?.[1] ?? 0 : balance;
  const transfer = useMutation({
    mutationFn: async () => {
      if (!direction) throw new Error("Choose a transfer action");
      const value = Number(amount);
      if (!Number.isFinite(value) || value <= 0 || Math.abs(value * 100 - Math.round(value * 100)) > 0.000001) throw new Error("Enter a positive amount with at most two decimal places");
      const { error } = await supabase.rpc("transfer_card_funds", { p_card_id: c.id, p_direction: direction, p_amount: value });
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success(direction === "topup" ? "Card topped up" : "Funds returned to your balance");
      setDirection(null); setAmount("");
      await Promise.all([qc.invalidateQueries({ queryKey: ["card-transfers"] }), qc.invalidateQueries({ queryKey: ["transactions"] }), qc.invalidateQueries({ queryKey: ["card-tx"] })]);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return <>
    <div className="border-b border-border py-4">
      <p className="text-xs text-muted-foreground">Card balance</p>
      <p className="mt-1 text-2xl font-semibold">{fmt(balance, c.currency)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button className="rounded-[6px]" onClick={() => { setAmount(""); setDirection("topup"); }}><Plus className="h-4 w-4" />Top up</Button>
        <Button variant="outline" className="rounded-[6px]" onClick={() => { setAmount(""); setDirection("pullout"); }}><ArrowUpRight className="h-4 w-4" />Pull out to balance</Button>
      </div>
    </div>
    <Dialog open={direction !== null} onOpenChange={(open) => { if (!open && !transfer.isPending) setDirection(null); }}>
      <DialogContent className="w-[calc(100%_-_2rem)] rounded-[8px] sm:max-w-sm">
        <DialogHeader><DialogTitle>{direction === "topup" ? "Top up card" : "Pull out to balance"}</DialogTitle><DialogDescription>{direction === "topup" ? `From your ${c.currency} wallet to ${c.label}.` : `From ${c.label} to your ${c.currency} wallet.`}</DialogDescription></DialogHeader>
        {!verified ? <div className="space-y-3"><p className="text-sm text-muted-foreground">Verify your account before transferring card funds.</p><Button asChild><Link to="/dashboard" search={{ tab: "settings" }}><ShieldCheck />Verify account</Link></Button></div> : c.frozen ? <p className="text-sm text-muted-foreground">Unfreeze this card before transferring funds.</p> : <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); transfer.mutate(); }}>
          <p className="text-sm text-muted-foreground">Available {direction === "topup" ? "wallet" : "card"} balance <span className="font-semibold text-foreground">{fmt(available, c.currency)}</span></p>
          <div><label htmlFor="card-transfer-amount" className="text-xs text-muted-foreground">Amount ({c.currency})</label><input id="card-transfer-amount" className={input} type="number" min="0.01" max={Math.max(0, available)} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <p className="text-xs text-muted-foreground">Transfers complete immediately.</p>
          <Button type="submit" disabled={transfer.isPending || available <= 0} className="w-full rounded-[6px]">{transfer.isPending ? "Transferring…" : direction === "topup" ? "Confirm top up" : "Confirm pull out"}</Button>
        </form>}
      </DialogContent>
    </Dialog>
  </>;
}

function CardFace({ c, big = false }: { c: Pick<VCard, "label" | "holder_name" | "created_at" | "last4" | "spend_limit" | "currency" | "frozen" | "template" | "color" | "bg_image" | "logo_url">; big?: boolean }) {
  return (
    <div role="img" aria-label={`${c.label} card preview`} style={{ background: cardBackground(c) }} className={`card-preview relative aspect-[1.586] min-h-64 w-full overflow-hidden rounded-[8px] text-card-preview-foreground shadow-soft ${big ? "p-5" : "p-4"} ${c.frozen ? "grayscale" : ""}`}>
      <div className="absolute inset-0 bg-card-preview-overlay" />
      <div className="relative flex h-full min-h-54 flex-col justify-between gap-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">{c.logo_url ? <img src={c.logo_url} alt="Card logo" className={`${big ? "h-9" : "h-7"} max-w-36 object-contain`} /> : <span className="text-sm font-bold">LIVRA PAYMENT</span>}<p className="mt-1 break-words text-xs opacity-90">{c.label}</p></div>
          <span className="shrink-0 text-right text-xs font-semibold">VIRTUAL<span className="mt-1 block font-normal opacity-90">{c.frozen ? "Frozen" : "Active"}</span></span>
        </div>
        <div><p className="mb-1 text-[10px] opacity-80">CARD NUMBER</p><p className="whitespace-nowrap font-mono text-lg sm:text-xl">•••• •••• •••• {c.last4}</p></div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-xs"><div className="min-w-0"><p className="text-[10px] opacity-80">CARDHOLDER</p><p className="mt-1 break-words font-semibold uppercase">{c.holder_name || "Not provided"}</p></div><div className="text-right"><p className="text-[10px] opacity-80">CURRENCY</p><p className="mt-1 font-semibold">{c.currency}</p></div></div>
        <div className="flex flex-wrap items-end justify-between gap-2 border-t border-card-preview-foreground/25 pt-2 text-xs"><div><p className="text-[10px] opacity-80">ISSUED</p><p className="mt-1">{new Date(c.created_at).toLocaleDateString(undefined, { month: "2-digit", year: "numeric" })}</p></div><div className="text-right"><p className="text-[10px] opacity-80">SPEND LIMIT</p><p className="mt-1 font-semibold">{fmt(Number(c.spend_limit), c.currency)}</p></div></div>
      </div>
    </div>
  );
}

function Cards() {
  const search = Route.useSearch();
  const view = search.view ?? "overview";
  return (
    <div className="space-y-4">
      <div className="flex gap-1.5 md:hidden">
        {CARD_VIEWS.map(([v, l]) => <Link key={v} to="/dashboard" search={{ tab: "cards", view: v }} className={`rounded-full px-3 py-1.5 text-xs ${view === v ? "bg-primary text-primary-foreground" : "bg-card"}`}>{l}</Link>)}
      </div>
      {view === "details" && search.card ? <CardDetails id={search.card} /> : view === "edit" && search.card ? <CardEdit id={search.card} /> : view === "list" ? <CardList /> : <CardsOverview />}
    </div>
  );
}

function IssueCard() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const create = useMutation({
    mutationFn: async (v: Record<string, string | number>) => { const { error } = await supabase.from("virtual_cards").insert(v as never); if (error) throw error; },
    onSuccess: () => { toast.success("Virtual card issued"); setOpen(false); qc.invalidateQueries({ queryKey: ["cards"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const fld = (name: string, label: string, props: Record<string, unknown> = {}) => (
    <div><label className="text-xs text-muted-foreground" htmlFor={`c-${name}`}>{label}</label><input id={`c-${name}`} name={name} required className={input} {...props} /></div>
  );
  return (
    <>
      <Button onClick={() => setOpen(true)} className="rounded-full"><Plus className="h-4 w-4" />Issue card</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-[8px] sm:max-w-lg">
          <DialogHeader><DialogTitle>Issue virtual card</DialogTitle><DialogDescription>All fields are required for the card to be issued.</DialogDescription></DialogHeader>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            const phone = toE164(f["phone_national"] ?? "", f["phone_country"] ?? "");
            if (!phone) { toast.error("Enter a valid phone number"); return; }
            const p = z.object({
              label: z.string().trim().min(2).max(40), holder_name: z.string().trim().min(2).max(26), email: z.string().trim().email().max(120),
              spend_limit: z.coerce.number().positive().max(100000), currency: z.string().length(3),
              billing_country: z.string().min(2), billing_city: z.string().trim().min(2).max(60), billing_address: z.string().trim().min(3).max(120), postal_code: z.string().trim().min(2).max(12),
            }).safeParse(f);
            if (!p.success) { toast.error("Please fill in every field correctly"); return; }
            create.mutate({ ...p.data, phone });
          }}>
            {fld("label", "Card name", { placeholder: "e.g. Online shopping" })}
            {fld("holder_name", "Name on card", { placeholder: "As it should appear" })}
            <div className="sm:col-span-2"><p className="text-xs text-muted-foreground">Linked phone number</p><div className="mt-1"><PhoneInput /></div></div>
            <div className="sm:col-span-2">{fld("email", "Email", { type: "email" })}</div>
            {fld("spend_limit", "Spend limit", { type: "number", defaultValue: 500, min: 1 })}
            <div><p className="text-xs text-muted-foreground">Currency</p><Pick name="currency" label="Currency" defaultValue="USD" options={CURRENCY_OPTIONS} className="mt-1 h-[42px] w-full" /></div>
            <div><p className="text-xs text-muted-foreground">Billing country</p><Pick name="billing_country" label="Billing country" defaultValue="KE" options={COUNTRY_OPTIONS} className="mt-1 h-[42px] w-full" /></div>
            {fld("billing_city", "City")}
            <div className="sm:col-span-2">{fld("billing_address", "Billing address", { placeholder: "Street and building" })}</div>
            {fld("postal_code", "Postal code")}
            <Button type="submit" disabled={create.isPending} className="self-end rounded-[6px]">{create.isPending ? "Issuing…" : "Issue card"}</Button>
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
            <span className="text-right text-xs"><span className="block font-semibold">{fmt(Number(c.spend_limit), c.currency)}</span><span className={c.frozen ? "text-destructive" : "text-muted-foreground"}>{c.frozen ? "Frozen" : "Active"}</span></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function CardsOverview() {
  const q = useCards();
  const list = q.data ?? [];
  const spent = useQuery({ queryKey: ["card-tx"], queryFn: async () => { const { data, error } = await supabase.from("transactions").select("amount,currency,card_id").not("card_id", "is", null); if (error) throw error; return data ?? []; } });
  const total = (spent.data ?? []).reduce((s, t) => s + convert(Number(t.amount), t.currency, "USD"), 0);
  const stats = [
    { label: "Cards", value: String(list.length) },
    { label: "Active", value: String(list.filter((c) => !c.frozen).length) },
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
        <CardRows list={list.slice(-5).reverse()} />
            </div>
    </div>
  );
}

function CardList() {
  const list = useCards().data ?? [];
  return <div className={card}><h2 className="font-semibold">All cards</h2><div className="mt-2"><CardRows list={list} /></div></div>;
}

function CardDetails({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useCards();
  const transfers = useCardTransfers();
  const c = (q.data ?? []).find((x) => x.id === id);
  const tx = useQuery({ queryKey: ["card-tx", id], queryFn: async () => { const { data, error } = await supabase.from("transactions").select("id,kind,method,amount,currency,counterparty,status,reference,created_at").eq("card_id", id).order("created_at", { ascending: false }); if (error) throw error; return data ?? []; } });
  const freeze = useMutation({
    mutationFn: async (v: { frozen: boolean }) => { const { error } = await supabase.from("virtual_cards").update({ frozen: v.frozen }).eq("id", id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cards"] }),
  });
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!c) return <p className={card + " text-sm"}>Card not found. <Link to="/dashboard" search={{ tab: "cards", view: "list" }} className="text-primary underline">Back to cards</Link></p>;
  const balance = cardFunds(id, transfers.data ?? [], tx.data ?? [], c.currency);
  const history: Tx[] = [...(tx.data ?? []), ...(transfers.data ?? []).filter((t) => t.card_id === id).map((t) => ({ id: t.id, kind: t.direction === "topup" ? "payin" : "payout", method: t.direction === "topup" ? "Card top up" : "Pull out to balance", amount: t.amount, currency: t.currency, counterparty: `${c.label} · ${c.currency} wallet`, status: "successful", reference: t.reference, created_at: t.created_at }))].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const rows: [string, string][] = [["Card name", c.label], ["Name on card", c.holder_name ?? "—"], ["Linked phone", c.phone ?? "—"], ["Email", c.email ?? "—"], ["Billing address", [c.billing_address, c.billing_city, c.postal_code, c.billing_country].filter(Boolean).join(", ") || "—"], ["Number", `•••• •••• •••• ${c.last4}`], ["Expiry date", "Not issued"], ["Security code", "Not issued"], ["Spend limit", fmt(Number(c.spend_limit), c.currency)], ["Currency", c.currency], ["Status", c.frozen ? "Frozen" : "Active"], ["Issued", new Date(c.created_at).toLocaleDateString()]];
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-3">
        <Link to="/dashboard" search={{ tab: "cards", view: "list" }} className="text-sm text-muted-foreground hover:text-foreground">← All cards</Link>
        <CardFace c={c} big />
        {transfers.isLoading || tx.isLoading ? <p className="py-4 text-sm text-muted-foreground">Loading card balance…</p> : transfers.isError || tx.isError ? <p className="py-4 text-sm text-destructive">Unable to load card balance. Please reload.</p> : <CardFunding c={c} balance={balance} />}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" className="rounded-[6px]" onClick={() => freeze.mutate({ frozen: !c.frozen })}><Snowflake className="h-4 w-4" />{c.frozen ? "Unfreeze" : "Freeze"}</Button>
          <Button asChild className="rounded-[6px]"><Link to="/dashboard" search={{ tab: "cards", view: "edit", card: c.id }}><Palette className="h-4 w-4" />Edit design</Link></Button>
        </div>
        <dl className={card + " space-y-2 text-sm"}>{rows.map(([k, v]) => <div key={k} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3"><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 break-words text-right font-medium">{v}</dd></div>)}</dl>
      </div>
      <div className={card + " min-w-0"}><h2 className="font-semibold">Card transactions</h2><div className="mt-3"><TxTable rows={history} empty="No transactions on this card yet." /></div></div>
    </div>
  );
}

function CardEdit({ id }: { id: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const c = (useCards().data ?? []).find((x) => x.id === id);
  const [d, setD] = useState<{ template: string; color: string | null; bg_image: string | null; logo_url: string | null } | null>(null);
  const [busy, setBusy] = useState("");
  const design = d ?? (c ? { template: c.template, color: c.color, bg_image: c.bg_image, logo_url: c.logo_url } : null);
  const save = useMutation({
    mutationFn: async () => { if (!design) return; const { error } = await supabase.from("virtual_cards").update(design).eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Card design saved"); qc.invalidateQueries({ queryKey: ["cards"] }); navigate({ to: "/dashboard", search: { tab: "cards", view: "details", card: id } }); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!c || !design) return <p className="text-sm text-muted-foreground">Loading…</p>;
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

