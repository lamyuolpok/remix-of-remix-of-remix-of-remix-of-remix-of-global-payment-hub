import { Skeleton } from "@/components/ui/skeleton";

/** Placeholder rows shaped like the transaction tables. */
export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="mt-3 space-y-3">
      <div className="grid grid-cols-5 gap-4 px-2 py-2">
        {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-3 w-14" />)}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="grid grid-cols-5 items-center gap-4 border-t border-border px-2 pt-3">
          <Skeleton className="h-4 w-20" /><Skeleton className="h-3 w-24" /><Skeleton className="h-4 w-28 max-w-full" /><Skeleton className="h-3 w-16" /><Skeleton className="h-6 w-16 rounded-[6px]" />
        </div>
      ))}
    </div>
  );
}

/** Placeholder shaped like the numbered-step money forms. */
export function FormSkeleton({ steps = 3 }: { steps?: number }) {
  return (
    <div role="status" aria-label="Loading" className="mt-5 space-y-5">
      {Array.from({ length: steps }, (_, i) => (
        <div key={i} className="space-y-2">
          <div className="flex items-center gap-2"><Skeleton className="h-5 w-5 rounded-full" /><Skeleton className="h-4 w-28" /></div>
          {i === 1 ? <div className="grid grid-cols-3 gap-2">{[0, 1, 2].map((n) => <Skeleton key={n} className="h-20 rounded-[6px]" />)}</div> : <Skeleton className="h-10 w-full rounded-[6px]" />}
        </div>
      ))}
      <Skeleton className="h-11 w-full rounded-full" />
    </div>
  );
}

/** Placeholder tiles for grids of cards (payment methods, prices, files). */
export function TilesSkeleton({ count = 6, className = "sm:grid-cols-2 lg:grid-cols-3" }: { count?: number; className?: string }) {
  return (
    <div role="status" aria-label="Loading" className={`grid gap-3 ${className}`}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="space-y-3 rounded-[8px] bg-card p-5"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-3/4" /><Skeleton className="h-8 w-full" /></div>
      ))}
    </div>
  );
}

/** Placeholder for a details page: big amount, then label and value lines. */
export function DetailsSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="space-y-4">
      <Skeleton className="h-8 w-40" />
      {Array.from({ length: 6 }, (_, i) => <div key={i} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3"><Skeleton className="h-4 w-20" /><Skeleton className="h-4 w-2/3" /></div>)}
    </div>
  );
}
