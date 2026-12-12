import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { DetailsSkeleton } from "@/components/skeletons";

/** A record's own page inside the dashboard: back link, amount and status, then every detail. */
export function DetailsPage({ title, subtitle, amount, status, rows, loading = false, missing = "", onBack, children }: {
  title: string; subtitle: string; amount?: string | undefined; status?: ReactNode; rows: [string, string][]; loading?: boolean; missing?: string; onBack: () => void; children?: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary"><ArrowLeft className="h-3.5 w-3.5" />Back</button>
      <div className="max-w-3xl rounded-[8px] bg-card p-5">
        <h2 className="font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
        <div className="mt-5">
          {loading ? <DetailsSkeleton /> : missing ? <p className="py-8 text-center text-sm text-muted-foreground">{missing}</p> : <>
            <div className="flex items-center justify-between gap-3 border-b border-border pb-4"><p className="min-w-0 break-words text-2xl font-semibold">{amount}</p>{status}</div>
            <dl className="mt-4 grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
              {rows.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 break-words font-medium">{value}</dd></div>)}
            </dl>
            {children && <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">{children}</div>}
          </>}
        </div>
      </div>
    </div>
  );
}
