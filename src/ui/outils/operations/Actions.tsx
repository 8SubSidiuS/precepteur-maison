'use client';

/**
 * Les aides de l'enfant, une action principale évidente et au plus `maxChoices` choix secondaires :
 * - « Vérifier » : c'est LUI qui le demande ;
 * - « Montrer la table de 4 » : un petit panneau avec les multiples (la mémoire de travail est fragile) ;
 * - « Annuler » (Ctrl + Z), « Voir la solution » (en deux temps) et « Recommencer » (avec confirmation si long).
 */

import { Eraser, Eye, Grid3x3, Lightbulb, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAgeUi } from '@/ui/age';
import { useAppleKeyboard } from '@/ui/dojo/useAppleKeyboard';
import { Button, Card, Kbd } from '@/ui/kit';
import { ignoreHeldEnter } from '../nombres/parts';

type Pending = 'solution' | 'reset' | null;

export interface TableAid {
  label: string;
  open: boolean;
  onToggle: () => void;
}

export function ActionBar({
  onVerify,
  verifyLabel = 'Vérifier',
  canUndo,
  onUndo,
  solutionLabel = 'Voir la solution',
  solutionAsk,
  onSolution,
  onReset,
  confirmReset,
  table,
  hasSolution = true,
  onDeclined,
}: {
  /** Absent pour la division : chaque étape se valide toute seule. */
  onVerify?: () => void;
  verifyLabel?: string;
  canUndo: boolean;
  onUndo: () => void;
  solutionLabel?: string;
  /** La phrase de la confirmation : « Essaie d'abord la colonne surlignée ». */
  solutionAsk: string;
  onSolution: () => void;
  onReset: () => void;
  /** Le travail est assez long pour demander avant d'effacer. */
  confirmReset: boolean;
  table?: TableAid;
  hasSolution?: boolean;
  /** « Je réessaie » ou « Je garde mon travail » : la question se referme sans rien changer (le focus peut revenir à la grille). */
  onDeclined?: () => void;
}) {
  const { maxChoices } = useAgeUi();
  const apple = useAppleKeyboard();
  const [pending, setPending] = useState<Pending>(null);
  const [more, setMore] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const solutionButton = useRef<HTMLButtonElement>(null);
  const resetButton = useRef<HTMLButtonElement>(null);
  /** La question vient d'être refermée sans rien changer (« Je réessaie », « Je garde mon travail ») : d'où elle venait. */
  const declined = useRef<Exclude<Pending, null> | null>(null);

  // « Je réessaie » rend le focus à la case en cours (`onDeclined`). Quand tout est rempli, il n'y a plus de case en cours : le focus
  // revient alors au bouton qui avait posé la question, comme « Non » le fait pour les autres questions « Sûr ? ».
  useEffect(() => {
    const from = declined.current;
    if (!from || pending !== null) return;
    declined.current = null;
    const active = document.activeElement;
    if (!active || active === document.body) (from === 'solution' ? solutionButton.current : resetButton.current)?.focus();
  });

  // Une question « Sûr ? » (rôle alertdialog) prend le focus à l'ouverture, sur le choix qui ne change rien : au clavier, Entrée
  // ne fait pas perdre de travail et il n'y a pas à chercher la carte avec Tab.
  useEffect(() => {
    if (pending) bar.current?.querySelector<HTMLElement>('[role="alertdialog"] button')?.focus();
  }, [pending]);

  const secondary: Array<{ key: string; node: ReactNode }> = [];
  if (table) {
    secondary.push({
      key: 'table',
      node: (
        <Button variant={table.open ? 'soft' : 'secondary'} icon={<Grid3x3 />} aria-pressed={table.open} onClick={table.onToggle}>
          {table.open ? 'Cacher la table' : table.label}
        </Button>
      ),
    });
  }
  secondary.push({
    key: 'undo',
    node: (
      <Button variant="secondary" icon={<Undo2 />} disabled={!canUndo} onClick={onUndo} hint={apple ? '⌘ + Z' : 'Ctrl + Z'}>
        Annuler
      </Button>
    ),
  });
  if (hasSolution) {
    secondary.push({
      key: 'solution',
      node: (
        <Button ref={solutionButton} variant="ghost" icon={<Eye />} onClick={() => setPending('solution')} onKeyDown={ignoreHeldEnter}>
          {solutionLabel}
        </Button>
      ),
    });
  }
  secondary.push({
    key: 'reset',
    node: (
      <Button
        ref={resetButton}
        variant="ghost"
        icon={<Eraser />}
        onClick={() => {
          if (confirmReset) setPending('reset');
          else onReset();
        }}
      >
        Recommencer
      </Button>
    ),
  });

  const shown = secondary.slice(0, maxChoices);
  const hidden = secondary.slice(maxChoices);

  return (
    <div ref={bar} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {onVerify ? (
          <Button variant="primary" icon={<Lightbulb />} onClick={onVerify}>
            {verifyLabel}
          </Button>
        ) : null}
        {shown.map((item) => (
          <span key={item.key}>{item.node}</span>
        ))}
        {hidden.length > 0 ? (
          <Button variant="ghost" aria-expanded={more} onClick={() => setMore((m) => !m)}>
            {more ? 'Moins d’aides' : 'Autres aides'}
          </Button>
        ) : null}
      </div>
      {more && hidden.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {hidden.map((item) => (
            <span key={item.key}>{item.node}</span>
          ))}
        </div>
      ) : null}

      {pending === 'solution' ? (
        <Card tone="wax" className="space-y-3 p-4" role="alertdialog" aria-label="Voir la solution">
          <p className="font-semibold text-ink">Tu veux vraiment voir la solution ?</p>
          <p className="text-ink">{solutionAsk}</p>
          <p className="text-[0.9rem] text-ink-soft">Si tu regardes la solution, ce calcul ne comptera pas pour ton Permis PC.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              onKeyDown={ignoreHeldEnter}
              onClick={() => {
                declined.current = 'solution';
                setPending(null);
                onDeclined?.();
              }}
            >
              Je réessaie
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setPending(null);
                onSolution();
              }}
            >
              Oui, voir la solution
            </Button>
          </div>
        </Card>
      ) : null}

      {pending === 'reset' ? (
        <Card tone="wax" className="space-y-3 p-4" role="alertdialog" aria-label="Recommencer">
          <p className="font-semibold text-ink">Tout effacer et recommencer ?</p>
          <p className="text-[0.9rem] text-ink-soft">
            Tu pourras revenir en arrière avec « Annuler » ou <Kbd>{apple ? '⌘' : 'Ctrl'}</Kbd> + <Kbd>Z</Kbd>.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              onKeyDown={ignoreHeldEnter}
              onClick={() => {
                declined.current = 'reset';
                setPending(null);
                onDeclined?.();
              }}
            >
              Je garde mon travail
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setPending(null);
                onReset();
              }}
            >
              Oui, recommencer
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
