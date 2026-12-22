'use client';

/**
 * La scène d'une carte de route : un bandeau de 1 000 × 250 unités (620 × 250 sur écran étroit, une bande de 64 px de haut en
 * mode compact), un seul `<svg>`, sans texte. Le décor, les repères, l'arrivée et le pion sont ceux de l'univers actif (`art.ts`) ;
 * ici vit ce que les cinq univers ont en commun :
 *
 *   <Decor>
 *     <Defs>                       dégradés partagés de l'univers
 *     <CadrePeint>                 le décor, découpé : fond, motif du carnet, route, repères lointains, arrivée, repères
 *                                  proches, avant-plan. Rien n'y bouge, hors la révélation de la route faite (un clip
 *                                  dont la largeur grandit : rien d'animé n'est DANS le groupe découpé, bible A-2).
 *     <circle data-anim>           la lueur de l'étape en cours, qui respire (frère du décor ; jamais en compact ni calme)
 *     <g data-role="pawn">         le pion et son anneau, FRÈRES du décor : ils glissent d'une étape à la suivante
 *   </Decor>
 *
 * Les repères sont peints du lointain au proche (pas dans l'ordre des étapes) et portent `data-step`. L'échelle de chacun suit la
 * PROFONDEUR de la route à son abscisse (bible R2), jamais son indice. Au-delà de six étapes, le repère se simplifie (une dizaine
 * d'éléments) pour tenir le budget du bandeau (450 éléments).
 */

import { useEffect, useMemo } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import type { MapMotifChoice } from '@/stores/useProfileStore';
import { MapMotif } from '@/ui/carnet/cosmetics';
import { cn } from '@/ui/cn';
import {
  Anneau,
  AnneauRond,
  CadrePeint,
  Decor,
  Defs,
  type Detail,
  f,
  RouteAVenir,
  RouteFaite,
  polyligne,
  R,
  useDegrade,
  useIdLocal,
} from '@/ui/illustrations/atelier';
import { ART } from './art';
import { angleEn, clamp, COMPACT_BAND, COMPACT_PX, courbeDeLigne, fractionDe, pointsDeRoute, SCENE_H, X_DEPART, xArrivee, yEn } from './geometry';
import type { Pt, RouteStepStatus, UniversArt } from './types';

/** Durée maximale d'une transition d'avancement (secondes) : jamais plus de 600 ms. */
export const MAX_ADVANCE_SECONDS = 0.55;

const EASE = [0.35, 0.12, 0.40, 1] as const;

/** Au-delà de ce nombre d'étapes, les repères se simplifient. */
export const ETAPES_COMPLETES = 6;

/** Où le pion attend sur une route sans étape : un peu après le bord où la route commence (en unités du dessin). */
const PION_AU_DEPART = 52;

export interface RouteSceneProps {
  univers: keyof typeof ART;
  /** Un statut par étape, dans l'ordre. */
  statuses: readonly RouteStepStatus[];
  /** Largeur de la scène, en unités du dessin. */
  w: number;
  compact?: boolean;
  /** Mouvement réduit : tout est fixe. */
  calm?: boolean;
  /** Durée de l'avancement du pion, en secondes (au plus `MAX_ADVANCE_SECONDS`). */
  seconds?: number;
  motif?: MapMotifChoice;
  /**
   * L'arrivée est-elle atteinte ? Sans cette prop, elle l'est dès que toutes les étapes sont franchies. Une mission, elle, n'arrive qu'à
   * son écran d'arrivée, après le Défi Flash et le rendu : l'appelant passe `false` jusque-là, et le pion s'arrête
   * juste devant l'arrivée (fanion qui ne flotte pas, fenêtres éteintes). `true` n'allume rien tant qu'il reste une étape à franchir.
   */
  atteinte?: boolean;
  className?: string;
}

/** Index du pion : l'étape en cours, sinon la première à faire, sinon l'arrivée. */
export function pawnIndex(statuses: readonly RouteStepStatus[]): number {
  const current = statuses.indexOf('current');
  if (current >= 0) return current;
  const done = statuses.filter((s) => s === 'done').length;
  return Math.min(done, statuses.length);
}

