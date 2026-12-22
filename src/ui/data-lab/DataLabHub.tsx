'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createInitialDataLabDraft, DATA_LAB_ACTIVITY_ID } from '@/engines/data-lab';
import { createDataLabProject, type ProjectDraft } from '@/stores/projects';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { Button, ButtonLink, PageHeader } from '@/ui/kit';
import { useProjects } from '@/ui/programming/useProjects';
import { errorMessage } from '@/shared/errorMessage';

export const DATA_LAB_PATH = '/hors-piste/studio/donnees';
export function initialLabProjectDraft(entry: 'studio' | 'dojo' = 'studio'): ProjectDraft {
  return { program: null, scene: null, dataLab: createInitialDataLabDraft(), phase: 'examples', entrySource: entry,
    brief: { destination: 'Trier des colis inventés entre deux quais', constraint: 'Garder des colis pour le test', success: '' },
    prediction: '', explanation: '', aids: [], nextAction: 'Choisir un quai pour chaque colis', selectedBlockId: null, echo: null };
}
export function DataLabHub() {
  const router = useRouter(), search = useSearchParams();
  const { owner, projects, loading, error } = useProjects();
  const [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { setBusy(false); setNote(''); }, [owner]);
  const active = () => alive.current && useFamilyStore.getState().activeProfileId === owner;
  const entry = search.get('entry') === 'dojo' ? 'dojo' : 'studio';
  return <div className="space-y-6">
    <ButtonLink href={entry === 'dojo' ? '/dojo' : '/hors-piste/studio#studio-projet-donnees'} variant="ghost">Retour au {entry === 'dojo' ? 'Permis PC' : 'Studio'}</ButtonLink>
    <PageHeader title="Trier des colis" lead="Montre à la machine comment choisir un quai." />
    <section className="max-w-3xl space-y-4 rounded-card border-2 border-line bg-raised p-6">
      <p className="text-sm text-ink-soft">Atelier nouveau, encore à l’essai. Tu peux le faire seul ou avec un adulte.</p>
      <h2 className="font-display text-2xl">À quel quai va ce colis ?</h2>
      <p>Dans ce port imaginaire, un colis de <strong>5 cm ou moins</strong> va au <strong>Quai A</strong>. Au-delà de 5 cm, il va au <strong>Quai B</strong>. La masse en grammes ne change pas le quai.</p>
      <details className="child-options">
        <summary>Comment la machine apprend-elle ?</summary>
        <ol className="list-decimal space-y-2 pl-6">
          <li>Montre-lui des colis déjà triés. Ce sont tes exemples.</li>
          <li>Pour un nouveau colis, elle cherche l’exemple qui lui ressemble le plus. Tu peux aussi lui demander d’en regarder trois.</li>
          <li>Vérifie son choix avec la règle des 5 cm.</li>
        </ol>
      </details>
      <Button variant="primary" disabled={!owner || busy || loading || Boolean(error)} onClick={() => {
        if (!owner) return;
        setBusy(true); setNote('');
        void createDataLabProject(owner, { title: 'Le laboratoire des colis', activityId: DATA_LAB_ACTIVITY_ID, contentVersion: '1', draft: initialLabProjectDraft(entry) }).then(project => {
          if (active()) router.push(`${DATA_LAB_PATH}/${project.id}`);
        }).catch(e => { if (active()) { setNote(errorMessage(e, 'Ton atelier n’a pas pu être enregistré. Réessaie.')); setBusy(false); } });
      }}>Ouvrir mon laboratoire</Button>
    </section>
    <p className="text-sm text-ink-soft">Les colis sont inventés. Le calcul reste sur cet appareil.</p>
    <details className="child-options">
      <summary>Comment garder mon travail ?</summary>
      <p>Quand la page est chargée, tu peux jouer sans Internet. Ton travail est seulement sur cet appareil. Pour ne pas le perdre, ou pour l’ouvrir ailleurs, ouvre ton laboratoire et télécharge une copie.</p>
    </details>
    {(error || note) && <p role="alert">{error || note}</p>}
    {projects.some(p => p.kind === 'data-lab') && <section className="space-y-3"><h2 className="font-display text-xl">Mes laboratoires à reprendre</h2><ul className="space-y-2">{projects.filter(p => p.kind === 'data-lab').map(p => <li key={p.id}><ButtonLink href={`${DATA_LAB_PATH}/${p.id}`}>Reprendre {p.title}</ButtonLink></li>)}</ul></section>}
    <ButtonLink href="/moi/projets" variant="ghost">Tous mes projets</ButtonLink>
  </div>;
}
