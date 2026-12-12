import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, Landmark, RefreshCw, Smartphone } from "lucide-react";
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
import { bankInput, validateBank, validatePayment, type PaymentRequest } from "@/lib/pawapay";
import {
  checkPawaPayDeposit,
  createPawaPayDeposit,
  createSettlementRequest,
  createWithdrawalRequest,
} from "@/lib/pawapay.functions";

const field =
  "h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-ring";
function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label} className="h-11 min-w-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
function InputField({
  label,
  name,
  optional = false,
  ...props
}: {
  label: string;
  name: string;
  optional?: boolean;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={name} className="text-xs font-medium text-muted-foreground">
        {label}
        {optional ? " (optional)" : ""}
      </label>
      <input {...props} id={name} name={name} required={!optional} className={field} />
    </div>
  );
}
function RequestHistory({
  table,
  onCheck,
}: {
  table: "deposit_requests" | "withdrawal_requests" | "settlement_requests";
  onCheck?: (id: string) => void;
}) {
  const q = useQuery({
    queryKey: [table],
    queryFn: () => paymentRequestHistory(table),
    retry: false,
  });
  const [selected, setSelected] = useState<PaymentRequest | null>(null);
  return (
    <section className="min-w-0 border-t border-border pt-5 lg:border-t-0 lg:border-l lg:pl-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Request history</h2>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Refresh history"
          title="Refresh history"
          onClick={() => void q.refetch()}
        >
          <RefreshCw className={`size-4 ${q.isFetching ? "animate-spin" : ""}`} />
        </Button>
      </div>
      {q.isPending ? (
        <p role="status" className="py-6 text-sm text-muted-foreground">
          Loading requests…
        </p>
      ) : q.isError ? (
        <p role="alert" className="py-6 text-sm text-destructive">
          Could not load requests. Check Firebase permissions and try Refresh history.
        </p>
      ) : !q.data.length ? (
        <p className="py-6 text-sm text-muted-foreground">No requests yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {q.data.map((r) => (
            <li key={r.id} className="min-w-0 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  variant="link"
                  className="h-auto max-w-full truncate p-0 text-left"
                  onClick={() => setSelected(r)}
                >
                  {r.bank ?? r.provider ?? "Request"}
                  {r.amount ? ` · ${r.amount} ${r.currency}` : ` · ${r.currency}`}
                </Button>
                <span className="rounded-md bg-secondary px-2 py-1 text-xs text-secondary-foreground">
                  {table === "deposit_requests"
                    ? "Awaiting reconciliation"
                    : "Pending admin review"}
                </span>
              </div>
              <p className="mt-2 break-all font-mono text-xs text-muted-foreground">{r.id}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {new Date(r.created_at).toLocaleString()}
              </p>
              {onCheck && (
                <Button variant="outline" size="sm" className="mt-3" onClick={() => onCheck(r.id)}>
                  <RefreshCw className="size-3.5" />
                  Check status
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={!!selected}
        onOpenChange={(o) => {
          if (!o) setSelected(null);
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Request details</DialogTitle>
            <DialogDescription>
              Submitted information · no automatic wallet credit or payout
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <dl className="space-y-3 text-sm">
              {Object.entries(selected)
                .filter(([k]) => k !== "user_id")
                .map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3">
                    <dt className="capitalize text-muted-foreground">{k.replaceAll("_", " ")}</dt>
                    <dd className="break-words">{String(v)}</dd>
                  </div>
                ))}
            </dl>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
export function PawaPayMoney({
  kind,
  country,
  verified,
}: {
  kind: "payin" | "payout" | "withdraw";
  country: string;
  verified: boolean;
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
  return (
    <div className="grid min-w-0 gap-8 lg:grid-cols-2">
      <section className="min-w-0">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          {deposit ? (
            <ArrowDownLeft className="size-5 text-primary" />
          ) : (
            <Smartphone className="size-5 text-primary" />
          )}
          {title}
        </h2>
        {config.isPending ? (
          <p role="status" className="py-8 text-sm text-muted-foreground">
            Loading payment methods…
          </p>
        ) : config.isError ? (
          <div role="alert" className="py-6">
            <p className="text-sm text-destructive">Payment methods could not be loaded.</p>
            <Button variant="outline" className="mt-3" onClick={() => void config.refetch()}>
              <RefreshCw />
              Try again
            </Button>
          </div>
        ) : !all.length ? (
          <div className="space-y-4 py-6">
            <p className="text-sm text-muted-foreground">
              {deposit
                ? "No deposit providers are enabled on this pawaPay account."
                : "Mobile-money withdrawals are not enabled on this pawaPay account."}
            </p>
            {!deposit && (
              <Button asChild variant="outline">
                <Link to="/dashboard" search={{ tab: "settlement" }}>
                  <Landmark />
                  Settlement bank details
                </Link>
              </Button>
            )}
          </div>
        ) : (
          <form
            className="mt-6 space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!deposit && !verified) {
                toast.error("Verify your business before submitting a withdrawal.");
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
              <Choice
                label="Country"
                value={selectedCountry}
                options={countries}
                onChange={setCc}
              />
              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">Mobile network</p>
                <div
                  role="radiogroup"
                  aria-label="Mobile network"
                  className="grid grid-cols-2 gap-2 sm:grid-cols-3"
                >
                  {[...new Map(local.map((o) => [o.provider, o])).values()].map((o) => (
                    <Button
                      key={o.provider}
                      type="button"
                      role="radio"
                      aria-checked={provider === o.provider}
                      variant="outline"
                      disabled={o.status === "CLOSED"}
                      onClick={() => setPicked(o.provider)}
                      className={`h-24 min-w-0 flex-col gap-2 p-3 ${provider === o.provider ? "border-primary bg-secondary" : ""}`}
                    >
                      {o.logo ? (
                        <img
                          src={o.logo}
                          alt=""
                          width={72}
                          height={32}
                          className="h-8 w-18 object-contain"
                        />
                      ) : (
                        <Smartphone className="size-6" />
                      )}
                      <span className="max-w-full truncate text-xs">{o.name}</span>
                    </Button>
                  ))}
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <InputField
                  name="amount"
                  label="Amount"
                  inputMode="decimal"
                  placeholder="0"
                  maxLength={23}
                />
                <Choice label="Currency" value={currency} options={currencies} onChange={setCur} />
              </div>
              <p className="text-xs text-muted-foreground">
                {option?.min}–{option?.max} {currency} ·{" "}
                {option?.decimals
                  ? `Up to ${option.decimals} decimal places`
                  : "Whole amounts only"}
              </p>
              <InputField
                name="phone"
                label="Mobile number"
                type="tel"
                placeholder={`+${option?.prefix ?? ""}`}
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
              {deposit && (
                <p className="text-sm text-muted-foreground">
                  Authorise the charge on your mobile wallet. Admin credits your balance after
                  verifying the collected payment.
                </p>
              )}
              {!deposit && (
                <p className="text-sm text-muted-foreground">
                  Admin reviews and processes your request. No money is sent automatically.
                </p>
              )}
              <Button
                type="submit"
                className="w-full"
                disabled={
                  mutation.isPending ||
                  config.data?.signedRequestsOnly ||
                  option?.status === "CLOSED"
                }
              >
                {deposit ? "Review deposit" : "Submit withdrawal request"}
              </Button>
            </fieldset>
          </form>
        )}
        {activeId && deposit && (
          <div aria-live="polite" className="mt-6 space-y-3 border-t border-border pt-5">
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
            <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
              {mutation.isPending
                ? "Submitting…"
                : deposit
                  ? "Confirm and charge wallet"
                  : "Confirm request"}
            </Button>
          </DialogContent>
        </Dialog>
      </section>
      <RequestHistory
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
  const config = usePawaPay();
  const all = config.data?.deposits ?? [];
  const [type, setType] = useState("cross-border"),
    [country, setCountry] = useState(""),
    [cur, setCur] = useState("USD");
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
  const save = useServerFn(createSettlementRequest);
  const qc = useQueryClient();
  const [id, setId] = useState("");
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const m = useMutation({
    mutationFn: (v: typeof bankInput._output) => save({ data: v }),
    onSuccess: () => {
      setNotice("Bank details submitted for admin review. No money was sent.");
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
    <div className="grid min-w-0 gap-8 lg:grid-cols-2">
      <section className="min-w-0">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Landmark className="size-5 text-primary" />
          Settlement bank details
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Submit your bank account for admin review. Settlement eligibility is confirmed before
          processing; saving these details does not send money.
        </p>
        {config.isPending ? (
          <p role="status" className="py-6 text-sm text-muted-foreground">
            Loading settlement countries…
          </p>
        ) : config.isError ? (
          <div className="py-6">
            <p role="alert" className="text-sm text-destructive">
              Settlement configuration could not be loaded.
            </p>
            <Button variant="outline" onClick={() => void config.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <form
            className="mt-6 space-y-4"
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
                validateBank(parsed.data, all);
                m.mutate(parsed.data);
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Check your bank details.");
              }
            }}
          >
            <Choice
              label="Account type"
              value={type}
              options={[
                { value: "cross-border", label: "Cross-border" },
                { value: "local", label: "Local" },
              ]}
              onChange={(v) => {
                setType(v);
                setId("");
              }}
            />
            <div className="grid gap-4 sm:grid-cols-2">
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
              />
            </div>
            <InputField name="holder" label="Account holder name" maxLength={120} />
            <InputField name="account" label="Account number or IBAN" maxLength={60} />
            <div className="grid gap-4 sm:grid-cols-2">
              <InputField name="bank" label="Bank name" maxLength={120} />
              <InputField name="swift" label="SWIFT / BIC" minLength={8} maxLength={11} />
            </div>
            <InputField name="branch" label="Branch name" maxLength={120} />
            <InputField name="branch_address" label="Branch address" maxLength={300} />
            <InputField name="sort_code" label="Branch sort code" maxLength={30} optional />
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
            <Button type="submit" disabled={m.isPending || !currency} className="w-full">
              {m.isPending ? "Submitting…" : "Submit bank details"}
            </Button>
          </form>
        )}
      </section>
      <RequestHistory table="settlement_requests" />
    </div>
  );
}
