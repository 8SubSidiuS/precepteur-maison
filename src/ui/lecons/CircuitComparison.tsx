export function CircuitComparison({ component, before, after }: {
  component: string; before: string; after: string;
}) {
  return <figure className="mt-3 rounded-btn border border-line bg-surface p-3">
    <figcaption className="mb-2 text-sm font-semibold text-ink">Observe {component}</figcaption>
    <dl className="grid grid-cols-2 gap-2 text-sm">
      <div className="rounded-btn bg-raised px-3 py-2">
        <dt className="text-ink-soft">Avant ton geste</dt>
        <dd className="font-semibold text-ink">{before}</dd>
      </div>
      <div className="rounded-btn border border-kelp/40 bg-kelp-soft px-3 py-2">
        <dt className="text-ink-soft">Après ton geste</dt>
        <dd className="font-semibold text-ink">{after}</dd>
      </div>
    </dl>
  </figure>;
}
