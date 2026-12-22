interface Reading {
  label: string;
  value: number;
  display: string;
  parts?: number;
}

/** Both strips start at zero and share one scale within the figure. */
export function ComparedLengths({ caption, readings, maximum, unit }: {
  caption: string; readings: [Reading, Reading]; maximum?: number; unit?: string;
}) {
  const scale = Math.max(maximum ?? 0, ...readings.map(row => row.value));
  return <figure className="cosmos-lengths">
    <figcaption>{caption}</figcaption>
    {readings.map(({ label, value, display, parts }) => <div key={label} className="cosmos-reading">
      <div className="flex flex-wrap justify-between gap-x-2"><span>{label}</span><strong>{display}</strong></div>
      <div aria-hidden="true" className="cosmos-length-track">
        <span style={{ width: (scale > 0 ? 100 * value / scale : 0) + '%' }}>
          {parts && Array.from({ length: parts - 1 }, (_, i) =>
            <i key={i} style={{ left: (100 * (i + 1)) / parts + '%' }} />)}
        </span>
      </div>
    </div>)}
    <div aria-hidden="true" className="cosmos-scale">
      <span>{unit ? '0' : '0 (départ commun)'}</span>
      <span>{unit ? (scale / 2).toLocaleString('fr-FR') : 'Milieu'}</span>
      <span>{unit ? scale.toLocaleString('fr-FR') + ' ' + unit : 'Maximum'}</span>
    </div>
  </figure>;
}