export function RouteScene({ univers, statuses, w, compact = false, calm = false, seconds = MAX_ADVANCE_SECONDS, motif = 'aucun', atteinte, className }: RouteSceneProps) {
  const art = ART[univers];
  // Compact : une bande de 64 px, où les détails fins (étoiles, crêtes, brins d'herbe) ne se liraient pas.
  const detail: Detail = compact ? 'reduit' : 'complet';
  const noms = art.degrades.includes('lueur') ? art.degrades : [...art.degrades, 'lueur' as const];
  return (
    <Decor
      kind="bandeau"
      viewBox={compact ? `0 ${COMPACT_BAND.top} ${f(w)} ${COMPACT_BAND.height}` : `0 0 ${f(w)} ${SCENE_H}`}
      detail={detail}
      className={cn('block w-full', compact ? 'overflow-hidden' : 'h-auto', className)}
      // Compact : une hauteur fixe en pixels (voir `COMPACT_PX`), et le dessin entier (`meet`) : `slice` rognait les bords dès que le
      // rapport du cadre s'écartait de celui du dessin.
      style={compact ? { height: `${COMPACT_PX}px` } : undefined}
      preserveAspectRatio="xMidYMid meet"
      data={{ 'data-route-univers': univers }}
    >
      <Defs noms={noms} />
      <Corps key={univers} art={art} statuses={statuses} w={w} compact={compact} calm={calm} seconds={seconds} motif={motif} atteinte={atteinte} />
    </Decor>
  );
}

interface CorpsProps {
  art: UniversArt;
  statuses: readonly RouteStepStatus[];
  w: number;
  compact: boolean;
  calm: boolean;
  seconds: number;
  motif: MapMotifChoice;
  atteinte: boolean | undefined;
}

interface Repere {
  i: number;
  x: number;
  y: number;
  s: number;
  profondeur: number;
  statut: RouteStepStatus;
  cote: 1 | -1;
}

/**
 * L'arrivée est atteinte : toutes les étapes sont franchies ET l'appelant ne dit pas le contraire. Une route sans étape (l'accueil sans
 * mission) n'est jamais arrivée : le pion attend au départ.
 */
export function arriveeAtteinte(statuses: readonly RouteStepStatus[], atteinte?: boolean): boolean {
  return (atteinte ?? true) && statuses.length > 0 && statuses.every((s) => s === 'done');
}

/**
 * Où le pion attend quand toutes les étapes sont franchies mais que l'arrivée n'est pas atteinte : entre le dernier repère (`dernier`) et
 * l'endroit où il s'amarre (`moore`), à 24 à 60 unités AVANT ce dernier endroit. Jamais plus près que lui : l'amarrage de chaque univers
 * est choisi pour ne pas cacher l'arrivée (jusqu'à 84 unités d'elle), plus loin que l'écart de 54 à 78 unités qui le tient devant une
 * étape ; « juste avant l'arrivée » y serait donc le même dessin que « arrivé ». Quand la place manque (route de beaucoup d'étapes), il
 * se tient à 12 unités du dernier repère, au plus à 12 unités de l'amarrage.
 */
export function avantArrivee(dernier: number, moore: number): number {
  const place = moore - dernier;
  const ecartAvantAmarrage = clamp(place * 0.6, 24, 60);
  return Math.min(moore - 12, Math.max(dernier + 12, moore - ecartAvantAmarrage));
}

