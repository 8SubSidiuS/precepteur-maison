'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { HARDWARE_ACTIVITIES, type HardwareProgram } from '@/engines/hardware';
import { createHardwareProject, createInitialHardwareDraft, type ProjectDraft } from '@/stores/projects';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { Button, ButtonLink, PageHeader } from '@/ui/kit';
import { useProjects } from '@/ui/programming/useProjects';
import { errorMessage } from '@/shared/errorMessage';

export const HARDWARE_PATH = '/hors-piste/studio/microbit';
export function initialHardwareProjectDraft(program: HardwareProgram, entry: 'dojo' | 'studio' = 'studio'): ProjectDraft {
  return { program: null, scene: null, hardware: createInitialHardwareDraft(program), phase: 'build', entrySource: entry,
    brief: { destination: 'Un affichage lumineux sur micro:bit V2', constraint: 'Utiliser seulement ce qui est déjà sur la carte', success: '' },
    prediction: '', explanation: '', aids: [], nextAction: 'Préparer puis simuler mon programme', selectedBlockId: null, echo: null };
}
export function HardwareHub() {
  const router = useRouter(), search = useSearchParams();
  const { owner, projects, loading, error } = useProjects();
  const [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { setBusy(false); setNote(''); }, [owner]);
  const active = () => alive.current && useFamilyStore.getState().activeProfileId === owner;
  const entry = search.get('entry') === 'dojo' ? 'dojo' : 'studio';
  return <div className="space-y-6">
    <ButtonLink href={entry === 'dojo' ? '/dojo' : '/hors-piste/studio#studio-projet-microbit'} variant="ghost">Retour au {entry === 'dojo' ? 'Permis PC' : 'Studio'}</ButtonLink>
    <PageHeader title="Les lumières de micro:bit" lead="micro:bit est une petite carte électronique avec 25 lumières. Choisis un dessin et teste-le ici, à l’écran. Tu peux commencer sans carte." />
    <details className="child-options">
      <summary>Essayer sur une vraie carte avec un adulte</summary>
      <p>Il te faut une carte micro:bit V2 et un câble USB qui transporte les données : certains câbles servent seulement à charger. Il te faut aussi un ordinateur Windows avec Chrome ou Edge. Tu enverras ton dessin avec MakeCode, un site de Microsoft.</p>
    </details>
    <div className="studio-scenes grid gap-4 lg:grid-cols-3">{HARDWARE_ACTIVITIES.map(activity => <section className="flex flex-col gap-3 rounded-card border-2 border-line bg-raised p-5" key={activity.id}><h2 className="font-display text-xl">{activity.title}</h2><p>{activity.instruction}</p><Button className="mt-auto" disabled={!owner || loading || busy || Boolean(error)} onClick={() => {
      if (!owner) return; setBusy(true); setNote('');
      void createHardwareProject(owner, { title: activity.title, activityId: activity.id, contentVersion: activity.contentVersion, draft: initialHardwareProjectDraft(activity.program, entry) }).then(project => { if (active()) router.push(`${HARDWARE_PATH}/${project.id}`); }).catch(e => { if (active()) { setBusy(false); setNote(errorMessage(e, 'Ton projet n’a pas pu être créé. Réessaie.')); } });
    }}>Commencer : {activity.title}</Button></section>)}</div>
    {(error || note) && <p role="alert">{error || note}</p>}
    {projects.some(p => p.kind === 'hardware') && <section className="space-y-3"><h2 className="font-display text-xl">Mes ateliers à reprendre</h2><ul className="space-y-2">{projects.filter(p => p.kind === 'hardware').map(p => <li key={p.id}><ButtonLink href={`${HARDWARE_PATH}/${p.id}`}>Reprendre {p.title}</ButtonLink></li>)}</ul></section>}
    <p className="text-sm text-ink-soft">Tu peux utiliser les 25 lumières, les boutons et le capteur de lumière, qui mesure s’il fait clair ou sombre. Tu ne peux pas brancher de moteur.</p>
    <p className="text-sm text-ink-soft">Tes ateliers sont seulement sur cet appareil. Pour ne pas en perdre un, ou pour l’ouvrir ailleurs, ouvre-le et télécharge une copie.</p>
    <ButtonLink href="/moi/projets" variant="ghost">Tous mes projets</ButtonLink>
  </div>;
}
