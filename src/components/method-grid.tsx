import { CreditCard, Landmark, Smartphone } from "lucide-react";
import type { ReactNode } from "react";

export type MethodTile = { id: string; label: string; hint: string; logo?: string | undefined; icon?: "card" | "bank" | "mobile" | "apple" | "google" };
const glyph: Record<string, ReactNode> = {
  card: <CreditCard className="h-5 w-5" />, bank: <Landmark className="h-5 w-5" />, mobile: <Smartphone className="h-5 w-5" />,
  apple: <span className="text-sm font-bold leading-5"> Pay</span>, google: <span className="text-base font-bold leading-5 text-[#4285F4]">G</span>,
};
/** Whop-supplied methods every currency it charges in gets, shown first. */
export const WHOP_TILES: MethodTile[] = [
  { id: "card", label: "Card", hint: "Visa, Mastercard & more", icon: "card" },
  { id: "apple_pay", label: "Apple Pay", hint: "On supported devices", icon: "apple" },
  { id: "google_pay", label: "Google Pay", hint: "On supported devices", icon: "google" },
  { id: "bank", label: "Bank", hint: "Bank payment", icon: "bank" },
];

export function MethodGrid({ label, tiles, value, onChange, disabled }: { label: string; tiles: MethodTile[]; value: string; onChange: (id: string) => void; disabled?: boolean }) {
  return <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
    {tiles.map((t) => { const on = t.id === value; return <button key={t.id} type="button" role="radio" aria-checked={on} disabled={disabled && !on} onClick={() => onChange(t.id)}
      className={`flex min-w-0 flex-col items-start gap-1.5 rounded-[8px] border p-3 text-left transition-colors disabled:opacity-50 ${on ? "border-primary bg-secondary ring-2 ring-primary/20" : "border-border bg-background hover:bg-muted"}`}>
      <span className={`flex h-7 items-center ${on ? "text-primary" : "text-muted-foreground"}`}>{t.logo ? <img src={t.logo} alt="" className="h-7 w-16 object-contain object-left" /> : glyph[t.icon ?? "mobile"]}</span>
      <span className="w-full truncate text-xs font-semibold">{t.label}</span>
      <span className="w-full truncate text-[11px] text-muted-foreground">{t.hint}</span>
    </button>; })}
  </div>;
}
