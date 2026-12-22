/**
 * Briques communes aux trois allures de Cap : le groupe animable (`Part`), les nuances du pelage naturel, les membres, les
 * oreilles, le galet porte-bonheur, le carnet de bord et les petits signes (étoile, « z », ondes d'écoute, ligne de vague).
 * Les pièces peintes partagent la lumière du décor, dans un dessin de 120 × 120 unités.
 */

import { PiecePeinte } from './PiecePeinte';
import { EtudePeinte } from '@/ui/illustrations/atelier/Peinture';
import { motion, useTransform } from 'framer-motion';
import { createContext, useContext, type ReactNode } from 'react';
import type { GamePose } from './games';
import { bords, darken, ellipse, Fin, lighten, lisse, mix, PELAGE, pointsEllipse, R } from '@/ui/illustrations/atelier';
import type { CapChannel, CapValues } from './motionValues';

type StyleKey = 'x' | 'y' | 'rotate' | 'scale' | 'scaleX' | 'scaleY' | 'opacity';
export const StillGamePose = createContext<GamePose | null>(null);

/**
 * Un groupe qui peut bouger. Avec des `values`, c'est un `<motion.g>` dont seules la transformation et
 * l'opacité sont pilotées, autour du point `at` (en unités du dessin). Sans `values` (image fixe), c'est un
 * simple `<g>` : aucun style, aucune animation. Un `<g data-part>` n'est jamais dans un groupe filtré, masqué ou
 * découpé à l'état fixe (budget, A-2) : les ombres du pelage sont découpées par des groupes FRÈRES des parties.
 */
export function Part({
  v,
  map,
  at = [60, 60],
  name,
  children,
}: {
  v: CapValues | null;
  map: Partial<Record<StyleKey, CapChannel>>;
  at?: readonly [number, number];
  name?: string;
  children: ReactNode;
}) {
  const pose = useContext(StillGamePose);
  if (!v) {
    if (!pose) return <g data-part={name}>{children}</g>;
    const fixed: Partial<Record<StyleKey, number>> = {};
    for (const [key, channel] of Object.entries(map) as [StyleKey, CapChannel][]) {
      if (pose[channel] !== undefined) fixed[key] = pose[channel];
    }
    const transform = Object.keys(fixed).length
      ? `translate(${fixed.x ?? 0} ${fixed.y ?? 0}) translate(${at[0]} ${at[1]}) rotate(${fixed.rotate ?? 0}) scale(${fixed.scaleX ?? fixed.scale ?? 1} ${fixed.scaleY ?? fixed.scale ?? 1}) translate(${-at[0]} ${-at[1]})`
      : undefined;
    return <g data-part={name} transform={transform} opacity={fixed.opacity}>{children}</g>;
  }
  const style: Record<string, unknown> = {
    transformBox: 'view-box',
    originX: `${at[0]}px`,
    originY: `${at[1]}px`,
  };
  for (const [key, channel] of Object.entries(map) as [StyleKey, CapChannel][]) style[key] = v[channel];
  return (
    <motion.g data-part={name} style={style}>
      {children}
    </motion.g>
  );
}

/** Les parties animables de la loutre (contrat avec `useMascotMotion` : leurs noms et leurs canaux ne changent pas). */
export type PartNom = 'corps' | 'respiration' | 'tail' | 'brasG' | 'brasD' | 'coudeG' | 'coudeD' | 'pouce' | 'tete' | 'oreilleG' | 'oreilleD' | 'yeux' | 'sourcils' | 'paupieres' | 'bouche' | 'anneau';

const CANAUX: Record<PartNom, Partial<Record<StyleKey, CapChannel>>> = {
  corps: { x: 'rootX', y: 'rootY', rotate: 'rootRot', scaleX: 'rootSx', scaleY: 'rootSy' },
  respiration: { rotate: 'lean', scaleX: 'breathSx', scaleY: 'breathSy' },
  tail: { rotate: 'tail' },
  coudeG: { rotate: 'elbowL' },
  coudeD: { rotate: 'elbowR' },
  brasG: { rotate: 'armL' },
  brasD: { rotate: 'armR' },
  pouce: { opacity: 'thumbOp' },
  tete: { rotate: 'headRot', x: 'headX', y: 'headY' },
  oreilleG: { rotate: 'earL' },
  oreilleD: { rotate: 'earR' },
  yeux: { x: 'gazeX', y: 'gazeY' },
  sourcils: { y: 'browY' },
  paupieres: { scaleY: 'blink' },
  bouche: { scaleY: 'mouth' },
  anneau: { scale: 'pulse' },
};