function Corps({ art, statuses, w, compact, calm, seconds, motif, atteinte: atteinteDemandee }: CorpsProps) {
  const g = useDegrade();
  const clip = useIdLocal('avance');
  const count = statuses.length;
  const index = pawnIndex(statuses);
  const atteinte = arriveeAtteinte(statuses, atteinteDemandee);
  const duration = calm ? 0 : Math.min(seconds, MAX_ADVANCE_SECONDS);
  const respire = !compact && !calm;

  const pts: Pt[] = pointsDeRoute(art.ligne, count, w, compact);
  const courbe = useMemo(() => courbeDeLigne(art.ligne, w, compact), [art.ligne, w, compact]);
  const kRepere = compact ? art.compactRepere : 1;
  const kPion = compact ? art.compactPion : 1;
  const bas = compact ? COMPACT_BAND.top + COMPACT_BAND.height : SCENE_H;
  // Plus il y a d'étapes (ou moins de place), plus les repères et le pion rapetissent : ils ne se marchent pas dessus.
  const pas = (xArrivee(w) - X_DEPART) / (count + 1);
  const kPas = clamp(pas / 150, 0.5, 1);
  const kPasPion = clamp(pas / 150, 0.78, 1);

  // Les repères : échelle selon la profondeur, pied relevé à côté de la route, côté alterné (Circuit : l'extérieur de la courbe).
  const reperes: Repere[] = statuses.map((statut, i): Repere => {
    const [x, y] = pts[i];
    const profondeur = art.ligne.profondeur(fractionDe(x, w));
    const s = art.echelle(profondeur) * kRepere * kPas;
    const avant = pts[Math.max(0, i - 1)];
    const apres = pts[Math.min(count, i + 1)];
    // Courbure : de quel côté tourne la route ? L'extérieur de la courbe est l'autre.
    const croix = (x - avant[0]) * (apres[1] - y) - (y - avant[1]) * (apres[0] - x);
    return { i, x, y: y - art.levee * s, s, profondeur, statut, cote: croix > 0 ? -1 : 1 };
  });
  const loin = reperes.filter((r) => r.profondeur < art.devantRoute).sort((a, b) => a.y - b.y);
  const pres = reperes.filter((r) => r.profondeur >= art.devantRoute).sort((a, b) => a.y - b.y);
  // Détail du repère : complet jusqu'à quatre étapes ; de cinq à six, les étapes franchies se simplifient (une lanterne allumée coûte
  // deux lavis : les lavis sont comptés, douze au plus) ; au-delà de six, tous les repères se simplifient.
  const reduit = (statut: RouteStepStatus): boolean => (count <= 4 ? false : count <= ETAPES_COMPLETES ? statut === 'done' : true);
  const marqueur = (r: Repere) => (
    <g key={r.i} data-role="marker" data-status={r.statut} data-step={r.i}>
      <art.Repere x={r.x} y={r.y} s={r.s} statut={r.statut} reduit={reduit(r.statut)} index={r.i} cote={r.cote} compact={compact} />
    </g>
  );

  // Le pion : juste avant l'étape en cours (il va la rejoindre) ; une fois l'arrivée atteinte, amarré à côté d'elle. Tout franchi mais
  // l'arrivée pas encore atteinte (une mission au Défi Flash ou au rendu) : il s'arrête DEVANT l'arrivée, plus loin que
  // l'endroit où il s'amarre (voir `avantArrivee`). Une route sans étape (l'accueil sans mission) : il attend au départ.
  const [ax, ay] = pts[count];
  const ecart = Math.min(art.ecart, pas * 0.5);
  const avantEtape = (x: number) => Math.max(X_DEPART - 6, x - ecart);
  const pionX = atteinte
    ? ax + art.amarre[0]
    : count === 0
      ? X_DEPART + PION_AU_DEPART
      : index >= count
        ? avantArrivee(pts[count - 1][0], ax + art.amarre[0])
        : avantEtape(pts[index][0]);
  const pionY = atteinte ? ay + art.amarre[1] : yEn(courbe, pionX);
  const tailleA = (x: number) => art.echellePion(art.ligne.profondeur(fractionDe(x, w))) * kPion * kPasPion;
  const Appuis = art.Appuis;
  const corde = art === ART.falaise ? polyligne(courbe) : undefined;
  const appuis = Appuis ? [
    ...(count ? pts.slice(0, count).map(([x]) => avantEtape(x)) : [X_DEPART + PION_AU_DEPART]),
    ...(count ? [avantArrivee(pts[count - 1][0], ax + art.amarre[0])] : []),
  ] : [];
  const courant = reperes.find((r) => r.statut === 'current');

  return (
    <>
      <clipPath id={clip.id}>
        <motion.rect
          key={w}
          x={-10}
          y={-10}
          height={SCENE_H + 20}
          initial={false}
          animate={{ width: count ? (atteinte ? ax : pionX) + 10 : 0 }}
          transition={{ duration, ease: EASE }}
        />
      </clipPath>
      <CadrePeint w={w} h={SCENE_H} marge={6} graine={21}>
        <art.Fond w={w} compact={compact} />
        <MapMotif motif={motif} width={w} height={SCENE_H} />
        <RouteAVenir pts={courbe} hz={art.horizon} bas={bas} />
        <g clipPath={clip.url}>
          {corde ? (
            <g fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d={corde} stroke={R.lisere} strokeWidth={3.5} />
              <path d={corde} stroke={R.acc} strokeWidth={2.2} />
            </g>
          ) : <RouteFaite pts={courbe} large={art.largeurRoute} />}
        </g>
        {Appuis && <g>
          {appuis.map((x, i) => <Appuis key={i} x={x} y={yEn(courbe, x)} s={tailleA(x)} />)}
          <Appuis x={ax + art.amarre[0]} y={ay + art.amarre[1]} s={tailleA(ax + art.amarre[0])} />
        </g>}
        {loin.map(marqueur)}
        <g data-role="arrival" transform={`translate(${f(ax)} ${f(ay)})`} data-atteinte={atteinte ? 'oui' : 'non'}>
          <art.Arrivee x={0} y={0} s={kRepere} atteinte={atteinte} />
        </g>
        {pres.map(marqueur)}
        <art.AvantPlan w={w} compact={compact} />
      </CadrePeint>
      {/* La lueur de l'étape en cours respire (opacité, 4 s) : jamais en compact ni en mouvement réduit. Frère du décor. */}
      {courant && respire ? (
        <motion.circle
          data-anim="lueur"
          cx={f(courant.x)}
          cy={f(courant.y - art.foyer.dy * courant.s)}
          r={f(art.foyer.r * courant.s)}
          fill={g('lueur')}
          initial={{ opacity: 0.7 }}
          animate={{ opacity: [0.7, 1, 0.7] }}
          transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
        />
      ) : null}
      <PionEnRoute key={`${w}-${compact}`} art={art} courbe={courbe} x={pionX} y={pionY} s={tailleA(pionX)} duration={duration} />
    </>
  );
}

