import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { PikoFace } from './PikoFace';

export const PIKO_HREF = '/hors-piste/studio/piko';

type Entry = 'visit' | 'create' | 'resume' | 'play' | 'extend' | 'levels' | 'school' | 'duo' | 'audition';

const entries = {
  audition: ['Ton avis a-t-il changé ?', 'Revois tes deux essais. Tu peux les mélanger pour faire une nouvelle version.', 'Revoir mes essais'],
  duo: ['Deux invités au bal de Piko', 'Un détail change. Piko fera-t-il le même geste pour les deux ?', 'Voir le duo'],
  school: ['Le bal des poissons continue', 'Reprends tes exemples et teste ce que Piko a appris.', 'Retrouver mon bal'],
  levels: ['Retrouve ton parcours de Piko', 'Teste-le avec Piko et Pince, modifie-le ou invente un autre parcours.', 'Mes parcours'],
  visit: ['L’île de Piko', 'Piko est un petit axolotl, un animal qui vit dans l’eau. Invente ses réactions et ses parcours. Apprends à vérifier les idées d’une IA, une intelligence artificielle.', 'Voir mon île'],
  create: ['Crée ton jeu avec Piko', 'Piko est un petit axolotl, un animal qui vit dans l’eau. Choisis ce qu’il fait, par exemple quand tu lui donnes son goûter.', 'Créer mon jeu'],
  resume: ['Reprends ton idée pour Piko', 'Tu as commencé une réaction. Retrouve tes choix et teste ton idée.', 'Continuer'],
  play: ['Retrouve ton jeu sur l’île de Piko', 'Rejoue ta création, plonge dans le lagon ou fais fleurir ton île.', 'Jouer'],
  extend: ['Une lettre du lagon pour toi', 'Un ami te demande de changer un détail de ta dernière réaction.', 'Retrouver Piko'],
} as const;

/** L'accès permanent mène à l'île. L’invitation de fin de travail ouvre la création guidée. */
export function PikoDoor({ entry }: { entry: Entry }) {
  const [title, help, action] = entries[entry];
  const create = entry !== 'visit' && entry !== 'play';
  const query = entry === 'school' || entry === 'duo' ? '?bal=1' : entry === 'levels' ? '?parcours=1' : create ? '?creer=1' : '';
  return <Link href={PIKO_HREF + query} prefetch={false}
    className="press flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card border border-kelp/30 bg-kelp-soft p-4 text-ink hover:border-kelp max-[361px]:gap-2 max-[361px]:p-3 sm:px-5">
    <svg viewBox="0 0 124 108" aria-hidden="true" className="w-16 shrink-0 max-[361px]:w-11 sm:w-24">
      <circle cx="62" cy="54" r="51" fill="#abead9"/>
      <path d="M12 63 Q36 52 62 64 T112 63 A51 51 0 0 1 12 63" fill="#62c9c4"/>
      <path d="M25 79q5 4 10 0t10 0m28 11q5-4 10 0m-34 5q3 2 6 0" fill="none" stroke="#fff9dc" strokeWidth="3" strokeLinecap="round"/>
      <g fill="#eafff8" stroke="#fff" strokeWidth="2"><circle cx="30" cy="17" r="5"/><circle cx="45" cy="9" r="2"/><circle cx="106" cy="27" r="3"/></g>
      <g transform="translate(62 51) rotate(-7) scale(.53)"><PikoFace happy={entry === 'play'}/></g>
    </svg>
    <div className="min-w-0 flex-1 basis-36 space-y-1 max-[361px]:basis-0">
      <p className="text-sm font-bold text-kelp max-[361px]:sr-only">{entry === 'visit' ? 'Mon jeu' : 'Travail terminé · Mon jeu'}</p>
      <h2 className="font-display text-xl leading-tight max-[361px]:text-lg sm:text-2xl">{title}</h2>
      <p className="max-w-prose text-[.96rem] leading-snug text-ink-soft max-[361px]:sr-only">{help}</p>
    </div>
    <span className="inline-flex min-h-11 items-center justify-center gap-2 rounded-btn bg-kelp px-4 py-2 font-semibold text-on-kelp max-sm:w-full max-[361px]:px-2">
      {action}<ArrowRight aria-hidden="true" className="size-5 shrink-0"/>
    </span>
  </Link>;
}
