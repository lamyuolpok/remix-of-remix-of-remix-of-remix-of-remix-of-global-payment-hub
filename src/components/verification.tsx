import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Clock, FileText, Upload } from "lucide-react";
import { loadVerification, saveVerification, saveVerificationDocument, submitVerification } from "@/lib/db";
import { BUSINESS_TYPES, ID_TYPES, VERIFICATION_DOCS, VERIFICATION_STEPS, firstIncompleteStep, verificationStepError } from "@/lib/account";
import { FormSkeleton } from "@/components/skeletons";
import { VerifiedBadge } from "@/components/verified-badge";

const card = "rounded-[8px] bg-card p-5";
const field = "w-full min-w-0 rounded-[6px] border border-input bg-card px-3 py-2.5 text-sm outline-hidden focus:ring-2 focus:ring-ring";
const stepTitle = "mb-2 flex items-center gap-2 text-sm font-semibold";
const num = "grid h-5 w-5 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-semibold text-primary";
const pill = "w-full rounded-full bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60";
const FIELDS: [string, string][][] = [
  [["legal_name", "Registered business name"], ["registration_number", "Business registration number"], ["address", "Business address"], ["city", "City"]],
  [["owner_name", "Owner's full legal name"], ["id_number", "ID number"]],
];
const LABELS: Record<string, string> = {
  legal_name: "Business name", business_type: "Business type", registration_number: "Registration number", address: "Address", city: "City",
  owner_name: "Owner", owner_dob: "Date of birth", id_type: "ID type", id_number: "ID number",
};

function Tiles({ label, options, value, onChange }: { label: string; options: readonly string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(o)}
          className={`min-w-0 truncate rounded-[6px] border p-2.5 text-left text-xs font-semibold transition-colors ${value === o ? "border-primary bg-secondary" : "border-border hover:bg-muted"}`}>{o}</button>
      ))}
    </div>
  );
}