/** Le pion épouse chaque virage. À l’arrivée, le décalage l’amène jusqu’à son point d’amarrage. */
function PionEnRoute({ art, courbe, x, y, s, duration }: { art: UniversArt; courbe: Pt[]; x: number; y: number; s: number; duration: number }) {
  const amarrage = y - yEn(courbe, x);
  const abscisse = useMotionValue(x);
  const ecart = useMotionValue(amarrage);
  const taille = useMotionValue(s);
  const depart = useMotionValue(x);
  const destination = useMotionValue(x);
  const pas = useTransform((): number => {
    const avance = Math.abs(abscisse.get() - depart.get());
    const longueur = Math.abs(destination.get() - depart.get());
    if (avance < 0.6 || longueur - avance < 0.6) return 0;
    // Deux dessins par foulée. Un saut de plusieurs étapes reste lisible pendant les 550 ms du déplacement.
    const demiPas = Math.max(15 * taille.get(), longueur / 6);
    return Math.floor(avance / demiPas) % 2 === 0 ? 1 : 2;
  });
  const hauteur = useTransform(() => yEn(courbe, abscisse.get()) + ecart.get());
  const angle = useTransform(abscisse, (px) => art.inclinaison ? clamp(angleEn(courbe, px) * art.inclinaison, -38, 38) : 0);

  useEffect(() => {
    depart.jump(abscisse.get());
    destination.jump(x);
    if (!duration) {
      taille.jump(s);
      abscisse.jump(x);
      ecart.jump(amarrage);
      return;
    }
    const options = { duration, ease: EASE };
    const profondeur = animate(taille, s, options);
    const horizontal = animate(abscisse, x, options);
    const vertical = animate(ecart, amarrage, options);
    return () => { horizontal.stop(); vertical.stop(); profondeur.stop(); };
  }, [abscisse, ecart, taille, depart, destination, x, s, amarrage, duration]);

  return (
    <motion.g data-role="pawn" style={{ x: abscisse, y: hauteur }}>
      <motion.g style={{ rotate: angle, scale: taille, originX: '0px', originY: '0px', transformBox: 'view-box' }}>
        {art !== ART.falaise && <g opacity={0.76} transform={`translate(0 ${f(art.anneau.dy)}) rotate(${art.anneau.rot ?? 0})`}>
          {art.anneau.rond ? <AnneauRond r={art.anneau.rond} /> : <Anneau rx={art.anneau.rx} ry={art.anneau.ry} />}
        </g>}
        <art.Pion s={1} pas={duration ? pas : undefined} />
      </motion.g>
    </motion.g>
  );
}
