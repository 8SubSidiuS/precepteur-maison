'use client';

/**
 * La racine d'un dessin du kit et ses dégradés PARTAGÉS.
 *
 * - `Decor` pose l'unique `<svg>` (décoratif : `aria-hidden`, sans texte), un préfixe d'identifiants stable (`useId`) et le
 *   niveau de détail (`data-detail`, lu par `tokens.css`). Jamais de `<svg>` imbriqué.
 * - `Defs` déclare, UNE fois par dessin, les dégradés dont les primitives ont besoin (budget : ≤ 12 par bandeau, ≤ 8 par vignette,
 *   partagés, 10 formes au plus par dégradé). Une primitive qui en veut un le dit dans sa documentation (`Besoin : 'ciel'`).
 * - `Jour`, `Nuit`, `Fin` : un groupe de jour seul (le soleil), de nuit seule (la lune, les étoiles), de détail fin.
 */

import { createContext, useContext, useId, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/ui/cn';
import type { DecorKind, Detail } from './budget';
import { mix, R } from './palette';

interface Contexte {
  /** Préfixe unique des identifiants (dégradés, clips) de ce dessin. */
  uid: string;
  detail: Detail;
}

const Ctx = createContext<Contexte>({ uid: 'il', detail: 'complet' });

/** Le préfixe d'identifiants et le niveau de détail du dessin qui contient l'appelant. */
export const useDecor = (): Contexte => useContext(Ctx);

/** `url(#…)` d'un dégradé partagé du dessin (voir `Defs`). */
export function useDegrade(): (nom: DegradeNom) => string {
  const { uid } = useDecor();
  return (nom) => `url(#${uid}-${nom})`;
}

/** Un identifiant propre au dessin (clip, motif) : `useIdLocal('cadre')` → `il-r1-cadre`. */
export function useIdLocal(nom: string): { id: string; url: string } {
  const { uid } = useDecor();
  return { id: `${uid}-${nom}`, url: `url(#${uid}-${nom})` };
}

export interface DecorProps {
  kind: DecorKind;
  viewBox: string;
  /** `complet` ≥ 90 px, `reduit` 54-90 px, `silhouette` ≤ 44 px (voir `detailPour`). */
  detail?: Detail;
  className?: string;
  style?: CSSProperties;
  preserveAspectRatio?: string;
  /** Taille en pixels quand le dessin n'est pas dimensionné par sa mise en page (Cap : `size`). */
  width?: number | string;
  height?: number | string;
  /** `visible` quand le dessin déborde volontairement de sa boîte (les étincelles de Cap). */
  overflow?: 'visible' | 'hidden';
  /** Attributs de marquage (`data-…`) posés sur le `<svg>` (le nom de l'univers, de l'état…). */
  data?: Record<`data-${string}`, string | undefined>;
  children: ReactNode;
}

export function Decor({ kind, viewBox, detail = 'complet', className, style, preserveAspectRatio, width, height, overflow, data, children }: DecorProps) {
  const brut = useId();
  const uid = `il${brut.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <Ctx.Provider value={{ uid, detail }}>
      <svg
        viewBox={viewBox}
        className={cn('il', className)}
        style={style}
        preserveAspectRatio={preserveAspectRatio}
        width={width}
        height={height}
        overflow={overflow}
        aria-hidden="true"
        focusable="false"
        data-il={kind}
        data-detail={detail}
        {...data}
      >
        {children}
      </svg>
    </Ctx.Provider>
  );
}

/** Ce qui n'existe que le jour (le soleil) : jamais de soleil la nuit. */
export const Jour = ({ children }: { children: ReactNode }) => <g className="il-j">{children}</g>;
/** Ce qui n'existe que la nuit (la lune, les étoiles, les fenêtres allumées). */
export const Nuit = ({ children }: { children: ReactNode }) => <g className="il-n">{children}</g>;
/** Un détail fin (étoiles, crêtes, moustaches, poils) : masqué dès le niveau `reduit` et au palier 6-8 ans. */
export const Fin = ({ children, niveau = 1 }: { children: ReactNode; niveau?: 1 | 2 }) => <g className={niveau === 2 ? 'il-fin2' : 'il-fin'}>{children}</g>;

export type DegradeNom = 'ciel' | 'mer' | 'halo' | 'mur' | 'rouge' | 'lueur' | 'faisceau' | 'voile' | 'pierre' | 'herbe';

const Stops = ({ liste }: { liste: ReadonlyArray<readonly [number, string, number?]> }) => (
  <>
    {liste.map(([offset, couleur, alpha]) => (
      <stop key={offset} offset={offset} stopColor={couleur} stopOpacity={alpha} />
    ))}
  </>
);

/**
 * Les dégradés partagés d'un dessin : `<Defs noms={['ciel', 'mer', 'halo']} />`, une fois, avant les formes. Tous sont faits
 * de rôles (jour et nuit par `tokens.css`) ; seuls `halo`, `lueur` et `faisceau` portent de la transparence (des lavis).
 */
export function Defs({ noms, clips }: { noms: readonly DegradeNom[]; clips?: ReactNode }) {
  const { uid } = useDecor();
  const a = (nom: DegradeNom) => `${uid}-${nom}`;
  return (
    <defs>
      {noms.includes('ciel') && (
        <linearGradient id={a('ciel')} x1="0" y1="0" x2="0" y2="1">
          <Stops liste={[[0, R.cielZenith], [0.46, mix(R.cielHaut, 62, R.cielBas)], [0.86, R.cielBas], [1, R.horizon]]} />
        </linearGradient>
      )}
      {noms.includes('mer') && (
        <linearGradient id={a('mer')} x1="0" y1="0" x2="0" y2="1">
          <Stops liste={[[0, R.mer1], [0.3, R.mer2], [1, R.mer3]]} />
        </linearGradient>
      )}
      {noms.includes('halo') && (
        <radialGradient id={a('halo')} cx="50%" cy="50%" r="50%">
          <Stops liste={[[0, R.lueur, 0.95], [0.2, R.lumiere, 0.5], [1, R.lumiere, 0]]} />
        </radialGradient>
      )}
      {noms.includes('lueur') && (
        <radialGradient id={a('lueur')} cx="50%" cy="50%" r="50%">
          <Stops liste={[[0, R.lueur, 0.95], [0.35, R.lumiere, 0.45], [1, R.lumiere, 0]]} />
        </radialGradient>
      )}
      {noms.includes('faisceau') && (
        <linearGradient id={a('faisceau')} x1="0" y1="0" x2="1" y2="0">
          <Stops liste={[[0, R.lueur, 0], [0.5, R.lueur, 0.62], [1, R.lueur, 0]]} />
        </linearGradient>
      )}
      {noms.includes('mur') && (
        <linearGradient id={a('mur')} x1="0" y1="0" x2="1" y2="0">
          <Stops liste={[[0, R.lueur], [0.22, R.mur], [0.62, R.murMi], [1, R.murOmbre]]} />
        </linearGradient>
      )}
      {noms.includes('rouge') && (
        <linearGradient id={a('rouge')} x1="0" y1="0" x2="1" y2="0">
          <Stops liste={[[0, R.rougeClair], [0.3, R.rouge], [1, R.rougeOmbre]]} />
        </linearGradient>
      )}
      {noms.includes('voile') && (
        <linearGradient id={a('voile')} x1="0" y1="0" x2="1" y2="0">
          <Stops liste={[[0, R.accClair], [0.55, R.acc], [1, R.accOmbre]]} />
        </linearGradient>
      )}
      {noms.includes('pierre') && (
        <linearGradient id={a('pierre')} x1="0" y1="0" x2="1" y2="0">
          <Stops liste={[[0, R.pierreClair], [0.5, R.pierre], [1, R.pierreOmbre]]} />
        </linearGradient>
      )}
      {noms.includes('herbe') && (
        <linearGradient id={a('herbe')} x1="0" y1="0" x2="0" y2="1">
          <Stops liste={[[0, mix(R.vert, 60, R.terre)], [1, R.vertOmbre]]} />
        </linearGradient>
      )}
      {clips}
    </defs>
  );
}
