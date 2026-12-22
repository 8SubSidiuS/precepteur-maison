'use client';

/**
 * Scènes et objets animés du Hors-piste, à la gouache économe du Tome 13 : le bandeau d'univers (une piste balisée et la voie que
 * l'enfant s'ouvre), le timbre d'univers, le phare qui s'allume (celui du kit), le blason du bouclier, les décors des faux fabriqués.
 * Les dessins sont décoratifs (`aria-hidden`) ; seuls le phare et le blason bougent (une transition courte, supprimée en mode
 * « moins de mouvement »). Rôles du kit seulement : aucune palette recopiée.
 *
 * Les gros dessins vivent à côté : `decors-univers.tsx` (les cinq paysages), `timbres.tsx`, `faux.tsx`.
 */

import { motion } from 'framer-motion';
import { cn } from '@/ui/cn';
import { useMotionTokens } from '@/ui/hooks';
import { Decor, detailPour, lighten, mix, Phare as PhareDuKit, R, tonsDe, traitDe, useIdLocal } from '@/ui/illustrations/atelier';
import type { ResolvedUnivers } from '@/ui/univers';
import { PaysageBandeau } from './decors-univers';
import { DecorFaux } from './faux';
import { TimbreUnivers } from './timbres';

const AUCUN = 'none';
const ROND = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/* -------------------------------------------------------------------------- */
/* Bandeau et timbre d'univers                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Le bandeau du hub, habillé par l'univers de l'enfant : une piste balisée (une rangée de balises, droite) et la voie qu'il s'ouvre
 * (à l'accent, cernée de clair) vers l'arrivée de son univers. 1 000 × 250 = 4 : 1 exactement, jamais rogné (D4). Le dessin est dans
 * `decors-univers.tsx` (une seule source pour le bandeau, les portes et le timbre).
 */
export function ScenePiste({ univers, className, px }: { univers: ResolvedUnivers; className?: string; px?: number }) {
  return <PaysageBandeau univers={univers} detail={px ? detailPour(px) : undefined} className={className} />;
}

/** Petit emblème d'univers (timbre des cartes postales) : le repère d'étape de l'univers dans un timbre-poste. */
export function EmblemeUnivers({ univers, className }: { univers: ResolvedUnivers; className?: string }) {
  return <TimbreUnivers univers={univers} className={className} />;
}

/* -------------------------------------------------------------------------- */
/* Phare qui s'allume (dossier « Les trois phares »)                            */
/* -------------------------------------------------------------------------- */

export type EtatPhare = 'eteint' | 'alerte' | 'calme';

/**
 * Le phare du dossier : le phare du kit, qui dit lui-même le numéro (une, deux ou trois BANDES rouges sur la tour) et l'état (une lanterne vide, ou
 * pleine de la couleur de la lumière : ambre pour l'alerte, vert pour le calme), plus un panneau planté sur la roche (un « ! » ou une coche :
 * l'état ne se lit jamais à la seule couleur, R10). Ses faisceaux sont à lui : ils s'allument en s'ouvrant (opacité et échelle).
 */
