import { Link } from "@tanstack/react-router";
import logoAsset from "@/assets/livra-payment-logo.png.asset.json";

type LogoProps = {
  suffix?: string;
  framed?: boolean;
  className?: string;
  imageClassName?: string;
};

export function Logo({ suffix, framed = false, className = "", imageClassName = "" }: LogoProps) {
  return (
    <Link
      to="/"
      aria-label={suffix ? `LIVRA PAYMENT ${suffix}` : "LIVRA PAYMENT home"}
      className={`inline-flex min-w-0 items-center gap-2 ${framed ? "rounded-xl bg-card p-2" : ""} ${className}`}
    >
      <img
        src={logoAsset.url}
        alt="LIVRA PAYMENT"
        width={2204}
        height={320}
        className={`h-6 w-auto max-w-none object-contain sm:h-8 ${imageClassName}`}
      />
      {suffix && <span className="text-sm font-normal text-muted-foreground">{suffix}</span>}
    </Link>
  );
}
