'use client';

/**
 * Fin de la rencontre : un petit récap (ce que l'enfant a choisi), la transparence envers
 * l'enfant sur l'espace parents (ICO standard 11), et UN gros bouton pour ouvrir « Ma Base ».
 * Les enregistrements finaux sont faits par le parent de l'écran (`onFinish`).
 */

import { ArrowRight, Eye } from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useByAge } from '@/ui/age';
import { Card, Celebrate, Chip } from '@/ui/kit';
import { StepScreen } from './MeetingFrame';
import { themeLabel } from './ThemePicker';
import { parureLabel, useNomParure } from './useParure';
import type { NavProps } from './StepsCompanion';

export function FinishStep({
  back,
  onFinish,
  finishing,
}: Pick<NavProps, 'back'> & { onFinish: () => void; finishing: boolean }) {
  const byAge = useByAge();
  const parure = useNomParure();
  const childName = useProfileStore((s) => s.childName);
  const companion = useProfileStore((s) => s.companion);
  const colorMode = useProfileStore((s) => s.colorMode);
  const passions = usePrecepteurStore((s) => s.passions);
  const [celebrate, setCelebrate] = useState(false);

  // On attend la fin de l'animation d'entrée de l'écran avant de célébrer (un élément `fixed`
  // se repositionne mal à l'intérieur d'un parent en cours de transformation).
  useEffect(() => {
    const id = window.setTimeout(() => setCelebrate(true), 450);
    return () => window.clearTimeout(id);
  }, []);

  const speech = byAge({
    explorateur: 'Voilà, on se connaît ! Tu pourras tout changer dans « Mon espace ».',
    aventurier: 'Voilà, on se connaît. Tu pourras tout changer quand tu veux dans « Mon espace ».',
    pilote: 'C’est réglé. Tout se modifie dans « Mon espace ».',
  });

  return (
    <StepScreen
      title={childName ? `C’est parti, ${childName} !` : 'C’est parti !'}
      speech={speech}
      speechText={speech}
      mood="fier"
      companionSize={110}
      primary={{
        label: 'Aller à l’accueil',
        iconRight: <ArrowRight />,
        onClick: onFinish,
        disabled: finishing,
        sound: 'whoosh',
      }}
      onBack={finishing ? undefined : back}
    >
      <ul className="flex flex-wrap gap-2" aria-label="Ce que tu as choisi">
        {companion.visible ? (
          <li className="max-w-full">
            <Chip tone="accent" className="whitespace-normal leading-snug [overflow-wrap:anywhere]">
              Ton coéquipier : {companion.name} · {parureLabel(parure, companion.accent)}
            </Chip>
          </li>
        ) : null}
        {/* « 0 passion » n'est pas un choix : sans passion, la pastille ne s'affiche pas. */}
        {passions.length ? (
          <li>
            <Chip tone="plain">
              {passions.length} passion{passions.length > 1 ? 's' : ''}
            </Chip>
          </li>
        ) : null}
        <li>
          <Chip tone="plain">Couleur du fond : {themeLabel(colorMode)}</Chip>
        </li>
      </ul>

      <Card tone="sea" className="flex gap-3">
        <Eye className="mt-0.5 size-5 shrink-0 text-cap" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold text-ink">Tes parents ont un espace à eux</p>
          <p className="text-[0.92rem] text-ink-soft">
            Ils voient tes devoirs terminés et les aides que tu as utilisées. Tu peux lire la liste complète, quand
            tu veux, dans « Mon espace ».
          </p>
        </div>
      </Card>

      <Celebrate show={celebrate} message="Rencontre terminée !" position="haut" onDone={() => setCelebrate(false)} />
    </StepScreen>
  );
}
