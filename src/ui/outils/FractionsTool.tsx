'use client';

/**
 * Fractions — colorier des parts d'une bande ou d'un disque (la fraction s'écrit toute seule et se lit), comparer deux
 * fractions sur des bandes alignées, voir des fractions égales (« couper chaque part en 2 »), prendre une fraction d'une
 * quantité (3/4 de 20) et placer une fraction sur une demi-droite graduée. Elle choisit toujours ses propres nombres ; l'outil montre, il ne fait pas à sa place.
 */

import { Equal, PaintBucket, PieChart, Scale, Spline } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { useAgeUi } from '@/ui/age';
import { Segmented } from '@/ui/kit';
import { ColorTab } from './fractions/ColorTab';
import { CompareTab } from './fractions/CompareTab';
import { EqualTab } from './fractions/EqualTab';
import { FractionLineTab } from './fractions/LineTab';
import { QuantityTab } from './fractions/QuantityTab';
import { useToolDraft } from './useToolDraft';

type Mode = 'colorier' | 'comparer' | 'egales' | 'quantite' | 'droite';
const MODES: Mode[] = ['colorier', 'comparer', 'egales', 'quantite', 'droite'];
const isMode = (v: unknown): v is Mode => typeof v === 'string' && (MODES as string[]).includes(v);

const LABELS: Record<Mode, { label: string; icon: ReactNode }> = {
  colorier: { label: 'Colorier', icon: <PaintBucket /> },
  comparer: { label: 'Comparer', icon: <Scale /> },
  egales: { label: 'Fractions égales', icon: <Equal /> },
  quantite: { label: 'D’une quantité', icon: <PieChart /> },
  droite: { label: 'Sur la droite', icon: <Spline /> },
};

export function FractionsTool() {
  const { maxChoices } = useAgeUi();
  const [mode, setMode] = useToolDraft<Mode>('fractions/vue', 'colorier', isMode);
  const root = useRef<HTMLDivElement>(null);

  // Uniquement au choix d'une activité. Garder l'onglet au clavier et ménager une
  // place pour l'indice, sans déplacer la cible à chaque essai ni à la reprise.
  function choose(next: Mode) {
    setMode(next);
    requestAnimationFrame(() => {
      const area = root.current;
      const task = area?.querySelector('[data-fraction-task]');
      if (!area || !task || area.closest('[inert]')) return;
      const style = getComputedStyle(document.documentElement);
      const bottom = (window.visualViewport?.height ?? window.innerHeight)
        - (parseFloat(style.getPropertyValue('--chrome-bottom')) || 0);
      const end = task.getBoundingClientRect().bottom + 5 * parseFloat(style.fontSize);
      if (end <= bottom) return;
      const tab = area.querySelector('.atelier-modes [aria-checked="true"]');
      const top = parseFloat(style.getPropertyValue('--chrome-top')) || 0;
      // Sur un très petit écran avec le texte agrandi, cadrer dès les réglages.
      // Au clavier, le choix actif reste visible pour continuer avec les flèches.
      const settings = area.querySelector('.fraction-activite > .fraction-reglages');
      const compact = tab && !tab.matches(':focus-visible') && end - tab.getBoundingClientRect().top > bottom - top;
      const start = compact && settings ? settings : tab;
      start?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    });
  }

  // Les plus jeunes ont peu de choix à la fois : la droite graduée vient après, mais reste accessible si elle y était.
  const visible = maxChoices > 3 ? [...MODES] : MODES.slice(0, 3);
  if (!visible.includes(mode)) visible.push(mode);

  return (
    <div ref={root} data-tool-practice={mode === 'colorier' ? undefined : ''} className="space-y-5">
      <Segmented<Mode>
        className="atelier-modes"
        label="Choisis une activité"
        value={mode}
        onChange={choose}
        options={visible.map((m) => ({ value: m, label: LABELS[m].label, icon: LABELS[m].icon }))}
      />
      {mode === 'colorier' ? <ColorTab /> : mode === 'comparer' ? <CompareTab /> : mode === 'egales' ? <EqualTab /> : mode === 'quantite' ? <QuantityTab /> : <FractionLineTab />}
    </div>
  );
}