export type Ancre = readonly [number, number];
export type PartFn = (nom: PartNom, at: Ancre, children: ReactNode) => ReactNode;

/** `const P = fabriqueParts(v)` ; `P('tete', ANCRES.tete, …)` : une partie animable, avec son canal et son ancre. */
export function fabriqueParts(v: CapValues | null): PartFn {
  const fabrique: PartFn = (nom, at, children) => (
    <Part v={v} name={nom} at={at} map={CANAUX[nom]}>
      {children}
    </Part>
  );
  return fabrique;
}

/* -------------------------------------------------------------------------- */
/* Membres, oreilles, galet                                                    */
/* -------------------------------------------------------------------------- */

/** Un bras : un trait épais de pelage, contourné, avec un filet de lumière à gauche. */
export function Bras({ d, w = 7.6 }: { d: string; w?: number }) {
  return (
    <g fill="none" strokeLinecap="round">
      <path d={d} stroke={PELAGE.contour} strokeWidth={w + 1.8} />
      <path d={d} stroke={PELAGE.base} strokeWidth={w} />
      <path d={d} stroke="var(--limb-light)" strokeWidth={w * .23} className="cap-arm-light" />
    </g>
  );
}

/** Les bras sont dessinés par une cubique M…C… dans formes.ts. Sa subdivision
 * de Casteljau conserve la courbe au repos et donne un pivot à l'avant-bras. */
export function BrasArticule({ d, w = 7.6, P, cote, children }: {
  d: string; w?: number; P: PartFn; cote: 'coudeG' | 'coudeD'; children: ReactNode;
}) {
  const coords = d.match(/-?[\d.]+/g)!.map(Number);
  const point = (i: number): Ancre => [coords[i * 2], coords[i * 2 + 1]];
  const mid = (a: Ancre, b: Ancre): Ancre => [(a[0]+b[0])/2, (a[1]+b[1])/2];
  const a = point(0), b = point(1), c = point(2), hand = point(3);
  const ab = mid(a,b), bc = mid(b,c), cd = mid(c,hand);
  const upper = mid(ab,bc), lower = mid(bc,cd), elbow = mid(upper,lower);
  return <>
    <path d={`M${a}C${ab} ${upper} ${elbow}`} fill="none" stroke={PELAGE.base} strokeWidth={w+1} strokeLinecap="round" />
    {P(cote, elbow, <>
      <path d={`M${elbow}C${lower} ${cd} ${hand}`} fill="none" stroke={PELAGE.base} strokeWidth={w} strokeLinecap="round" />
      <path d={`M${elbow}C${lower} ${cd} ${hand}`} fill="none" stroke="var(--limb-light)" className="cap-arm-light" strokeWidth={w*.21} strokeLinecap="round" />
      {children}
    </>)}
  </>;
}

/** La patte au bout d'un bras : un coussinet ovale et deux traits de doigts. */
export function Patte({ e, doigts = 2 }: { e: readonly number[]; doigts?: 2 | 3 }) {
  const [cx, cy, , ry] = e;
  return <g>
    <PiecePeinte nom="patte" x={cx-e[2]} y={cy-ry} w={2*e[2]} h={2*ry} fond={PELAGE.base} miroir={cx > 60} />
    {doigts === 3 && <path d={`M${cx-2.5} ${cy-ry*.46}l.3 2.3m2.2 -2.7l.1 2.5m2.1 -2.2l-.2 2.1`} fill="none" stroke={PELAGE.ombre} strokeWidth={.65} strokeLinecap="round" />}
  </g>;
}

/** L'épaule : un renflement posé à la naissance du bras. */
export const Epaule = ({ e, rot }: { e: readonly number[]; rot: number }) => <ellipse {...ellipse(e, rot)} fill={PELAGE.base} {...bords(0.9, PELAGE.contourDoux)} />;

/** Une oreille de loutre : un rond de pelage, l'intérieur clair. */
export function Oreille({ e }: { e: readonly number[] }) {
  const [cx, cy, r] = e;
  return <PiecePeinte nom="oreille" x={cx-r*1.12} y={cy-r*1.12} w={r*2.24} h={r*2.3} fond={PELAGE.base} miroir={cx>60} />;
}

