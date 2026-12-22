'use client';

import { ClipboardCopy } from 'lucide-react';
import { useState } from 'react';
import { useIsDemoProfile } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { Button, Segmented } from '@/ui/kit';
import { Callout, LiveNote, Section, useLiveMessage } from '../blocks';
import { de } from '@/ui/text';

type Scope = 'ALL' | 'MAISON' | 'COLLEGE';
type Gesture = { id: string; scope: 'MAISON' | 'COLLEGE'; tag: string; title: string; text: (name: string) => string };

const GESTURES: Gesture[] = [
  {
    id: 'g1',
    scope: 'COLLEGE',
    tag: 'Collège',
    title: 'Geste 1 · Deux demandes dans une consigne',
    text: (name) =>
      `Serait-il possible d’autoriser ${name} à tracer un trait entre les deux parties d’une consigne, et à utiliser deux surligneurs sur ses feuilles de contrôle ?`,
  },
  {
    id: 'g2',
    scope: 'COLLEGE',
    tag: 'Collège',
    title: 'Geste 2 · Manque de temps à l’écrit',
    text: () =>
      'Serait-il possible de noter le contrôle sur les exercices que l’élève a eu le temps de faire ? Et, pour un long devoir à la maison, d’accepter des réponses tapées à l’ordinateur, puis imprimées et collées dans le cahier ?',
  },
  {
    id: 'g3',
    scope: 'MAISON',
    tag: 'Maison et classe',
    title: 'Geste 3 · Le démarrage',
    text: () =>
      'Serait-il possible d’approuver d’un signe de tête la première ligne écrite au brouillon ? Et, en français, de faire trouver le verbe à l’oral en changeant le temps de la phrase (« Demain… ») ?',
  },
];

/**
 * Module 4 : la fiche à transmettre au professeur principal, copiable en un clic.
 * Tant qu’aucune découverte n’est confirmée (nouveau profil), les gestes sont présentés comme un point
 * de départ courant, jamais comme un constat sur l’enfant.
 */
export function BridgeSheetSection() {
  const typedName = useProfileStore((s) => s.childName).trim();
  const childName = typedName || 'votre enfant';
  const personal = useIsDemoProfile();
  const [scope, setScope] = useState<Scope>('ALL');
  const note = useLiveMessage();

  const visible = GESTURES.filter((g) => scope === 'ALL' || g.scope === scope);

  const copy = async () => {
    // Le texte copié est lu par un tiers (le professeur principal) : « votre enfant » n'a de sens que pour le parent qui le lit ici.
    const forTeacher = typedName || 'l’élève';
    const lines = visible.map((g) => `- [${g.tag}] ${g.title} : ${g.text(forTeacher)}`);
    // Jointe à un dossier, la fiche passerait pour un constat sur l’enfant : elle dit elle-même ce qu’elle est.
    const origin = `Idées générales, à adapter avec vous. Elles ne viennent pas d’une évaluation ${typedName ? de(typedName) : 'de l’élève'}.`;
    const text = `Fiche pour le professeur${typedName ? ` (${typedName})` : ''}\n${origin}\n${lines.join('\n')}`;
    try {
      await navigator.clipboard.writeText(text);
      note.say('Fiche copiée : vous pouvez la coller dans Pronote, un mail ou un document.');
    } catch {
      note.say('La copie automatique n’est pas possible ici : sélectionnez le texte ci-dessus, puis copiez-le.', 'trouble');
    }
  };

  return (
    <Section
      id="passerelle"
      title="Fiche pour le professeur"
      lead={
        personal
          ? 'Trois demandes simples, données en exemple. Un parent peut donner cette fiche au professeur, ou la joindre à une demande de PAP (plan d’accompagnement personnalisé).'
          : 'Trois demandes simples. Donnez cette fiche au professeur, ou joignez-la à une demande de PAP (plan d’accompagnement personnalisé). Elle dit que ce sont des idées générales, et ne contient aucun résultat.'
      }
    >
      {personal ? null : (
        <Callout title="Des gestes utiles à beaucoup d’enfants">
          <p>
            Ces gestes aident souvent les enfants qui se fatiguent vite à écrire. Ils sont les mêmes pour tous : Précepteur ne les a
            pas déduits des soirées {de(childName)}.
          </p>
        </Callout>
      )}
      <Segmented<Scope>
        label="Gestes à inclure"
        value={scope}
        onChange={(next) => {
          setScope(next);
          note.clear();
        }}
        options={[
          { value: 'ALL', label: 'Tous' },
          { value: 'MAISON', label: 'Maison' },
          { value: 'COLLEGE', label: 'Collège' },
        ]}
      />
      <ul className="space-y-2.5">
        {visible.map((gesture) => (
          <li key={gesture.id} className="rounded-card border border-line/70 bg-raised p-3.5">
            <p className="text-[0.78rem] font-semibold uppercase tracking-[0.1em] text-ink-soft">{gesture.tag}</p>
            <p className="mt-0.5 text-[0.92rem] font-semibold text-ink">{gesture.title}</p>
            <p className="mt-1 text-[0.88rem] text-ink-soft">{gesture.text(childName)}</p>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" icon={<ClipboardCopy />} onClick={copy}>
          Copier la fiche
        </Button>
        <LiveNote message={note.message} />
      </div>
    </Section>
  );
}
