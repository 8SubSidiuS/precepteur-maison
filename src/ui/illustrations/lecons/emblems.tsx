/**
 * Les emblèmes de matière : un objet reconnaissable à sa silhouette (équerre, livre ouvert, temple, jeune pousse, bulles de
 * dialogue). Dessinés dans une boîte de 40 × 40 (le pied de l'objet touche le bas), posés sur une île. Type `objet` : 6 à 10
 * éléments, lus de 59 px (sur l'île) à 43 px (téléphone).
 *
 * Trois valeurs de la couleur de matière, lumière en haut à gauche (R1), un contour fin de 0,9 unité de la teinte d'ombre (R7).
 * Aucun détail fin sous 44 px : les graduations, les lignes de texte et les nervures sont dans `<Fin>` (R9). Pas de texte.
 * `brume` : 0 net … 1 dans la brume (une île « à découvrir » : l'emblème est plus pâle, jamais un contour pointillé).
 */

import type { CoreSubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import { EtudePeinte } from '../atelier/Peinture';
import { Fin, mix, R, tonsDe, voile } from '../atelier';

export type EmblemKind = 'maths' | 'francais' | 'histoire' | 'svt' | 'anglais' | 'physique';

/** Quelle silhouette pour quelle matière « Ponts-Couleurs » (les cinq qui ont des leçons : « Autre » n'en a pas, donc pas d'emblème). */
export const EMBLEM_OF: Record<CoreSubjectBridgeColor, EmblemKind> = {
  ROUGE_MATHS: 'maths',
  BLEU_FRANCAIS: 'francais',
  JAUNE_HISTOIRE_GEO: 'histoire',
  VERT_SVT: 'svt',
  VIOLET_ANGLAIS: 'anglais',
  ORANGE_PHYSIQUE_CHIMIE: 'physique',
};

/** Épaisseur unique du contour, dans tous les emblèmes (R7 : 0,9 à 1 unité). */
const CONTOUR = 0.9;

/** L'emblème, dans une boîte de 40 × 40. `color` est le jeton de la matière ; `brume` l'estompe dans le lointain. */
export function Emblem({ kind, color, brume = 0 }: { kind: EmblemKind; color: string; brume?: number }) {
  return (
    <g data-emblem={kind}>
      <ellipse cx="20" cy="39" rx={kind === 'svt' ? 9 : 14} ry="1.7" fill={brume ? R.brume : R.rocheOmbre} opacity=".44" />
      <EtudePeinte nom={`escale-${kind}`} x={0} y={-2} width={40} height={42} preserveAspectRatio="xMidYMax meet" opacity={1 - brume * .68}>
        <Silhouette kind={kind} color={color} brume={brume} />
      </EtudePeinte>
    </g>
  );
}

function Silhouette({ kind, color, brume }: { kind: EmblemKind; color: string; brume: number }) {
  const t = tonsDe(color);
  const c = (x: string) => voile(x, brume);
  const trait = { stroke: c(t.creux), strokeWidth: CONTOUR, strokeLinejoin: 'round' } as const;
  const papier = c(mix(R.mur, 82, t.clair));
  const papierOmbre = c(mix(R.murOmbre, 30, mix(R.mur, 82, t.clair)));
  switch (kind) {
    case 'physique':
      return (
        <g data-emblem="physique">
          <path d="M14 3H26M16 3V15L5 33Q3 38 9 38H31Q37 38 35 33L24 15V3" fill={papier} {...trait} />
          <path d="M11 26H29L34 34Q35 37 30 37H10Q5 37 6 34Z" fill={c(t.base)} />
          <path d="M16 3V15L5 33" stroke={c(t.clair)} strokeWidth={2} fill="none" />
          <circle cx={16} cy={30} r={1.7} fill={c(t.clair)} />
          <circle cx={24} cy={33} r={2.2} fill={c(t.clair)} />
        </g>
      );
    case 'maths':
      // Une équerre : un triangle rectangle évidé (trois bandes : la jambe de gauche éclairée, l'hypoténuse, le pied dans l'ombre),
      // son épaisseur à droite et en dessous, des graduations.
      return (
        <g>
          <path d="M6.8 6.6V37.4H36.6Z" fill={c(t.creux)} />
          <path d="M5 5V36H34ZM11.6 31.4H25.6L11.6 16.4Z" fill={c(t.base)} fillRule="evenodd" {...trait} />
          <path d="M5 5V36L11.6 31.4V16.4Z" fill={c(t.clair)} />
          <path d="M5 36H34L25.6 31.4H11.6Z" fill={c(t.ombre)} />
          <Fin>
            <path d="M15 35.4V33.6M19 35.4V33.6M23 35.4V33.6M27 35.4V33.6M31 35.4V33.6" stroke={c(t.clair)} strokeWidth={0.9} strokeLinecap="round" fill="none" />
          </Fin>
        </g>
      );
    case 'francais':
      // Un livre ouvert : la couverture sous les pages, deux pages de papier (l'une éclairée), la reliure, des lignes, un signet.
      return (
        <g>
          <path d="M1.5 32C9 29 15 30 20 34.6C25 30 31 29 38.5 32V36C31 34 25 35 20 39C15 35 9 34 1.5 36Z" fill={c(t.base)} {...trait} />
          <path d="M20 33.6C15 30 9 29 3 31V8C9 6 15 7 20 11Z" fill={papier} {...trait} />
          <path d="M20 33.6C25 30 31 29 37 31V8C31 6 25 7 20 11Z" fill={papierOmbre} {...trait} />
          <path d="M20 11V33.6" stroke={c(t.creux)} strokeWidth={CONTOUR} fill="none" />
          <Fin>
            <path d="M6.6 15C10 14.4 13 15 16.4 16.6M6.6 20.4C10 19.8 13 20.4 16.4 22M6.6 25.8C10 25.2 13 25.8 16.4 27.4M23.6 16.6C27 15 30 14.4 33.4 15M23.6 22C27 20.4 30 19.8 33.4 20.4M23.6 27.4C27 25.8 30 25.2 33.4 25.8" stroke={c(mix(t.ombre, 50, papier))} strokeWidth={0.9} strokeLinecap="round" fill="none" />
          </Fin>
          <path d="M26 9.4V21L28.2 19L30.4 21V8.8Z" fill={c(R.rouge)} stroke={c(R.rougeOmbre)} strokeWidth={0.8} strokeLinejoin="round" />
        </g>
      );
    case 'histoire':
      // Un petit temple : fronton éclairé à gauche, entablement, quatre colonnes (lumière, base), deux marches.
      return (
        <g>
          <path d="M2 14L20 3.4L38 14Z" fill={c(t.ombre)} {...trait} />
          <path d="M2 14L20 3.4V14Z" fill={c(t.clair)} />
          <rect x={3} y={14.4} width={34} height={3.4} rx={0.8} fill={c(t.base)} {...trait} />
          <path d="M6 18h4v15H6ZM14 18h4v15h-4ZM22 18h4v15h-4ZM30 18h4v15h-4Z" fill={c(t.base)} stroke={c(t.creux)} strokeWidth={CONTOUR} strokeLinejoin="round" />
          <path d="M6 18h1.8v15H6ZM14 18h1.8v15H14ZM22 18h1.8v15H22ZM30 18h1.8v15H30Z" fill={c(t.clair)} />
          <rect x={2} y={33} width={36} height={3} rx={0.8} fill={c(t.base)} {...trait} />
          <rect x={0.4} y={36} width={39.2} height={3.4} rx={1} fill={c(t.ombre)} {...trait} />
        </g>
      );
    case 'svt':
      // Une jeune pousse : un peu de terre, une tige, deux feuilles (lumière à gauche, base à droite), un bourgeon.
      return (
        <g>
          <path d="M8 38.6C11 33 29 33 32 38.6Z" fill={c(mix(R.terre, 70, t.ombre))} {...trait} />
          <path d="M20 37C19 30 21 23 20 14" fill="none" stroke={c(t.ombre)} strokeWidth={2.8} strokeLinecap="round" />
          <path d="M20.4 27C20.4 17 29 12 37 13C37 22 30 28 20.4 27Z" fill={c(t.base)} {...trait} />
          <path d="M19.6 22C19.6 13 12 9 4 10C4 18 10 23 19.6 22Z" fill={c(t.clair)} {...trait} />
          <path d="M20 15C16.4 10 17.4 5 20 2C22.6 5.6 23.6 10 20 15Z" fill={c(mix(R.lueur, 20, t.clair))} {...trait} />
          <Fin>
            <path d="M22 26C27 22 31 18 34 15M18 21C14 18 9 14 6 11.6" fill="none" stroke={c(t.creux)} strokeWidth={0.9} strokeLinecap="round" opacity={0.6} />
          </Fin>
        </g>
      );
    case 'anglais':
      // Deux bulles de dialogue qui se répondent : la seconde passe devant la première.
      return (
        <g>
          <rect x={1.5} y={3.5} width={26} height={18} rx={7} fill={c(t.base)} {...trait} />
          <path d="M8 20.4L6.5 29L16 20.4Z" fill={c(t.base)} {...trait} />
          <path d="M9 12.5h.01M14.5 12.5h.01M20 12.5h.01" stroke={c(t.clair)} strokeWidth={3.6} strokeLinecap="round" fill="none" />
          <rect x={14} y={16} width={24} height={16} rx={7} fill={papier} {...trait} />
          <path d="M31.5 31L34.5 38L25 31Z" fill={papier} {...trait} />
          <path d="M31.2 31.4L25.6 31.4" stroke={papier} strokeWidth={1.4} fill="none" />
          <Fin>
            <path d="M19 22.5H33M19 26.5H28" fill="none" stroke={c(t.ombre)} strokeWidth={1.6} strokeLinecap="round" opacity={0.7} />
          </Fin>
        </g>
      );
  }
}