/** Le galet porte-bonheur : un galet gris, son ombre, un côté sombre, un reflet. `e` = `[cx, cy, rx, ry]`. */
export function Galet({ e }: { e: readonly number[] }) {
  return (
    <g>
      <ellipse cx={e[0] + 0.6} cy={e[1] + e[3] * 0.75} rx={e[2] * 0.95} ry={e[3] * 0.5} fill={mix(R.pelageCreux, 36, R.pelageOmbre)} />
      <ellipse cx={e[0]} cy={e[1]} rx={e[2]} ry={e[3]} fill={R.galet} stroke={R.galetOmbre} strokeWidth={0.9} />
      <path d={lisse(pointsEllipse(e[0] + e[2] * 0.22, e[1] + e[3] * 0.26, e[2] * 0.78, e[3] * 0.7, 8), true)} fill={mix(R.galetOmbre, 50, R.galet)} />
      <ellipse cx={e[0] - e[2] * 0.3} cy={e[1] - e[3] * 0.36} rx={e[2] * 0.46} ry={e[3] * 0.26} fill={R.galetClair} />
    </g>
  );
}

/**
 * Le galet au repos : celui que la loutre serre contre elle, sous ses pattes. Toujours visible, SAUF pendant qu'il est lancé :
 * sa copie en vol (`GaletEnVol`, devant l'écharpe) prend le relais, comme le moteur l'a prévu (`pebbleOp`). À l'image fixe,
 * un simple groupe : une seule copie, aucun style.
 */
export function GaletRepos({ v, e }: { v: CapValues | null; e: readonly number[] }) {
  if (!v) {
    return (
      <g data-part="galet">
        <Galet e={e} />
      </g>
    );
  }
  return <GaletReposAnime v={v} e={e} />;
}

function GaletReposAnime({ v, e }: { v: CapValues; e: readonly number[] }) {
  // le galet au repos s'efface quand sa copie part (opacité 1 - pebbleOp)
  const opacity = useTransform(v.pebbleOp, (o) => 1 - o);
  return (
    <motion.g data-part="galet" style={{ opacity }}>
      <Galet e={e} />
    </motion.g>
  );
}

/**
 * Le galet lancé et rattrapé par les gestes (coucou, « elle lance son galet ») : une copie qui n'existe qu'en mouvement, posée
 * devant l'écharpe pour qu'on la voie monter. Opacité 0 au repos ; absente de l'image fixe (elle ne compte pas dans le budget).
 */
export function GaletEnVol({ v, e }: { v: CapValues | null; e: readonly number[] | null }) {
  if (!v || !e) return null;
  return (
    <Part v={v} name="galet-lance" at={[e[0], e[1]]} map={{ x: 'pebbleX', y: 'pebbleY', rotate: 'pebbleRot', opacity: 'pebbleOp' }}>
      <Galet e={e} />
    </Part>
  );
}

/** Moustaches (un tracé par côté) : détail fin, masqué dès `réduit`. */
export function Moustaches({ gauche, droite, w = 0.8 }: { gauche: readonly string[]; droite: readonly string[]; w?: number }) {
  return (
    <Fin>
      <path d={[...gauche, ...droite].join('')} fill="none" stroke={R.vibrisse} strokeWidth={w} strokeLinecap="round" />
    </Fin>
  );
}

/* -------------------------------------------------------------------------- */
/* Le carnet de bord, les signes                                               */
/* -------------------------------------------------------------------------- */

/** Le petit carnet de bord, ouvert, tenu à deux pattes (scène `focus`). Centre en `(cx, cy)`, largeur `w`. */
export function Carnet({ cx, cy, w }: { cx: number; cy: number; w: number }) {
  const h = w * 0.62;
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  const mid = cx;
  const dos = `M${x0 - 1.5} ${y0 + h * 0.18}L${mid} ${y0 + h * 0.3}L${x0 + w + 1.5} ${y0 + h * 0.18}L${x0 + w + 1.5} ${y0 + h + 2.6}L${mid} ${y0 + h + 4}L${x0 - 1.5} ${y0 + h + 2.6}Z`;
  const couverture = R.rouge;
  const page = R.feuille;
  const bordPage = R.feuilleOmbre;
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      {/* dos du carnet */}
      <path
        d={dos}
        fill={couverture}
        stroke={R.rougeOmbre}
        strokeWidth={0.9}
      />
      <EtudePeinte nom="cuir" x={x0 - 0.7} y={y0 + h * 0.32} width={w + 1.4} height={h * 0.68 + 2} />
      {/* deux pages et leurs lignes */}
      <path d={`M${x0} ${y0 + h * 0.12}L${mid} ${y0 + h * 0.26}L${mid} ${y0 + h + 1.5}L${x0} ${y0 + h * 0.98}Z`} fill={page} stroke={bordPage} strokeWidth={0.8} />
      <path d={`M${x0 + w} ${y0 + h * 0.12}L${mid} ${y0 + h * 0.26}L${mid} ${y0 + h + 1.5}L${x0 + w} ${y0 + h * 0.98}Z`} fill={page} stroke={bordPage} strokeWidth={0.8} />
      <path
        d={`M${x0 + w * 0.1} ${y0 + h * 0.4}L${mid - w * 0.08} ${y0 + h * 0.5}M${x0 + w * 0.1} ${y0 + h * 0.6}L${mid - w * 0.08} ${y0 + h * 0.7}M${mid + w * 0.08} ${y0 + h * 0.5}L${x0 + w * 0.9} ${y0 + h * 0.4}M${mid + w * 0.08} ${y0 + h * 0.7}L${x0 + w * 0.9} ${y0 + h * 0.6}`}
        fill="none"
        stroke={R.quadrillage}
        strokeWidth={0.9}
      />
    </g>
  );
}

