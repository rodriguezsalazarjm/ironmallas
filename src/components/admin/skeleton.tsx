/** Shown instantly while a panel page loads, so navigation never looks frozen. */
export function PanelSkeleton() {
  return <div role="status" aria-label="Cargando" className="animate-pulse motion-reduce:animate-none">
    <div className="mb-3 h-9 w-56 max-w-full rounded-xl bg-navy-100" /><div className="mb-7 h-4 w-96 max-w-full rounded bg-navy-50" />
    <div className="mb-6 h-20 rounded-2xl border border-line bg-white" />
    <div className="grid gap-3">{[0, 1, 2, 3].map(i => <div key={i} className="h-24 rounded-2xl border border-line bg-white" />)}</div>
  </div>;
}
