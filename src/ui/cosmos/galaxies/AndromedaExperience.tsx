'use client';

import { ObservationPhoto } from '../ObservationPhoto';
import { useEffect, useRef } from 'react';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { firstDiscoveries } from '../firstDiscoveries';
import { filmEnd } from '../SkyPlayback';
import { skyQuestions } from '../questionCatalogue';
import { AndromedaFilm } from './GalaxyDiscoveries';
import { M31Lab, carryAndromedaToLab, useSavedAndromedaLab, type M31LabProps } from './M31Lab';

interface Visit { after: boolean; tried: boolean; more: boolean; frame?: number }
const first: Visit = { after: false, tried: false, more: false };
function validFrame(frame: unknown) {
  return frame === undefined || typeof frame === 'number' && Number.isFinite(frame) && frame >= 0 && frame <= filmEnd;
}
function isVisit(value: unknown): value is Visit {
  if (!value || typeof value !== 'object') return false;
  const visit = value as Partial<Visit>;
  return typeof visit.after === 'boolean' && typeof visit.tried === 'boolean' && typeof visit.more === 'boolean'
    && validFrame(visit.frame);
}

function FreeAndromeda() {
  const [visit, save] = useToolDraft('cosmos/decouverte/m31', first, isVisit);
  const frame = visit.frame ?? (visit.after ? filmEnd : 0);
  const hasLab = useSavedAndromedaLab();
  function enter(frame: number) {
    save(v => ({ ...v, frame, after: frame === filmEnd, more: true, tried: true }));
  }
  const pane = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(visit.more);
  useEffect(() => {
    if (wasOpen.current !== visit.more) pane.current?.focus();
    wasOpen.current = visit.more;
  }, [visit.more]);
  return <div tabIndex={-1} ref={pane} className="space-y-3">{visit.more ? <>
    <button type="button" className="tap font-semibold text-accent underline"
      onClick={() => save(v => ({ ...v, more: false }))}>Revenir à la première expérience</button>
    <M31Lab />
  </> : <section className="first-look" aria-label="Première expérience">
    <div className="observation-intro">
      <ObservationPhoto subject="m31" />
      <h2 className="text-xl font-semibold">{skyQuestions.m31.label}</h2>
      <p>{firstDiscoveries.m31.context}</p>
    </div>
    <AndromedaFilm initialFrame={frame} resumeLab={hasLab ? enter : undefined}
      onRest={frame => save(v => ({ ...v, frame, after: frame === filmEnd, tried: true }))}
      openLab={(time, frame) => {
        carryAndromedaToLab(time);
        enter(frame);
      }} />
  </section>}</div>;
}

export function AndromedaExperience(props: M31LabProps) {
  const profileId = useFamilyStore(s => s.activeProfileId);
  return props.guided ? <M31Lab {...props} /> : <FreeAndromeda key={profileId} />;
}
