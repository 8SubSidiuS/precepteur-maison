'use client';

import { useState } from 'react';
import observations from '@/engines/cosmos/labs/venus-observations.json';

type Observation = keyof typeof observations;

function ObservationFigure({ mode }: { mode: Observation }) {
  const [unavailable, setUnavailable] = useState(false);
  const { path, sha256, alt, description, source, credit } = observations[mode];
  return (
    <figure className="flex flex-col items-start gap-2">
      {unavailable ? (
        <div role="status" className="space-y-2 rounded-btn bg-wash p-3 text-sm">
          <p>Cette image ne s’affiche pas. Vérifie la connexion, puis réessaie.</p>
          <button type="button" className="tap underline" onClick={() => setUnavailable(false)}>Réessayer l’image</button>
        </div>
      ) : (
        <img src={`${path}?sha256=${sha256}`} alt={alt} width={640} height={640} onError={() => setUnavailable(true)}
          className="aspect-square w-full max-w-sm rounded-xl bg-black object-contain" />
      )}
      <figcaption className="space-y-1 text-sm">
        <svg viewBox="0 0 300 64" aria-hidden="true" className="block w-full max-w-sm rounded-lg bg-[#16263b]">
          <path d="M10 31q15-10 30-4t30-1t30 0t30-1t30 0t30-1t30 0" fill="none" stroke="#f7e4c3" strokeWidth="7"/>
          <path d="M10 54q24-2 44-4t45 3t51-3t50 2t30-1" fill="none" stroke="#bc8666" strokeWidth="5"/>
          {mode === 'clouds'
            ? <path d="M35 4l65 24 61-23m-8 0 9-1-6 7" fill="none" stroke="#ffdd88" strokeWidth="2.5"/>
            : <path d="M66 4l47 46 45-45m-9 3 10-4-3 9" fill="none" stroke="#9adff0" strokeWidth="2.5"/>}
          <g fontSize="14" fill="#f4f1e8"><text x="233" y="33">Nuages</text><text x="233" y="57">Sol</text></g>
        </svg>
        <p>{mode === 'clouds' ? 'Suis le trait jaune. La lumière que reçoit la caméra vient des nuages.' : 'Suis le trait bleu. Le radar envoie une onde à travers les nuages et reçoit un écho du sol.'}</p>
        <p>{description}</p>
        <a href={source} className="text-xs text-ink-soft underline">{credit}</a>
      </figcaption>
    </figure>
  );
}

export function VenusObservations() {
  const [mode, setMode] = useState<Observation>('clouds');
  return (
    <section aria-label="Observer Vénus" className="space-y-3 rounded-xl border border-line p-3">
      <h3 className="font-semibold">Que voit-on de Vénus ?</h3>
      <p className="text-sm">Regarde Vénus avec chaque instrument. Sous l’image, suis le trait qui revient vers l’appareil. A-t-il touché les nuages ou le sol ?</p>
      <div role="group" aria-label="Instrument d’observation" className="flex flex-wrap gap-2">
        {(Object.keys(observations) as Observation[]).map(key => (
          <button key={key} type="button" aria-pressed={mode === key} onClick={() => setMode(key)}
            className="tap rounded-btn border border-line px-3 py-1.5 text-sm aria-pressed:border-accent aria-pressed:bg-accent-soft">
            {observations[key].label}
          </button>
        ))}
      </div>
      <ObservationFigure key={mode} mode={mode} />
    </section>
  );
}
