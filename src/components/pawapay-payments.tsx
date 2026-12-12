import { useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Landmark, RefreshCw, Smartphone, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePawaPay } from "@/lib/use-pawapay";
import { paymentRequestHistory } from "@/lib/db";
import {
  bankInput,
  settlementWallets,
  validateBank,
  validateBankWithdrawal,
  validatePayment,
  type PaymentRequest,
} from "@/lib/pawapay";
import {
  checkPawaPayDeposit,
  createBankWithdrawalRequest,
  createPawaPayDeposit,
  createSettlementRequest,
  createWithdrawalRequest,
} from "@/lib/pawapay.functions";

const card = "rounded-[8px] bg-card p-5";
const field =
  "w-full min-w-0 rounded-[6px] border border-input bg-card px-3 py-2.5 text-sm outline-hidden focus:ring-2 focus:ring-ring";
const step = "mb-2 flex items-center gap-2 text-sm font-semibold";
const num =
  "grid h-5 w-5 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-semibold text-primary";
const submit =
  "w-full rounded-full bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60";
const note = "flex items-center justify-between gap-3 rounded-[6px] bg-muted px-3 py-2.5 text-sm";

function Choice({
  label,
  value,
  options,
  onChange,
  className = "w-full",
}: {
  label: string;
  value: string;
  options: { value: string; label: string; hint?: string }[];
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        aria-label={label}
        className={`h-10 min-w-0 gap-2 rounded-[6px] border-input bg-card px-3 text-sm font-medium text-foreground shadow-none transition-colors hover:bg-muted focus:ring-2 focus:ring-ring [&_[data-hint]]:hidden ${className}`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-72 rounded-[8px] border-border p-1 shadow-soft">
        {options.map((o) => (
          <SelectItem
            key={o.value}
            value={o.value}
            textValue={o.label}
            className="cursor-pointer rounded-[6px] py-2 pl-2.5 pr-8 text-sm focus:bg-secondary focus:text-foreground"
          >
            <span className="font-medium">{o.label}</span>
            {o.hint && (
              <span data-hint className="ml-2 text-xs text-muted-foreground">
                {o.hint}
              </span>
            )}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
function InputField({
  label,
  name,
  optional = false,
  className = "",
  ...props
}: {
  label: string;
  name: string;
  optional?: boolean;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const text = optional ? `${label} (optional)` : label;
  return (
    <input
      placeholder={text}
      {...props}
      id={name}
      name={name}
      aria-label={text}
      required={!optional}
      className={`${field} ${className}`}
    />
  );
}
function Status({ status }: { status: string }) {
  const s = status.toLowerCase();
  const tone = ["completed", "approved"].includes(s)
    ? "bg-success/10 text-success"
    : ["failed", "rejected"].includes(s)
      ? "bg-destructive/10 text-destructive"
      : "bg-secondary text-primary";
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-[6px] px-2 py-1 text-xs font-medium capitalize ${tone}`}
    >
      {s}
    </span>
  );
}
function RequestHistory({
  table,
  title,
  onCheck,
}: {
  table: "deposit_requests" | "withdrawal_requests" | "settlement_requests";
  title: string;
  onCheck?: (id: string) => void;
}) {
  const q = useQuery({
    queryKey: [table],
    queryFn: () => paymentRequestHistory(table),
    retry: false,
  });
  const [selected, setSelected] = useState<PaymentRequest | null>(null);
  const bank = table === "settlement_requests";
  return (
    <div className={card + " min-w-0"}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{title}</h2>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          aria-label="Refresh history"
          title="Refresh history"
          onClick={() => void q.refetch()}
        >
          <RefreshCw className={`size-4 ${q.isFetching ? "animate-spin" : ""}`} />
        </Button>
      </div>
      {q.isPending ? (
        <p role="status" className="py-8 text-center text-sm text-muted-foreground">
          Loading…
        </p>
      ) : q.isError ? (
        <p role="alert" className="py-8 text-center text-sm text-destructive">
          Could not load the history. Try Refresh history.
        </p>
      ) : !q.data.length ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {bank ? "No bank accounts added yet." : "No transactions yet."}
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-2 py-3">{bank ? "Bank" : "Price"}</th>
                <th className="px-2">ID</th>
                <th className="px-2">{bank ? "Account" : "Customer"}</th>
                <th className="px-2">Date</th>
                <th className="px-2">Status</th>
                <th className="relative w-10">
                  <span className="sr-only">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => setSelected(r)}
                  className="cursor-pointer border-t border-border transition-colors hover:bg-muted/70"
                >
                  <td
                    className={`whitespace-nowrap px-2 py-3 font-medium ${table === "deposit_requests" ? "text-success" : ""}`}
                  >
                    {bank
                      ? (r.bank ?? "—")
                      : `${table === "deposit_requests" ? "+" : "−"}${r.amount ?? ""} ${r.currency}`}
                  </td>
                  <td className="px-2 font-mono text-xs">
                    <Button
                      variant="link"
                      size="sm"
                      className="h-auto max-w-40 justify-start truncate p-0 font-mono text-xs"
                      aria-label={`View request ${r.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected(r);
                      }}
                    >
                      {r.id}
                    </Button>
                  </td>
                  <td className="max-w-48 truncate px-2">
                    {bank
                      ? `${r.account ?? "—"} · ${r.currency}`
                      : (r.phone ?? (r.bank ? `${r.bank} · ${r.account ?? ""}` : "—"))}
                  </td>
                  <td className="whitespace-nowrap px-2 text-xs text-muted-foreground">
                    {new Date(r.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-2">
                    <Status status={r.status} />
                  </td>
                  <td>
                    <ArrowRight className="h-4 w-4 text-muted-foreground" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog
        open={!!selected}
        onOpenChange={(o) => {
          if (!o) setSelected(null);
        }}
      >
        <DialogContent className="max-h-[85dvh] w-[calc(100%_-_2rem)] overflow-y-auto rounded-[8px] sm:rounded-[8px]">
          <DialogHeader>
            <DialogTitle>{bank ? "Bank account" : "Transaction details"}</DialogTitle>
            <DialogDescription>
              {bank ? "Submitted for admin review" : "Payment record"}
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
                <p className="text-2xl font-semibold">
                  {selected.amount ? `${selected.amount} ${selected.currency}` : selected.currency}
                </p>
                <Status status={selected.status} />
              </div>
              <dl className="space-y-4 text-sm">
                {Object.entries(selected)
                  .filter(([k]) => !["user_id", "amount", "status"].includes(k))
                  .map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3">
                      <dt className="capitalize text-muted-foreground">
                        {k === "id" ? "ID" : k.replaceAll("_", " ")}
                      </dt>
                      <dd className="break-words">
                        {k === "created_at" ? new Date(String(v)).toLocaleString() : String(v)}
                      </dd>
                    </div>
                  ))}
              </dl>
              {onCheck && (
                <Button
                  variant="outline"
                  className="rounded-[6px]"
                  onClick={() => {
                    onCheck(selected.id);
                    setSelected(null);
                  }}
                >
                  <RefreshCw className="size-3.5" />
                  Check status
                </Button>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
export function PawaPayMoney({
  kind,
  country,
  verified,
  top,
  offset = 0,
}: {
  kind: "payin" | "payout" | "withdraw";
  country: string;
  verified: boolean;
  top?: ReactNode;
  offset?: number;
}) {
  const deposit = kind === "payin";
  const config = usePawaPay();
  const all = deposit ? (config.data?.deposits ?? []) : (config.data?.payouts ?? []);
  const [cc, setCc] = useState("");
  const iso = (() => {
    const code = country.toUpperCase();
    return (
      (
        { KE: "KEN", RW: "RWA", UG: "UGA", ZM: "ZMB", TZ: "TZA", GH: "GHA", NG: "NGA" } as Record<
          string,
          string
        >
      )[code] ?? code
    );
  })();
  const countries = [
    ...new Map(all.map((o) => [o.country, { value: o.country, label: o.countryName }])).values(),
  ];
  const selectedCountry = countries.some((c) => c.value === cc)
    ? cc
    : countries.some((c) => c.value === iso)
      ? iso
      : (countries[0]?.value ?? "");
  const local = all.filter((o) => o.country === selectedCountry);
  const [picked, setPicked] = useState("");
  const provider = local.some((o) => o.provider === picked) ? picked : (local[0]?.provider ?? "");
  const currencies = local
    .filter((o) => o.provider === provider)
    .map((o) => ({ value: o.currency, label: o.currency }));
  const [cur, setCur] = useState("");
  const currency = currencies.some((c) => c.value === cur) ? cur : (currencies[0]?.value ?? "");
  const option = local.find((o) => o.provider === provider && o.currency === currency);
  const [draft, setDraft] = useState<{
    id: string;
    country: string;
    provider: string;
    currency: string;
    amount: string;
    phone: string;
    preAuthorisationCode?: string;
  } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [needVerify, setNeedVerify] = useState(false);
  const [activeId, setActiveId] = useState("");
  const [result, setResult] = useState("");
  const qc = useQueryClient();
  const initiate = useServerFn(createPawaPayDeposit),
    withdraw = useServerFn(createWithdrawalRequest),
    check = useServerFn(checkPawaPayDeposit);
  const status = useQuery({
    queryKey: ["pawapay-status", activeId],
    queryFn: () => check({ data: { id: activeId } }),
    enabled: !!activeId && deposit,
    retry: false,
    refetchInterval: (q) =>
      q.state.data && ["COMPLETED", "FAILED", "NOT_FOUND"].includes(q.state.data.status)
        ? false
        : 10000,
  });
  const mutation = useMutation({
    mutationFn: async () => {
      if (!draft) throw new Error("Complete the form first.");
      return deposit ? initiate({ data: draft }) : withdraw({ data: draft });
    },
    onSuccess: (r) => {
      setConfirmed(false);
      setResult(r.status);
      setActiveId(deposit ? r.id : "");
      void qc.invalidateQueries({
        queryKey: [deposit ? "deposit_requests" : "withdrawal_requests"],
      });
      if (!deposit) {
        toast.success("Withdrawal submitted for admin review. No money was sent.");
        setDraft(null);
      }
    },
    onError: (e: Error) => {
      setConfirmed(false);
      if (draft && deposit) setActiveId(draft.id);
      toast.error(e.message);
    },
  });
  const ended =
    ["COMPLETED", "FAILED"].includes(status.data?.status ?? "") || result === "REJECTED";
  const busyRequest = !!draft && (mutation.isPending || !!activeId || !!result);
  const title = deposit ? "Deposit money" : "Withdraw money";
  const label = deposit ? "Deposit" : "Withdrawal";
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className={card + " min-w-0"}>
        <h2 className="font-semibold">{title}</h2>
        {top}
        {config.isPending ? (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            Loading payment methods…
          </p>
        ) : config.isError ? (
          <div role="alert" className="py-6">
            <p className="text-sm text-destructive">Payment methods could not be loaded.</p>
            <Button
              variant="outline"
              className="mt-3 rounded-[6px]"
              onClick={() => void config.refetch()}
            >
              <RefreshCw />
              Try again
            </Button>
          </div>
        ) : !all.length ? (
          <div className="mt-5 space-y-4">
            <div className={note}>
              <span className="text-muted-foreground">
                {deposit
                  ? "No deposit networks are available right now."
                  : "Mobile money withdrawals are not available yet."}
              </span>
            </div>
            {!deposit && !top && (
              <Link
                to="/dashboard"
                search={{ tab: "settlement" }}
                className={submit + " flex items-center justify-center gap-2"}
              >
                <Landmark className="h-4 w-4" />
                Add settlement bank details
              </Link>
            )}
          </div>
        ) : (
          <form
            className="mt-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!deposit && !verified) {
                setNeedVerify(true);
                return;
              }
              const fd = new FormData(e.currentTarget);
              try {
                const amount = String(fd.get("amount") ?? "").trim();
                const phone = validatePayment(option, amount, String(fd.get("phone") ?? ""));
                const otp = String(fd.get("otp") ?? "").trim();
                setDraft({
                  id: crypto.randomUUID(),
                  country: selectedCountry,
                  provider,
                  currency,
                  amount,
                  phone,
                  ...(otp ? { preAuthorisationCode: otp } : {}),
                });
                setConfirmed(true);
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Check your payment details.");
              }
            }}
          >
            <fieldset disabled={busyRequest} className="min-w-0 space-y-5 disabled:opacity-70">
              <div>
                <p className={step}>
                  <span className={num}>{offset + 1}</span>Country
                </p>
                <Choice
                  label="Country"
                  value={selectedCountry}
                  options={countries}
                  onChange={setCc}
                />
              </div>
              <div>
                <p className={step}>
                  <span className={num}>{offset + 2}</span>Method
                </p>
                <div
                  role="radiogroup"
                  aria-label="Method"
                  className="grid grid-cols-2 gap-2 sm:grid-cols-3"
                >
                  {[...new Map(local.map((o) => [o.provider, o])).values()].map((o) => {
                    const on = provider === o.provider;
                    return (
                      <button
                        key={o.provider}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        disabled={o.status === "CLOSED"}
                        onClick={() => setPicked(o.provider)}
                        className={`flex min-w-0 flex-col items-start gap-1.5 rounded-[6px] border p-2.5 text-left transition-colors disabled:opacity-50 ${on ? "border-primary bg-secondary" : "border-border hover:bg-muted"}`}
                      >
                        {o.logo ? (
                          <img
                            src={o.logo}
                            alt=""
                            width={56}
                            height={24}
                            className="h-9 w-20 object-contain object-left"
                          />
                        ) : (
                          <Smartphone
                            className={`h-4 w-4 ${on ? "text-primary" : "text-muted-foreground"}`}
                          />
                        )}
                        <span className="w-full truncate text-xs font-semibold">{o.name}</span>
                        <span className="w-full truncate text-[11px] text-muted-foreground">
                          {o.status === "CLOSED" ? "Unavailable" : "Mobile money"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <p className={step}>
                  <span className={num}>{offset + 3}</span>Amount
                </p>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <InputField
                    name="amount"
                    label="Amount"
                    inputMode="decimal"
                    placeholder="0.00"
                    maxLength={23}
                  />
                  {currencies.length > 1 ? (
                    <Choice
                      label="Currency"
                      value={currency}
                      options={currencies}
                      onChange={setCur}
                      className="h-full w-24"
                    />
                  ) : (
                    <span className="grid place-items-center rounded-[6px] bg-secondary px-3 text-sm font-medium">
                      {currency}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  {option?.min}–{option?.max} {currency} ·{" "}
                  {option?.decimals
                    ? `up to ${option.decimals} decimal places`
                    : "whole amounts only"}
                </p>
              </div>
              <div>
                <p className={step}>
                  <span className={num}>{offset + 4}</span>
                  {option?.name ?? "Mobile money"} information
                </p>
                <div className="grid gap-2">
                  <InputField
                    name="phone"
                    label="Mobile number"
                    type="tel"
                    inputMode="tel"
                    placeholder={`+${option?.prefix ?? ""} mobile number`}
                    maxLength={30}
                  />
                  {deposit && option?.authType === "PREAUTH" && (
                    <InputField
                      name="otp"
                      label="Pre-authorisation code"
                      autoComplete="one-time-code"
                      maxLength={36}
                    />
                  )}
                </div>
              </div>
              <div className={note}>
                <span className="text-muted-foreground">
                  {deposit ? "Arrives in your wallet" : "Arrives"}
                </span>
                <span className="text-right font-semibold">After admin review</span>
              </div>
              <button
                type="submit"
                className={submit}
                disabled={
                  mutation.isPending ||
                  config.data?.signedRequestsOnly ||
                  option?.status === "CLOSED"
                }
              >
                {deposit ? "Submit deposit" : "Submit withdrawal"}
              </button>
            </fieldset>
          </form>
        )}
        {activeId && deposit && (
          <div aria-live="polite" className="mt-5 space-y-3 rounded-[6px] bg-muted p-3">
            <p className="font-semibold">
              Payment status: {status.data?.status ?? (result || "Checking…")}
            </p>
            <p className="break-all font-mono text-xs text-muted-foreground">{activeId}</p>
            {status.isError && (
              <p role="alert" className="text-sm text-destructive">
                {status.error.message}
              </p>
            )}
            {status.data?.failureCode && (
              <p className="text-sm text-destructive">{status.data.failureCode}</p>
            )}
            {status.data?.status === "COMPLETED" ? (
              <p className="text-sm text-muted-foreground">
                Payment collected. Awaiting admin verification and wallet credit.
              </p>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Approve the payment on your phone. Do not start another deposit until this payment
                  is resolved.
                </p>
                {option?.instructions.map((s, i) => (
                  <p key={i} className="text-sm text-muted-foreground">
                    {s}
                  </p>
                ))}
              </>
            )}
            <Button
              variant="outline"
              onClick={() => void status.refetch()}
              disabled={status.isFetching}
            >
              <RefreshCw />
              Check status
            </Button>
            {status.data && "authorizationUrl" in status.data && status.data.authorizationUrl && (
              <Button asChild>
                <a href={status.data.authorizationUrl} rel="noreferrer">
                  Authorise payment
                </a>
              </Button>
            )}
            {status.data?.status === "NOT_FOUND" && draft && (
              <Button variant="outline" onClick={() => setConfirmed(true)}>
                Retry same deposit
              </Button>
            )}
            {ended && (
              <Button
                variant="ghost"
                onClick={() => {
                  setDraft(null);
                  setActiveId("");
                  setResult("");
                  mutation.reset();
                }}
              >
                New deposit
              </Button>
            )}
          </div>
        )}
        <Dialog
          open={confirmed}
          onOpenChange={(o) => {
            if (!mutation.isPending) setConfirmed(o);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {deposit ? "Confirm mobile-money deposit" : "Confirm withdrawal request"}
              </DialogTitle>
              <DialogDescription>
                {deposit
                  ? "This is a real charge to the mobile wallet below."
                  : "This saves a request for admin review; no money is sent."}
              </DialogDescription>
            </DialogHeader>
            {draft && (
              <div className="space-y-2 text-sm">
                <p className="text-xl font-semibold">
                  {draft.amount} {draft.currency}
                </p>
                <p>{draft.phone}</p>
                <p>
                  {option?.name} · {option?.countryName}
                </p>
              </div>
            )}
            <Button
              className="rounded-[6px]"
              onClick={() => mutation.mutate()}
              disabled={mutation.isPending}
            >
              {mutation.isPending
                ? "Submitting…"
                : deposit
                  ? "Confirm and charge wallet"
                  : "Confirm request"}
            </Button>
          </DialogContent>
        </Dialog>
        <Dialog open={needVerify} onOpenChange={setNeedVerify}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Verify your account to withdraw</DialogTitle>
              <DialogDescription>
                Withdrawals are available once your business is verified. Your request was not
                submitted.
              </DialogDescription>
            </DialogHeader>
            <Button asChild className="rounded-[6px]">
              <Link to="/dashboard" search={{ tab: "settings", view: "verification" }}>
                Verify account
              </Link>
            </Button>
          </DialogContent>
        </Dialog>
      </div>
      <RequestHistory
        title={`${label} history`}
        table={deposit ? "deposit_requests" : "withdrawal_requests"}
        {...(deposit
          ? {
              onCheck: (id: string) => {
                setActiveId(id);
                setResult("");
              },
            }
          : {})}
      />
    </div>
  );
}
export function Settlement() {
  const accounts = useQuery({
    queryKey: ["settlement_requests"],
    queryFn: () => paymentRequestHistory("settlement_requests"),
    retry: false,
  });
  const hasCross = (accounts.data ?? []).some((r) => r.account_type === "cross-border");
  const config = usePawaPay();
  const all = config.data?.deposits ?? [];
  const [chosen, setType] = useState("cross-border"),
    [country, setCountry] = useState(""),
    [cur, setCur] = useState("USD");
  const type = hasCross ? "local" : chosen;
  const countries = [
    ...new Map(all.map((o) => [o.country, { value: o.country, label: o.countryName }])).values(),
  ];
  const localCountry = countries.some((c) => c.value === country)
    ? country
    : (countries[0]?.value ?? "");
  const currencies =
    type === "cross-border"
      ? ["USD", "EUR", "GBP"]
      : [...new Set(all.filter((o) => o.country === localCountry).map((o) => o.currency))];
  const currency = currencies.includes(cur) ? cur : (currencies[0] ?? "");
  const form = useRef<HTMLFormElement>(null);
  const save = useServerFn(createSettlementRequest);
  const qc = useQueryClient();
  const [id, setId] = useState("");
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const m = useMutation({
    mutationFn: (v: typeof bankInput._output) => save({ data: v }),
    onSuccess: () => {
      setNotice("Bank account added. You can add another account.");
      form.current?.reset();
      setFailure("");
      setId("");
      void qc.invalidateQueries({ queryKey: ["settlement_requests"] });
    },
    onError: (e: Error) => {
      setFailure(e.message);
      setNotice("");
    },
  });
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className={card + " min-w-0"}>
        <h2 className="font-semibold">Add settlement account</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Add each bank account your money should be settled to: one cross-border account and a
          local account for each country.
        </p>
        {config.isPending ? (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            Loading…
          </p>
        ) : config.isError ? (
          <div className="py-6">
            <p role="alert" className="text-sm text-destructive">
              Settlement options could not be loaded.
            </p>
            <Button
              variant="outline"
              className="mt-3 rounded-[6px]"
              onClick={() => void config.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : (
          <form
            ref={form}
            className="mt-5 space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const requestId = id || crypto.randomUUID();
              setId(requestId);
              const values = Object.fromEntries(fd);
              const parsed = bankInput.safeParse({
                ...values,
                id: requestId,
                account_type: type,
                country: type === "local" ? localCountry : values["country"],
                currency,
              });
              if (!parsed.success) {
                toast.error(parsed.error.issues[0]?.message ?? "Check your bank details.");
                return;
              }
              try {
                validateBank(parsed.data, all, hasCross);
                m.mutate(parsed.data);
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Check your bank details.");
              }
            }}
          >
            <div>
              <p className={step}>
                <span className={num}>1</span>Account type
              </p>
              <div role="radiogroup" aria-label="Account type" className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["cross-border", "Cross-border", "USD, EUR or GBP"],
                    ["local", "Local", "Bank in your country"],
                  ] as const
                ).map(([v, name, hint]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={type === v}
                    disabled={v === "cross-border" && hasCross}
                    onClick={() => {
                      setType(v);
                      setId("");
                    }}
                    className={`flex min-w-0 flex-col items-start gap-1.5 rounded-[6px] border p-2.5 text-left transition-colors disabled:opacity-50 ${type === v ? "border-primary bg-secondary" : "border-border hover:bg-muted"}`}
                  >
                    <Landmark
                      className={`h-4 w-4 ${type === v ? "text-primary" : "text-muted-foreground"}`}
                    />
                    <span className="w-full truncate text-xs font-semibold">{name}</span>
                    <span className="w-full truncate text-[11px] text-muted-foreground">
                      {v === "cross-border" && hasCross ? "Already added" : hint}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className={step}>
                <span className={num}>2</span>Country and currency
              </p>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                {type === "local" ? (
                  <Choice
                    label="Bank account country"
                    value={localCountry}
                    options={countries}
                    onChange={setCountry}
                  />
                ) : (
                  <InputField name="country" label="Bank account country" maxLength={80} />
                )}
                <Choice
                  label="Account currency"
                  value={currency}
                  options={currencies.map((c) => ({ value: c, label: c }))}
                  onChange={setCur}
                  className="h-full w-24"
                />
              </div>
            </div>
            <div>
              <p className={step}>
                <span className={num}>3</span>Bank account
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <InputField name="holder" label="Account holder name" maxLength={120} />
                <InputField name="account" label="Account number or IBAN" maxLength={60} />
                <InputField name="bank" label="Bank name" maxLength={120} />
                <InputField name="swift" label="SWIFT / BIC" minLength={8} maxLength={11} />
              </div>
            </div>
            <div>
              <p className={step}>
                <span className={num}>4</span>Branch
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <InputField name="branch" label="Branch name" maxLength={120} />
                <InputField name="sort_code" label="Branch sort code" maxLength={30} optional />
                <InputField
                  name="branch_address"
                  label="Branch address"
                  maxLength={300}
                  className="sm:col-span-2"
                />
              </div>
            </div>
            <div className={note}>
              <span className="text-muted-foreground">Wallets it can take</span>
              <span className="text-right font-semibold">
                {settlementWallets(type, currency, [...new Set(all.map((o) => o.currency))]).join(
                  ", ",
                )}
              </span>
            </div>
            {notice && (
              <p role="status" className="text-sm text-success">
                {notice}
              </p>
            )}
            {failure && (
              <p role="alert" className="text-sm text-destructive">
                {failure}
              </p>
            )}
            <button type="submit" disabled={m.isPending || !currency} className={submit}>
              {m.isPending ? "Adding…" : "Add bank account"}
            </button>
          </form>
        )}
      </div>
      <RequestHistory title="Your settlement accounts" table="settlement_requests" />
    </div>
  );
}

/** Withdraw page: choose where the money goes first, then the matching form. */
export function WithdrawMoney({ country, verified }: { country: string; verified: boolean }) {
  const [to, setTo] = useState<"mobile" | "bank">("mobile");
  const tiles = [
    ["mobile", "Mobile money", "To a mobile wallet", Smartphone],
    ["bank", "Bank", "To your bank account", Landmark],
    ["other", "Other", "Coming soon", Wallet],
  ] as const;
  const top = (
    <div className="mt-5">
      <p className={step}>
        <span className={num}>1</span>Withdraw to
      </p>
      <div role="radiogroup" aria-label="Withdraw to" className="grid grid-cols-3 gap-2">
        {tiles.map(([v, name, hint, Icon]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={to === v}
            disabled={v === "other"}
            onClick={() => v !== "other" && setTo(v)}
            className={`flex min-w-0 flex-col items-start gap-1.5 rounded-[6px] border p-2.5 text-left transition-colors disabled:opacity-50 ${to === v ? "border-primary bg-secondary" : "border-border hover:bg-muted"}`}
          >
            <Icon className={`h-4 w-4 ${to === v ? "text-primary" : "text-muted-foreground"}`} />
            <span className="w-full truncate text-xs font-semibold">{name}</span>
            <span className="w-full truncate text-[11px] text-muted-foreground">{hint}</span>
          </button>
        ))}
      </div>
    </div>
  );
  return to === "mobile" ? (
    <PawaPayMoney kind="withdraw" country={country} verified={verified} top={top} offset={1} />
  ) : (
    <BankWithdraw verified={verified} top={top} />
  );
}
function BankWithdraw({ verified, top }: { verified: boolean; top: ReactNode }) {
  const accounts = useQuery({
    queryKey: ["settlement_requests"],
    queryFn: () => paymentRequestHistory("settlement_requests"),
    retry: false,
  });
  const usable = (accounts.data ?? []).filter((a) => a.status !== "rejected");
  const [picked, setPicked] = useState("");
  const account = usable.find((a) => a.id === picked) ?? usable[0];
  const [id, setId] = useState("");
  const [needVerify, setNeedVerify] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const qc = useQueryClient();
  const save = useServerFn(createBankWithdrawalRequest);
  const m = useMutation({
    mutationFn: (v: { id: string; settlement_id: string; amount: string }) => save({ data: v }),
    onSuccess: () => {
      toast.success("Withdrawal submitted for admin review. No money was sent.");
      setId("");
      form.current?.reset();
      void qc.invalidateQueries({ queryKey: ["withdrawal_requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className={card + " min-w-0"}>
        <h2 className="font-semibold">Withdraw money</h2>
        {top}
        {accounts.isPending ? (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            Loading bank accounts…
          </p>
        ) : accounts.isError ? (
          <div role="alert" className="py-6">
            <p className="text-sm text-destructive">Bank accounts could not be loaded.</p>
            <Button
              variant="outline"
              className="mt-3 rounded-[6px]"
              onClick={() => void accounts.refetch()}
            >
              <RefreshCw />
              Try again
            </Button>
          </div>
        ) : !account ? (
          <div className="mt-5 space-y-4">
            <div className={note}>
              <span className="text-muted-foreground">
                Add a settlement bank account first, then withdraw to it.
              </span>
            </div>
            <Link
              to="/dashboard"
              search={{ tab: "settlement" }}
              className={submit + " flex items-center justify-center gap-2"}
            >
              <Landmark className="h-4 w-4" />
              Add bank account
            </Link>
          </div>
        ) : (
          <form
            ref={form}
            className="mt-5 space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!verified) {
                setNeedVerify(true);
                return;
              }
              try {
                const amount = validateBankWithdrawal(
                  account,
                  String(new FormData(e.currentTarget).get("amount") ?? "").trim(),
                );
                const requestId = id || crypto.randomUUID();
                setId(requestId);
                m.mutate({ id: requestId, settlement_id: account.id, amount });
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Check your withdrawal details.");
              }
            }}
          >
            <div>
              <p className={step}>
                <span className={num}>2</span>Bank account
              </p>
              <div
                role="radiogroup"
                aria-label="Bank account"
                className="grid grid-cols-2 gap-2 sm:grid-cols-3"
              >
                {usable.map((a) => {
                  const on = a.id === account.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        setPicked(a.id);
                        setId("");
                      }}
                      className={`flex min-w-0 flex-col items-start gap-1.5 rounded-[6px] border p-2.5 text-left transition-colors ${on ? "border-primary bg-secondary" : "border-border hover:bg-muted"}`}
                    >
                      <Landmark
                        className={`h-4 w-4 ${on ? "text-primary" : "text-muted-foreground"}`}
                      />
                      <span className="w-full truncate text-xs font-semibold">{a.bank}</span>
                      <span className="w-full truncate text-[11px] text-muted-foreground">
                        •••• {(a.account ?? "").slice(-4)} · {a.currency}
                      </span>
                    </button>
                  );
                })}
              </div>
              <Link
                to="/dashboard"
                search={{ tab: "settlement" }}
                className="mt-2 inline-block text-xs font-medium text-primary"
              >
                Add another bank account
              </Link>
            </div>
            <div>
              <p className={step}>
                <span className={num}>3</span>Amount
              </p>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <InputField
                  name="amount"
                  label="Amount"
                  inputMode="decimal"
                  placeholder="0.00"
                  maxLength={21}
                  onChange={() => setId("")}
                />
                <span className="grid place-items-center rounded-[6px] bg-secondary px-3 text-sm font-medium">
                  {account.currency}
                </span>
              </div>
            </div>
            <div className={note}>
              <span className="text-muted-foreground">Arrives</span>
              <span className="text-right font-semibold">After admin review</span>
            </div>
            <button type="submit" className={submit} disabled={m.isPending}>
              {m.isPending ? "Submitting…" : "Submit withdrawal"}
            </button>
          </form>
        )}
        <Dialog open={needVerify} onOpenChange={setNeedVerify}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Verify your account to withdraw</DialogTitle>
              <DialogDescription>
                Withdrawals are available once your business is verified. Your request was not
                submitted.
              </DialogDescription>
            </DialogHeader>
            <Button asChild className="rounded-[6px]">
              <Link to="/dashboard" search={{ tab: "settings", view: "verification" }}>
                Verify account
              </Link>
            </Button>
          </DialogContent>
        </Dialog>
      </div>
      <RequestHistory title="Withdrawal history" table="withdrawal_requests" />
    </div>
  );
}
