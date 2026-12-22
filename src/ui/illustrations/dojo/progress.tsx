/**
 * Les pièces de la carte du Permis PC : le socle d'île sous chaque niveau et la couleur de chaque niveau.
 * Les états se lisent par la FORME autant que par la couleur (R10) :
 * - terminé : île nette, verte (la coche est dans le médaillon) ;
 * - en cours : île nette à la teinte du niveau, entourée d'un anneau de l'accent cerné de clair (R5) ;
 * - ouvert : île nette, à la teinte du niveau ;
 * - prochaine destination ou plus loin : l'île est dans la brume (plus pâle, rivage en pointillés), jamais un échec.
 *
 * Type `objet` : une île, au plus 60 éléments (ici une douzaine). La colline est celle de toutes les îles de la zone (`IleSocle`).
 */

import type { CSSProperties } from 'react';
import { Decor, IleSocle, R } from '../atelier';

export type PlinthState = 'done' | 'current' | 'open' | 'next' | 'far';

/** Le jeton de teinte d'un niveau (`levelTone` : cap, kelp, lilac, wax, buoy), prêt pour `fill` ou `color-mix`. */
export function toneColor(tone: 'cap' | 'kelp' | 'lilac' | 'wax' | 'buoy'): string {
  return `var(--c-${tone})`;
}

/** Le socle d'une île de niveau : la boîte de 128 × 48 montre l'eau, la plage et le bas de la colline. */
export function LevelPlinth({
  state,
  color,
  className,
}: {
  state: PlinthState;
  /** Le jeton de teinte du niveau. */
  color: string;
  className?: string;
}) {
  const brume = state === 'next' ? 0.5 : state === 'far' ? 0.68 : 0;
  // La teinte du niveau est posée par le cadre (`--il-mat`) ; un niveau terminé est vert (le rôle `R.vert`, qui suit le thème).
  const style = state === 'done' ? undefined : ({ '--il-mat': color } as CSSProperties);
  return (
    <Decor kind="objet" viewBox="-4 50 128 48" className={className} style={style} data={{ 'data-plinth': state }}>
      <IleSocle couleur={state === 'done' ? R.vert : R.mat} brume={brume} />
      {state === 'current' ? (
        <g>
          <ellipse cx={60} cy={77} rx={58} ry={18.4} fill="none" stroke={R.lisere} strokeWidth={3.6} />
          <ellipse cx={60} cy={77} rx={58} ry={18.4} fill="none" stroke={R.acc} strokeWidth={1.8} />
        </g>
      ) : null}
    </Decor>
  );
}