function PhareDessin({ etat, numero }: { etat: EtatPhare; numero: 1 | 2 | 3 }) {
  const { slow } = useMotionTokens();
  const faisceau = useIdLocal('faisceau');
  const halo = useIdLocal('halo');
  const allume = etat !== 'eteint';
  const lumiere = etat === 'alerte' ? R.lumiere : lighten(R.vert, 38);
  const L = 160;
  const d = 17;
  return (
    <>
      <defs>
        <linearGradient id={faisceau.id} x1="0" y1="0" x2="1" y2="0">
          <stop offset={0} stopColor={lumiere} stopOpacity={0} />
          <stop offset={0.5} stopColor={lumiere} stopOpacity={0.7} />
          <stop offset={1} stopColor={lumiere} stopOpacity={0} />
        </linearGradient>
        <radialGradient id={halo.id} cx="50%" cy="50%" r="50%">
          <stop offset={0} stopColor={lumiere} stopOpacity={0.95} />
          <stop offset={0.4} stopColor={lumiere} stopOpacity={0.4} />
          <stop offset={1} stopColor={lumiere} stopOpacity={0} />
        </radialGradient>
      </defs>
      {/* la lumière d'abord, derrière la tour : un halo et deux faisceaux (la lanterne est en (60, 32)) */}
      <motion.g initial={false} animate={{ opacity: allume ? 1 : 0, scale: allume ? 1 : 0.6 }} transition={{ duration: slow }} style={{ transformOrigin: '60px 32px' }}>
        <g transform="translate(60 32.4) scale(0.9)">
          <path d={`M0 0L${-L} ${-d}L${-L} ${d}ZM0 0L${L} ${-d}L${L} ${d}Z`} fill={faisceau.url} />
          <circle cx={0} cy={0} r={30} fill={halo.url} />
        </g>
      </motion.g>
      <PhareDuKit x={60} y={126} s={0.9} brume={0.01} graine={numero} bandes={numero} allume={allume} couleur={lumiere} faisceaux={false} />
      <g transform="translate(60 126) scale(0.9)">
        {/* le signe : un panneau planté sur la roche, à gauche de la tour ; rien quand le phare est éteint */}
        {etat === 'alerte' ? (
          <g data-signe="alerte">
            <path d="M-38 -6V-40" stroke={R.metal} strokeWidth={2.4} strokeLinecap="round" fill={AUCUN} />
            <rect x={-48} y={-66} width={20} height={24} rx={4} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={1} />
            <rect x={-47} y={-65} width={6} height={22} rx={3} fill={lighten(R.lumiere, 30)} />
            <path d="M-38 -60V-52" stroke={R.capEncre} strokeWidth={3.4} strokeLinecap="round" fill={AUCUN} />
            <circle cx={-38} cy={-46.4} r={2} fill={R.capEncre} />
          </g>
        ) : null}
        {etat === 'calme' ? (
          <g data-signe="calme">
            <path d="M-38 -6V-40" stroke={R.metal} strokeWidth={2.4} strokeLinecap="round" fill={AUCUN} />
            <rect x={-48} y={-66} width={20} height={24} rx={4} fill={lumiere} stroke={traitDe(lumiere)} strokeWidth={1} />
            <rect x={-47} y={-65} width={6} height={22} rx={3} fill={lighten(lumiere, 30)} />
            <path d="M-43.6 -53.4L-39.4 -49L-32 -58" stroke={R.capEncre} strokeWidth={3.4} {...ROND} fill={AUCUN} />
          </g>
        ) : null}
      </g>
    </>
  );
}

/**
 * Un phare. Le numéro du phare se lit au nombre de bandes rouges de sa tour (1, 2 ou 3) : le texte « Phare 1 » reste écrit dans la page.
 * L'état se lit aussi à la forme : éteint = lanterne vide, sans faisceau ni panneau ; alerte = lanterne pleine, faisceaux ambrés et un
 * panneau « ! » ; calme = lanterne pleine, faisceaux verts et un panneau « coche ».
 */
export function Phare({ etat, numero, className }: { etat: EtatPhare; numero?: number; className?: string }) {
  const n = Math.max(1, Math.min(3, numero ?? 2)) as 1 | 2 | 3;
  return (
    <Decor kind="objet" viewBox="0 0 120 150" className={cn('block h-auto w-full', className)} data={{ 'data-etat': etat, 'data-numero': String(n) }}>
      <PhareDessin etat={etat} numero={n} />
    </Decor>
  );
}

/* -------------------------------------------------------------------------- */
/* Blason du bouclier                                                          */
/* -------------------------------------------------------------------------- */

const BOUCLIER = 'M60 6L108 22V66C108 98 88 122 60 136C32 122 12 98 12 66V22Z';
const INTERIEUR = 'M60 15L99 28V66C99 94 82 114 60 126C38 114 21 94 21 66V28Z';

/** Les quatre rivets du blason, posés sur le liseré du haut (un de plus à chaque niveau). */
const RIVETS: Array<[number, number]> = [
  [25.4, 22.3],
  [47, 15.1],
  [73, 15.1],
  [94.6, 22.3],
];

