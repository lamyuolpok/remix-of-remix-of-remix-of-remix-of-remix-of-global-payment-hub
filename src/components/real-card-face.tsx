import { Eye, EyeOff } from "lucide-react";
import { cardBackground, cardNumberText } from "@/lib/cards";

type Face = { label: string; holder_name: string | null; last4: string; currency: string; frozen: boolean; template: string; color: string | null; bg_image: string | null; logo_url: string | null };
type Secrets = { number: string; cvc: string; holder: string | null };

/** Only provider-issued credentials are rendered; the eye never generates them. */
export function CardFace({ c, secrets = null, expiry = null, status, onReveal, revealing = false, revealDisabled = false }: {
  c: Face; big?: boolean; secrets?: Secrets | null; expiry?: string | null; status?: string;
  onReveal?: () => void; revealing?: boolean; revealDisabled?: boolean;
}) {
  return <section aria-label={`${c.label} card preview`} style={{ background: cardBackground(c) }} className={`relative aspect-[1.5] w-full overflow-hidden rounded-2xl p-6 text-card-preview-foreground shadow-soft ${c.frozen ? "grayscale" : ""}`}>
    <div className="relative flex h-full flex-col justify-between gap-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">{c.logo_url ? <img src={c.logo_url} alt="Card logo" className="h-7 max-w-36 object-contain" /> : <p className="text-xs font-semibold tracking-[.18em]">LIVRA PAYMENT</p>}<p className="mt-1 truncate text-[10px] uppercase tracking-widest opacity-70">Digital card · {status ?? (c.frozen ? "Frozen" : "Active")}</p></div>
        {onReveal && <button type="button" aria-label={secrets ? "Hide card information" : "Show card information"} aria-pressed={!!secrets} disabled={revealing || revealDisabled} onClick={onReveal} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-card-preview-foreground/10 transition-colors hover:bg-card-preview-foreground/20 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40">{secrets ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>}
      </div>
      <div><p className="text-[10px] uppercase tracking-widest opacity-60">{c.label}</p><p className="mt-2 whitespace-nowrap font-mono text-lg tracking-wide sm:text-xl">{cardNumberText(secrets?.number, c.last4, !!secrets)}</p></div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-4 text-xs">
        <div className="min-w-0"><p className="text-[9px] uppercase tracking-widest opacity-60">Cardholder</p><p className="mt-1 truncate font-medium uppercase">{secrets?.holder ?? c.holder_name ?? "Reveal to view"}</p></div>
        <div><p className="text-[9px] uppercase tracking-widest opacity-60">Expires</p><p className="mt-1 font-mono">{secrets ? expiry ?? "—" : "••/••"}</p></div>
        <div><p className="text-[9px] uppercase tracking-widest opacity-60">CVC</p><p className="mt-1 font-mono">{secrets?.cvc ?? "•••"}</p></div>
      </div>
    </div>
  </section>;
}