import type { CSSProperties } from 'react';
import { Decor, Fanion, R, voile } from '../atelier';
import type { PlinthState } from './progress';

export type EtatMedaillon = PlinthState;
export type NiveauMedaillon = 1 | 2 | 3 | 4 | 5;

/** Point d'appui de Cap sur le quai de chaque peinture, en % du cadre commun de 150 × 100. */
export const ILES_PERMIS = {
  1: { objet: 'pointeur', quai: [71, 68] },
  2: { objet: 'clavier', quai: [23, 72] },
  3: { objet: 'eclair', quai: [83, 77] },
  4: { objet: 'regle', quai: [21, 81] },
  5: { objet: 'classeur', quai: [80, 70] },
} as const;

export function LevelMedal({ level, state, color, className }: {
  level: NiveauMedaillon;
  state: EtatMedaillon;
  color: string;
  className?: string;
}) {
  const { objet } = ILES_PERMIS[level];
  const aVenir = state === 'next' || state === 'far';
  const rivage = 'M3 79 C18 104 122 105 147 77';
  return (
    <Decor kind="objet" viewBox="0 0 150 100" overflow="visible" className={className}
      style={{ '--il-mat': color } as CSSProperties}
      data={{ 'data-medaille-niveau': String(level), 'data-etat': state }}>
      <g data-embleme={objet}>
        <image href={`/illustrations/gouache-v1/permis-${objet}.webp`} width="150" height="100" className="il-j" />
        <image href={`/illustrations/gouache-v1/permis-${objet}-nuit.webp`} width="150" height="100" className="il-n" />
      </g>
      {state === 'current' && <path d={rivage} fill="none" stroke={R.lisere} strokeWidth={4} strokeLinecap="round" />}
      <path d={rivage} fill="none" stroke={aVenir ? voile(R.mat, state === 'far' ? 0.68 : 0.5) : state === 'current' ? R.acc : state === 'done' ? R.vert : R.mat}
        strokeWidth={aVenir ? 1.6 : 2} strokeDasharray={aVenir ? '2 6' : undefined} strokeLinecap="round" />
      {state === 'done' && <g transform="translate(117 57)"><Fanion gabarit="petit" haut={23} large={15} flottement={1.6} /></g>}
    </Decor>
  );
}
