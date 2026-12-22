'use client';

import { type ComponentType } from 'react';
import { DiscoveryCompare } from './DiscoveryCompare';
import { Button } from '@/ui/kit';
import { earlierOrbitDiscovery, firstDiscoveries } from './firstDiscoveries';
import type { ObservatoryLab } from './ObservatoryNavigation';
import { useToolDraft } from '@/ui/outils/useToolDraft';

export type DiscoveryGraphic = ComponentType<{ after: boolean; comparison?: boolean; earlierPassages?: boolean; frame?: number; onFilmFrame?: (frame: number) => void }>;

export function FirstDiscovery({ topic, Graphic, after, onChange, guided = false, earlierPassages = false }: {
  topic: ObservatoryLab; Graphic: DiscoveryGraphic; after: boolean; guided?: boolean; earlierPassages?: boolean; onChange?: (after: boolean) => void;
}) {
  const lesson = earlierPassages ? earlierOrbitDiscovery : firstDiscoveries[topic];
  return <div className="first-look">
    {onChange && <p>{lesson.look}</p>}
    {onChange && <div role="group" aria-label="Comparer les deux vues" className="first-look-actions">
      {lesson.actions.map((action, index) => <Button key={action} size="sm" variant={guided && !after && index === 1 ? 'primary' : 'soft'}
        aria-pressed={after === Boolean(index)} disabled={after === Boolean(index)}
        onClick={() => onChange(Boolean(index))}>{action}</Button>)}
    </div>}
    <figure className="first-look-graphic">
      {guided && <figcaption className="mb-2 text-sm font-semibold">{lesson.views[Number(after)]}</figcaption>}
      <Graphic after={after} earlierPassages={earlierPassages} />
    </figure>
    <p className="first-look-reading" role={onChange ? 'status' : undefined}>{lesson.readings[Number(after)]}</p>
  </div>;
}

const firstVisit = { after: false, tried: false, more: false };
function isVisit(raw: unknown): raw is typeof firstVisit {
  if (!raw || typeof raw !== 'object') return false;
  const visit = raw as Partial<typeof firstVisit>;
  return typeof visit.after === 'boolean' && typeof visit.tried === 'boolean' && typeof visit.more === 'boolean';
}

export function FreeDiscovery({ topic, Graphic, Lab }: { topic: ObservatoryLab; Graphic: DiscoveryGraphic; Lab: ComponentType }) {
  const lesson = firstDiscoveries[topic];
  const [{ after, tried, more }, setVisit] = useToolDraft('cosmos/decouverte/' + topic, firstVisit, isVisit);
  return <div className="space-y-4">
    {!more && <section className="first-look-card" aria-label="Première expérience">
      <h2 className="text-xl font-semibold">{lesson.question}</h2>
      <p>{lesson.context}</p>
      <FirstDiscovery topic={topic} Graphic={Graphic} after={after} onChange={next => setVisit(visit => ({ ...visit, after: next, tried: true }))} />
      {tried && <><DiscoveryCompare topic={topic} Graphic={Graphic} /><p>{lesson.why}</p></>}
    </section>}
    <button type="button" className="tap font-semibold text-accent underline" aria-expanded={more}
      onClick={() => setVisit(visit => ({ ...visit, more: !visit.more }))}>{more ? 'Revenir à la première expérience' : 'Essayer les autres réglages'}</button>
    {more && <Lab />}
  </div>;
}
