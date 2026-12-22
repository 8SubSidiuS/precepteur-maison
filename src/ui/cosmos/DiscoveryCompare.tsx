'use client';

import { type ReactNode, useId, useRef, useState } from 'react';
import { Columns2, X } from 'lucide-react';
import type { DiscoveryGraphic } from './FirstDiscovery';
import { earlierOrbitDiscovery, firstDiscoveries } from './firstDiscoveries';
import type { ObservatoryLab } from './ObservatoryNavigation';

/** Read-only snapshots. Never pass through a film cursor or a workshop callback. */
export function DiscoveryCompare({
  topic,
  Graphic,
  earlierPassages = false,
}: {
  topic: ObservatoryLab;
  Graphic: DiscoveryGraphic;
  earlierPassages?: boolean;
}) {
  const lesson = earlierPassages ? earlierOrbitDiscovery : firstDiscoveries[topic];
  return (
    <PictureCompare
      prompt={lesson.look}
      labels={lesson.views}
      renderView={(i) => <Graphic after={i === 1} earlierPassages={earlierPassages} comparison />}
    />
  );
}

export function PictureCompare({
  prompt,
  labels,
  renderView,
  action = 'Comparer les deux images',
}: {
  prompt: string;
  labels: [string, string];
  renderView: (index: number) => ReactNode;
  action?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [view, setView] = useState<number | null>(null);
  return (
    <>
      <button
        type="button"
        className="discovery-compare-trigger"
        aria-haspopup="dialog"
        onClick={() => {
          setView(0);
          dialog.current?.showModal();
        }}
      >
        <Columns2 size={19} aria-hidden /> {action}
      </button>
      <dialog
        ref={dialog}
        className="discovery-compare"
        aria-labelledby={title}
        onClose={() => setView(null)}
      >
        <header>
          <h3 id={title}>{prompt}</h3>
          <button type="button" onClick={() => dialog.current?.close()}>
            <X size={18} aria-hidden /> Fermer
          </button>
        </header>
        <div role="group" aria-label="Images à afficher" className="discovery-switch">
          {['Les deux', 'Vue 1', 'Vue 2'].map((name, i) => (
            <button type="button" key={name} aria-pressed={i === view} onClick={() => setView(i)}>
              {name}
            </button>
          ))}
        </div>
        {view !== null && (
          <div className="discovery-snapshots" data-pair={view === 0}>
            {labels.map((label, i) => (
              <figure key={label} hidden={view !== 0 && view !== i + 1} className="first-look-graphic">
                <figcaption>
                  <span>{i + 1}</span> {label}
                </figcaption>
                {renderView(i)}
              </figure>
            ))}
          </div>
        )}
      </dialog>
    </>
  );
}
