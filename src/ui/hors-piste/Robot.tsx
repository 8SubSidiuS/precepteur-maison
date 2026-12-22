/**
 * Le robot du dossier « béni-oui-oui » : un petit compagnon à écran sombre, sympathique dans les deux humeurs, jamais effrayant.
 * Flatteur : yeux rieurs (deux arcs), grand sourire, joues roses, un cœur sur la poitrine, une ampoule dorée. Critique : yeux ronds
 * et attentifs, un sourcil levé, sourire en coin, un écusson de bouclier, une ampoule verte. Aucun sourcil en colère.
 *
 * Gouache économe : coque blanche en trois valeurs (lumière à gauche, base, ombre à droite), contour fin de la teinte d'ombre,
 * écran de `capEncre` (fixe dans les trois thèmes : le visage se lit toujours). Rôles seulement ; décor `aria-hidden`.
 */

import { cn } from '@/ui/cn';
import { Boite, cheminCoeur, Decor, gerbe, lighten, mix, R, traitDe } from '@/ui/illustrations/atelier';

const ROND = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Le robot dessiné dans une boîte de 120 × 112 (à placer dans un `<svg>` ou un `<g>`). */
export function RobotFigure({ humeur }: { humeur: 'flatteur' | 'critique' }) {
  const flatteur = humeur === 'flatteur';
  const ampoule = flatteur ? R.lumiere : lighten(R.vert, 30);
  const yeux = flatteur ? R.lueur : R.ecume;
  const coque = R.mur;
  const bleu = R.mer2;
  const ecran = R.capEncre;
  const joue = mix(R.rougeClair, 72, R.capEncre);
  return (
    <g data-humeur={humeur}>
      {/* l'antenne et son ampoule */}
      <path d="M60 19V11" stroke={traitDe(R.metal)} strokeWidth={3.6} strokeLinecap="round" fill="none" />
      <path d="M60 19V11" stroke={R.metal} strokeWidth={2} strokeLinecap="round" fill="none" />
      <circle cx={60} cy={7.4} r={5.6} fill={ampoule} stroke={traitDe(ampoule)} strokeWidth={0.9} />
      <circle cx={58.2} cy={5.6} r={1.9} fill={lighten(ampoule, 60)} />
      {/* les oreilles : deux petits modules à la teinte du corps */}
      <Boite x={11} y={40} w={10.6} h={22} r={5} couleur={bleu} />
      <Boite x={98.4} y={40} w={10.6} h={22} r={5} couleur={bleu} />
      {/* le cou et le corps */}
      <rect x={46} y={78} width={28} height={9} rx={3} fill={R.metal} stroke={traitDe(R.metal)} strokeWidth={0.9} />
      <rect x={32} y={84.4} width={56} height={25} rx={11} fill={bleu} stroke={traitDe(bleu)} strokeWidth={0.9} />
      <path d="M34 98C34 91 39 87.4 45 87.2H58" stroke={lighten(bleu, 36)} strokeWidth={2.6} strokeLinecap="round" fill="none" />
      <path d="M78 87.4C85 89 87.4 93 87.4 98C87.4 104.6 83 108 77 108.4H72C80 106 84 102 84 97C84 92 82 89.4 78 87.4Z" fill={mix('black', 20, bleu)} />
      {flatteur ? (
        <path d={cheminCoeur(60, 98.4, 6.6)} fill={R.rouge} stroke={traitDe(R.rouge)} strokeWidth={0.8} {...ROND} />
      ) : (
        <path d="M60 90L68.4 93.2V98.6C68.4 103 64.6 105.6 60 107C55.4 105.6 51.6 103 51.6 98.6V93.2Z" fill={R.vert} stroke={traitDe(R.vert)} strokeWidth={0.8} {...ROND} />
      )}
      {/* la tête : coque en trois valeurs */}
      <rect x={21} y={18} width={78} height={62} rx={22} fill={coque} stroke={traitDe(R.murOmbre)} strokeWidth={0.9} />
      <path d="M26.6 44C26.6 31 33 24 45.6 22.6" stroke={lighten(coque, 40)} strokeWidth={3} strokeLinecap="round" fill="none" />
      <path d="M77 18Q99 18 99 40V58Q99 80 77 80Q92 76 92 58V40Q92 22 77 18Z" fill={R.murOmbre} />
      <rect x={29} y={26} width={62} height={46} rx={17} fill={ecran} stroke={traitDe(R.murOmbre)} strokeWidth={0.8} />
      <path d="M36 32Q60 25.6 84 32" stroke={mix('white', 12, ecran)} strokeWidth={2} strokeLinecap="round" fill="none" />
      {flatteur ? (
        <g fill="none" strokeLinecap="round">
          <path d="M37.6 50q7.2-10.4 14.4 0M68 50q7.2-10.4 14.4 0" stroke={yeux} strokeWidth={4.2} />
          <path d="M46 57.4q14 15 28 0" stroke={yeux} strokeWidth={3.4} />
          <circle cx={37.2} cy={59} r={4.4} fill={joue} stroke="none" />
          <circle cx={82.8} cy={59} r={4.4} fill={joue} stroke="none" />
        </g>
      ) : (
        <g strokeLinecap="round">
          <circle cx={46} cy={50.6} r={6.6} fill={yeux} />
          <circle cx={74} cy={50.6} r={6.6} fill={yeux} />
          <circle cx={47.6} cy={51.6} r={2.8} fill={ecran} />
          <circle cx={75.6} cy={51.6} r={2.8} fill={ecran} />
          <circle cx={44.4} cy={48} r={1.5} fill={lighten(yeux, 60)} />
          <circle cx={72.4} cy={48} r={1.5} fill={lighten(yeux, 60)} />
          <path d="M38.4 39.4H54" stroke={yeux} strokeWidth={2.8} fill="none" />
          <path d="M65.6 37.4Q74 33.6 82.4 38" stroke={yeux} strokeWidth={2.8} fill="none" />
          <path d="M51 62.6Q60 67 69 62" stroke={yeux} strokeWidth={3.2} fill="none" />
        </g>
      )}
      {flatteur ? (
        <path d={gerbe([[13, 21, 5], [106, 13, 3.4]])} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.5} />
      ) : (
        <path d={gerbe([[106, 15, 3.4]])} fill={lighten(R.vert, 30)} />
      )}
    </g>
  );
}

export function Robot({ humeur, className }: { humeur: 'flatteur' | 'critique'; className?: string }) {
  return (
    <Decor kind="objet" viewBox="0 0 120 112" className={cn('block h-auto w-full overflow-hidden rounded-xl', className)}>
      <RobotFigure humeur={humeur} />
      <image href={`/illustrations/gouache-v1/hp-robot-${humeur}.webp`} width="120" height="112" preserveAspectRatio="xMidYMid slice" />
    </Decor>
  );
}
