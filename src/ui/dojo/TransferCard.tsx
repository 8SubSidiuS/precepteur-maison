'use client';

import { Sparkles } from 'lucide-react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { ButtonLink, Card, Chip, Kbd } from '@/ui/kit';
import { appleKeys, splitReminder } from './curriculum';
import { useAppleKeyboard } from './useAppleKeyboard';
import { useDojoProgress } from './useDojoProgress';

/**
 * Le transfert vers les devoirs : quand la soirée s'y prête (consigne facile, énergie là),
 * un super-pouvoir du permis peut servir. Visible seulement pour la décision « défi actif » ;
 * dans les autres cas, le permis reste une affaire de jeu, sans rien imposer.
 */
export function TransferCard() {
  const decision = usePrecepteurStore((s) => s.dojoTransferDecision);
  const progress = useDojoProgress();
  const apple = useAppleKeyboard();
  if (decision.transferPolicy !== 'ACTIVE_CARABINER_CHALLENGE' || !decision.activeReminderOrChallenge) return null;

  // Le rappel parle d'un raccourci déjà appris (F et J au niveau 2, Ctrl + flèche au niveau 3) : tant que ce niveau
  // n'est pas ouvert, il n'y a rien à rappeler, et le bouton mènerait à une compétence encore fermée. On regarde les niveaux
  // réellement ouverts (ceux que la carte laisse jouer), pas le plus haut : le niveau 4 s'ouvre par la boîte à outils
  // sans que les niveaux 2 et 3 le soient.
  const open = new Set(progress.levels.filter((level) => level.unlocked).map((level) => level.level));
  const practice = open.has(3) ? 'dojo-3-1' : open.has(2) ? 'dojo-2-1' : null;
  if (!practice) return null;

  const parts = splitReminder(decision.activeReminderOrChallenge);

  return (
    <Card tone="wax" className="flex flex-wrap items-center gap-4">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-raised text-ink shadow-soft" aria-hidden="true">
        <Sparkles className="size-6" />
      </span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <Chip tone="plain" className="bg-raised/70">
          Pour tes devoirs
        </Chip>
        <p className="reading text-ink">
          <strong className="font-semibold">Astuce clavier pour aller plus vite ce soir (sans obligation) :</strong>{' '}
          {parts.map((part, i) => (part.kind === 'key' ? <Kbd key={i}>{apple ? appleKeys(part.value) : part.value}</Kbd> : <span key={i}>{part.value}</span>))}
        </p>
      </div>
      <ButtonLink href={`/dojo/${practice}`} variant="secondary">
        S’entraîner une minute
      </ButtonLink>
    </Card>
  );
}
