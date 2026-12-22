'use client';

import { NotebookPen, PartyPopper, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { Section } from '../blocks';
import { useChildLabel } from '@/ui/childLabel';
import { que } from '@/ui/text';

/**
 * Avant la première étape travaillée sur cet appareil, la Vue d’ensemble alignait trois cartes vides (« Résumé de la semaine »,
 * « Signaux de ce soir », « Moment fierté »), chacune avec son explication et son cadre « rien encore » : plus de deux écrans de
 * téléphone sans une donnée. Elles se rangent ici, en une liste de ce qui viendra ; chacune reprend sa place dès qu’elle a quelque
 * chose de vrai à montrer.
 */
export function FirstEveningsCard({ withPrideMoment }: { withPrideMoment: boolean }) {
  const childName = useChildLabel();
  return (
    <Section
      title="Après les premières séances"
      lead="Ces parties se rempliront dès les premières étapes de travail faites sur cet appareil."
    >
      <ul className="divide-y divide-line/60 rounded-card border border-line/70 bg-raised">
        <Upcoming icon={<NotebookPen />} title="Résumé de la semaine">
          Ce {que(childName)} a fait ces 7&nbsp;derniers jours, sans note ni classement.
        </Upcoming>
        <Upcoming icon={<Sparkles />} title="Ce qui change ce soir">
          Comment l’écran s’adapte à la soirée, et pourquoi. Ce n’est pas une évaluation.
        </Upcoming>
        {withPrideMoment ? (
          <Upcoming icon={<PartyPopper />} title="Moment fierté">
            Dès qu’un devoir est prêt, une devinette de 60&nbsp;secondes {que(childName)} pourra vous poser après le travail.
          </Upcoming>
        ) : null}
      </ul>
    </Section>
  );
}

function Upcoming({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3 px-3.5 py-3">
      <span aria-hidden="true" className="mt-0.5 shrink-0 text-ink-soft [&>svg]:size-[1.15rem]">
        {icon}
      </span>
      <p className="min-w-0 text-[0.9rem] text-ink-soft">
        <span className="font-semibold text-ink">{title}</span> · {children}
      </p>
    </li>
  );
}