/** Business verification: four numbered steps saved as the owner goes, then sent to the admin for review. */
export function Verification({ status }: { status: string }) {
  const qc = useQueryClient();
  const saved = useQuery({ queryKey: ["verification"], queryFn: loadVerification, retry: false, enabled: status === "unverified" });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [chosen, setChosen] = useState<number | null>(null);
  const [uploading, setUploading] = useState("");
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  const v: Record<string, string> = { ...saved.data, ...draft };
  const step = chosen ?? firstIncompleteStep(saved.data ?? {});
  const set = (k: string, value: string) => setDraft((d) => ({ ...d, [k]: value }));
  const next = useMutation({
    mutationFn: async () => {
      const problem = verificationStepError(step, v);
      if (problem) throw new Error(problem);
      if (Object.keys(draft).length) await saveVerification(draft);
    },
    onSuccess: () => { setDraft({}); void qc.invalidateQueries({ queryKey: ["verification"] }); setChosen(step + 1); },
    onError: (e: Error) => toast.error(e.message),
  });
  const upload = useMutation({
    mutationFn: ({ kind, file }: { kind: string; file: File }) => saveVerificationDocument(kind, file),
    onMutate: ({ kind }) => setUploading(kind),
    onSuccess: () => { toast.success("Document uploaded"); return qc.invalidateQueries({ queryKey: ["verification"] }); },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => setUploading(""),
  });
  const submit = useMutation({
    mutationFn: async () => {
      const missing = firstIncompleteStep(v);
      if (missing < 3) { setChosen(missing); throw new Error(verificationStepError(missing, v)); }
      await submitVerification();
    },
    onSuccess: () => { toast.success("Verification submitted for review"); void qc.invalidateQueries({ queryKey: ["profile"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const stepper = (current: number) => (
    <ol className="mt-5 grid grid-cols-4 gap-2">
      {VERIFICATION_STEPS.map((name, i) => {
        const done = i < current;
        return (
          <li key={name} className="min-w-0">
            <button type="button" disabled={status !== "unverified" || i > current} onClick={() => setChosen(i)} aria-current={i === current ? "step" : undefined}
              className={`flex w-full min-w-0 flex-col items-start gap-1.5 rounded-[6px] border p-2.5 text-left transition-colors ${i === current ? "border-primary bg-secondary" : "border-border"} ${done ? "hover:bg-muted" : ""}`}>
              <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-semibold ${done ? "bg-primary text-primary-foreground" : "bg-secondary text-primary"}`}>{done ? <Check className="h-3 w-3" /> : i + 1}</span>
              <span className="w-full truncate text-xs font-semibold">{name}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );

  if (status !== "unverified") {
    const verified = status === "verified";
    return (
      <div className={card + " max-w-3xl"}>
        <h2 className="flex items-center gap-2 font-semibold">Account verification{verified && <VerifiedBadge className="h-5 w-5" />}</h2>
        {stepper(4)}
        <div className="mt-5 flex items-center gap-3 rounded-[6px] bg-muted px-3 py-3 text-sm">
          {verified ? <VerifiedBadge className="h-6 w-6" /> : <Clock className="h-5 w-5 shrink-0 text-primary" />}
          <p>{verified ? "Your business is verified. The verified badge now shows beside your business name." : "Your details and documents are under review. You will get the verified badge once they are approved."}</p>
        </div>
      </div>
    );
  }
  return (
    <div className={card + " max-w-3xl"}>
      <h2 className="font-semibold">Account verification</h2>
      <p className="mt-1 text-sm text-muted-foreground">Four short steps. Your answers are saved as you go and are only seen by you and our review team.</p>
      {stepper(step)}
      {saved.isPending ? <FormSkeleton /> : saved.isError ? (
        <div role="alert" className="mt-5 rounded-[6px] bg-muted px-3 py-3 text-sm text-destructive">{saved.error.message}</div>
      ) : (
        <form className="mt-5 space-y-5" onSubmit={(e) => { e.preventDefault(); if (step === 3) submit.mutate(); else next.mutate(); }}>
          {step === 0 && <>
            <div><p className={stepTitle}><span className={num}>1</span>Business type</p><Tiles label="Business type" options={BUSINESS_TYPES} value={v["business_type"] ?? ""} onChange={(o) => set("business_type", o)} /></div>
            <div><p className={stepTitle}><span className={num}>2</span>Business details</p>
              <div className="grid gap-2 sm:grid-cols-2">{(FIELDS[0] ?? []).map(([k, label]) => <input key={k} aria-label={label} placeholder={label} maxLength={200} value={v[k] ?? ""} onChange={(e) => set(k, e.target.value)} className={field} />)}</div></div>
          </>}
          {step === 1 && <>
            <div><p className={stepTitle}><span className={num}>1</span>Owner or director</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <input aria-label="Owner's full legal name" placeholder="Owner's full legal name" maxLength={120} value={v["owner_name"] ?? ""} onChange={(e) => set("owner_name", e.target.value)} className={field} />
                <input aria-label="Date of birth" type="date" value={v["owner_dob"] ?? ""} onChange={(e) => set("owner_dob", e.target.value)} className={field} />
              </div></div>
            <div><p className={stepTitle}><span className={num}>2</span>Identity document</p>
              <Tiles label="ID type" options={ID_TYPES} value={v["id_type"] ?? ""} onChange={(o) => set("id_type", o)} />
              <input aria-label="ID number" placeholder="ID number" maxLength={40} value={v["id_number"] ?? ""} onChange={(e) => set("id_number", e.target.value)} className={field + " mt-2"} /></div>
          </>}
          {step === 2 && (
            <div><p className={stepTitle}><span className={num}>1</span>Upload documents</p>
              <ul className="space-y-2">
                {VERIFICATION_DOCS.map(([kind, label]) => { const name = v[`doc_${kind}`]; return (
                  <li key={kind} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[6px] border border-border p-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${name ? "bg-primary text-primary-foreground" : "bg-secondary text-primary"}`}>{name ? <Check className="h-4 w-4" /> : <FileText className="h-4 w-4" />}</span>
                      <div className="min-w-0"><p className="truncate text-xs font-semibold">{label}</p><p className="truncate text-[11px] text-muted-foreground">{name || "Photo or PDF"}</p></div>
                    </div>
                    <button type="button" disabled={uploading !== ""} onClick={() => inputs.current[kind]?.click()} className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-60"><Upload className="h-3.5 w-3.5" />{uploading === kind ? "Uploading…" : name ? "Replace" : "Upload"}</button>
                    <input ref={(el) => { inputs.current[kind] = el; }} type="file" hidden accept="image/*,application/pdf" aria-label={`Upload ${label}`}
                      onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) upload.mutate({ kind, file }); }} />
                  </li>); })}
              </ul></div>
          )}
          {step === 3 && (
            <div><p className={stepTitle}><span className={num}>1</span>Check your details</p>
              <dl className="space-y-3 rounded-[6px] bg-muted px-3 py-3 text-sm">
                {Object.entries(LABELS).map(([k, label]) => <div key={k} className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="break-words font-medium">{v[k] || "—"}</dd></div>)}
                {VERIFICATION_DOCS.map(([kind, label]) => <div key={kind} className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3"><dt className="text-muted-foreground">Document</dt><dd className="break-words font-medium">{label}: {v[`doc_${kind}`] || "missing"}</dd></div>)}
              </dl></div>
          )}
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
            <button type="button" disabled={step === 0} onClick={() => setChosen(step - 1)} className="rounded-full border border-border px-5 py-3 text-sm font-semibold disabled:opacity-40">Back</button>
            <button type="submit" disabled={next.isPending || submit.isPending || uploading !== ""} className={pill}>{step === 3 ? (submit.isPending ? "Submitting…" : "Submit for review") : next.isPending ? "Saving…" : "Continue"}</button>
          </div>
        </form>
      )}
    </div>
  );
}