/** Étoile à cinq branches, arrondie, centrée en `(cx, cy)` de rayon `r` : la fierté. */
export function Etoile({ cx, cy, r, rotate = 0 }: { cx: number; cy: number; r: number; rotate?: number }) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const rayon = i % 2 === 0 ? r : r * 0.48;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${(cx + rayon * Math.cos(angle)).toFixed(2)} ${(cy + rayon * Math.sin(angle)).toFixed(2)}`);
  }
  return <path d={`M${pts.join('L')}Z`} transform={rotate ? `rotate(${rotate} ${cx} ${cy})` : undefined} fill={R.lumiere} stroke={darken(R.lumiere, 30)} strokeWidth={0.95} strokeLinejoin="round" />;
}

/** Couleur des « z » et des ondes : l'encre du texte, tirée vers la brume (un trait plein, pas de transparence). */
const SIGNE = mix('currentColor', 62, R.brume);

/** « z » du sommeil, tracé en trait (pas de texte) : trois tailles qui montent. */
export function ZZ({ x, y, size }: { x: number; y: number; size: number }) {
  const h = size;
  return <path d={`M${x} ${y}h${h}l${-h} ${h}h${h}`} fill="none" stroke={SIGNE} strokeWidth={Math.max(1.5, size * 0.19)} strokeLinecap="round" strokeLinejoin="round" />;
}

/** Ondes d'écoute : deux arcs concentriques du côté `side` (1 = droite, -1 = gauche), centrés en `(cx, cy)` ; `ouverture` : demi-angle des arcs (rad). */
export function Ondes({ cx, cy, r, side = 1, ouverture = 0.62 }: { cx: number; cy: number; r: number; side?: 1 | -1; ouverture?: number }) {
  const arc = (rayon: number) => {
    const a = ouverture;
    const x1 = cx + side * rayon * Math.cos(a);
    const y1 = cy - rayon * Math.sin(a);
    const y2 = cy + rayon * Math.sin(a);
    return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${rayon} ${rayon} 0 0 ${side === 1 ? 1 : 0} ${x1.toFixed(2)} ${y2.toFixed(2)}`;
  };
  return <path data-part="ondes" d={`${arc(r)}${arc(r + 6.5)}`} fill="none" stroke={SIGNE} strokeWidth={2} strokeLinecap="round" />;
}

/** Ligne de vague : un ruban d'eau (opaque) et sa crête d'écume, devant le corps qui flotte. */
export function LigneVague({ y = 86 }: { y?: number }) {
  const haut = `M4 ${y}Q13.3 ${y - 6} 22.7 ${y}T41.3 ${y}T60 ${y}T78.7 ${y}T97.3 ${y}T116 ${y}`;
  const b = y + 7.4;
  return (
    <g data-part="vague">
      <path
        d={`${haut}Q119.5 ${y + 4.5} 116 ${b}Q106.7 ${b + 5} 97.3 ${b}T78.7 ${b}T60 ${b}T41.3 ${b}T22.7 ${b}T4 ${b}Q0.5 ${y + 4.5} 4 ${y}Z`}
        fill={mix(R.mer1, 80, R.mer2)}
        stroke={R.mer3}
        strokeWidth={0.9}
        strokeLinejoin="round"
      />
      <path d={haut} fill="none" stroke={lighten(R.ecume, 10)} strokeWidth={1.5} strokeLinecap="round" />
      <path d={`M16 ${y + 4.6}Q24 ${y + 2} 32 ${y + 4.6}M70 ${y + 5.2}Q78 ${y + 2.6} 86 ${y + 5.2}`} fill="none" stroke={R.ecume} strokeWidth={1.2} strokeLinecap="round" />
    </g>
  );
}