function BlasonDessin({ pourcentage, rang }: { pourcentage: number; rang: 0 | 1 | 2 | 3 | 4 }) {
  const { id, url } = useIdLocal('bouclier');
  const { slow } = useMotionTokens();
  const niveau = Math.max(0, Math.min(100, pourcentage));
  const hauteur = (111 * niveau) / 100;
  const acier = tonsDe(R.metalClair);
  return (
    <>
      <path d={BOUCLIER} fill={acier.creux} transform="translate(1.5 3)" />
      <path d={BOUCLIER} fill={acier.ombre} stroke={traitDe(R.metalClair)} strokeWidth={1} {...ROND} />
      <path d="M60 6L12 22V66C12 98 32 122 60 136Z" fill={acier.base} />
      <path d="M60 6L12 22L12.6 28L60 12.4Z" fill={acier.clair} />
      <clipPath id={id}>
        <path d={INTERIEUR} />
      </clipPath>
      <path d={INTERIEUR} fill={mix(R.surligneur, 30, R.feuille)} />
      {/* le remplissage : l'indice se lit à la hauteur de l'accent, découpé par le bouclier ; la crête est cernée de clair (R5) */}
      <g clipPath={url}>
        <motion.rect
          x={0}
          width={120}
          initial={false}
          animate={{ y: 126 - hauteur, height: hauteur + 12 }}
          transition={{ duration: slow * 2, ease: [0.22, 1, 0.36, 1] }}
          fill={R.acc}
        />
        <motion.path
          d="M0 0q15 -7 30 0t30 0t30 0t30 0V10H0Z"
          initial={false}
          animate={{ y: 126 - hauteur - 2 }}
          transition={{ duration: slow * 2, ease: [0.22, 1, 0.36, 1] }}
          fill={R.lisere}
        />
      </g>
      <path d={INTERIEUR} fill={AUCUN} stroke={acier.creux} strokeWidth={1.1} {...ROND} />
      <path d="M26 30L58 19.6" stroke={lighten(acier.creux, 30)} strokeWidth={1} strokeLinecap="round" fill={AUCUN} />
      <path d="M27 32V66C27 86 36 100 46 108" stroke={R.feuille} strokeWidth={3} strokeLinecap="round" fill={AUCUN} />
      {/* l'œil du détective */}
      <g transform="translate(60 64)">
        <path d="M-26 0C-14 -18 14 -18 26 0C14 18 -14 18 -26 0Z" fill={R.feuille} stroke={R.capEncre} strokeWidth={1.3} {...ROND} />
        <path d="M-26 0C-14 -18 14 -18 26 0C14 -11 -14 -11 -26 0Z" fill={R.feuilleOmbre} />
        <circle r={10} fill={R.mer3} stroke={R.capEncre} strokeWidth={0.9} />
        <circle r={4.6} fill={R.capEncre} />
        <circle cx={-3.2} cy={-3.2} r={2.2} fill={R.feuille} />
      </g>
      {/* quatre rivets : pleins pour les rangs atteints, creux pour les autres (la forme, pas que la couleur) */}
      {RIVETS.map(([x, y], i) =>
        rang > i ? (
          <circle key={i} data-rivet="plein" cx={x} cy={y} r={3.8} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.8} />
        ) : (
          <circle key={i} data-rivet="creux" cx={x} cy={y} r={3.2} fill="none" stroke={acier.creux} strokeWidth={1.6} />
        )
      )}
    </>
  );
}

export function Blason({ pourcentage, rang, className }: { pourcentage: number; rang: 0 | 1 | 2 | 3 | 4; className?: string }) {
  return (
    <Decor kind="objet" viewBox="0 0 120 150" className={cn('block h-auto w-full', className)} data={{ 'data-rang': String(rang) }}>
      <BlasonDessin pourcentage={pourcentage} rang={rang} />
    </Decor>
  );
}

/* -------------------------------------------------------------------------- */
/* Décors des faux fabriqués                                                   */
/* -------------------------------------------------------------------------- */

export function SceneFaux({ scene, passagers, className }: { scene: 'vague' | 'tablette'; passagers?: boolean; className?: string }) {
  return <DecorFaux scene={scene} passagers={passagers} className={className} />;
}
