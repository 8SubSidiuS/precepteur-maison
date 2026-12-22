import { BookOpen, Calculator, FlaskConical, Globe2, Languages, Leaf, Shapes } from 'lucide-react';
import type { ReactNode } from 'react';
import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import { Emblem, EMBLEM_OF } from '@/ui/illustrations/lecons/emblems';
import { cn } from '@/ui/cn';

/**
 * Couleurs de matières (« Ponts-Couleurs » du collège) adoucies pour la palette
 * Cartes & Horizons : on garde le code couleur scolaire sans rouge d'alarme.
 */
export const SUBJECTS: Record<
  SubjectBridgeColor,
  { label: string; short: string; color: string; soft: string; icon: ReactNode }
> = {
  ROUGE_MATHS: {
    label: 'Mathématiques',
    short: 'Maths',
    color: 'var(--c-buoy)',
    soft: 'var(--c-buoy-soft)',
    icon: <Calculator aria-hidden="true" />,
  },
  BLEU_FRANCAIS: {
    label: 'Français',
    short: 'Français',
    color: 'var(--c-cap)',
    soft: 'var(--c-cap-soft)',
    icon: <BookOpen aria-hidden="true" />,
  },
  JAUNE_HISTOIRE_GEO: {
    label: 'Histoire-Géo',
    short: 'Histoire-Géo',
    color: 'var(--c-wax)',
    soft: 'var(--c-wax-soft)',
    icon: <Globe2 aria-hidden="true" />,
  },
  ORANGE_PHYSIQUE_CHIMIE: {
    label: 'Physique-chimie', short: 'Physique-chimie', color: 'var(--c-copper)',
    soft: 'var(--c-copper-soft)', icon: <FlaskConical aria-hidden="true" />,
  },
  VERT_SVT: {
    label: 'SVT',
    short: 'SVT',
    color: 'var(--c-kelp)',
    soft: 'var(--c-kelp-soft)',
    icon: <Leaf aria-hidden="true" />,
  },
  VIOLET_ANGLAIS: {
    label: 'Anglais',
    short: 'Anglais',
    color: 'var(--c-lilac)',
    soft: 'var(--c-lilac-soft)',
    icon: <Languages aria-hidden="true" />,
  },
  // Espagnol, arts plastiques, musique, EPS, vie de classe : une teinte neutre, qui ne se confond avec aucune des six couleurs.
  GRIS_AUTRE: {
    label: 'Autre matière',
    short: 'Autre',
    color: 'var(--c-ink-soft)',
    soft: 'var(--c-bg-deep)',
    icon: <Shapes aria-hidden="true" />,
  },
};

/** Une matière que cette version ne connaît pas (copie ou astuce venue d'une version plus récente) : une pastille neutre, pas un plantage. */
const MATIERE_INCONNUE = {
  label: 'Autre matière',
  short: 'Autre',
  color: 'var(--c-ink-soft)',
  soft: 'var(--c-bg-deep)',
  icon: <BookOpen aria-hidden="true" />,
};

/** Ce qu'une pastille sait afficher : une matière connue, ou `AUTRE` quand le libellé n'en désigne aucune. */
export type SubjectKey = SubjectBridgeColor | 'AUTRE';

function metaOf(subject: SubjectKey) {
  return Object.prototype.hasOwnProperty.call(SUBJECTS, subject) ? SUBJECTS[subject as SubjectBridgeColor] : MATIERE_INCONNUE;
}

/**
 * Libellé matière depuis un texte libre (ex. « Histoire-Géographie » du radar). Un libellé qui ne ressemble à aucune matière
 * connue (une matière d'une version plus récente) donne `AUTRE`, une pastille neutre : il se lisait « Anglais ».
 */
export function subjectFromLabel(label: string): SubjectKey {
  const l = label.toLowerCase();
  if (l.includes('math')) return 'ROUGE_MATHS';
  if (l.includes('fran')) return 'BLEU_FRANCAIS';
  if (l.includes('hist') || l.includes('géo') || l.includes('geo')) return 'JAUNE_HISTOIRE_GEO';
  if (/^\s*(?:physique(?:[-\s]+chimie)?|chimie|sciences?\s+physiques?)\s*$/u.test(l)) return 'ORANGE_PHYSIQUE_CHIMIE';
  if (l.includes('svt') || l.includes('scien')) return 'VERT_SVT';
  if (l.includes('angl') || l.includes('english')) return 'VIOLET_ANGLAIS';
  // « Autre matière » : le contrôle ou la copie d'espagnol, d'arts plastiques, de musique, d'EPS.
  if (l.trim() === 'autre matière' || l.trim() === 'autre') return 'GRIS_AUTRE';
  return 'AUTRE';
}

/**
 * Le nom à montrer pour la matière d'un devoir. Un devoir de « Autre » qui nomme lui-même sa matière (`subjectLabel` : « Espagnol »,
 * « EPS ») s'annonce par ce nom, pas par « Autre » ; les six autres matières gardent toujours leur libellé (court ou long).
 */
export function subjectNameOf(subject: SubjectKey, ownLabel?: string, short = false): string {
  const meta = metaOf(subject);
  const own = ownLabel?.trim();
  // (Un devoir de « Autre » dont on ne connaît pas la matière s'appelle lui-même « Autre matière » : le nom court reste alors « Autre ».)
  if (subject === 'GRIS_AUTRE' && own && own !== meta.label) return own;
  return short ? meta.short : meta.label;
}

export function SubjectBadge({
  subject,
  className,
  short,
  ownLabel,
}: {
  subject: SubjectKey;
  className?: string;
  short?: boolean;
  /** Le nom que le devoir donne lui-même à sa matière (`subjectLabel`) : il ne se lit que pour « Autre », voir `subjectNameOf`. */
  ownLabel?: string;
}) {
  const meta = metaOf(subject);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-chip px-2.5 py-1 text-[0.78rem] font-semibold leading-none text-ink',
        className
      )}
      style={{ background: meta.soft }}
    >
      <span className="[&>svg]:size-[1.05em]" style={{ color: meta.color }}>
        {meta.icon}
      </span>
      {subjectNameOf(subject, ownLabel, short)}
    </span>
  );
}

/** L’objet de la carte des escales reste reconnaissable d’une page à l’autre.
 * Le pictogramme de la matière reste disponible pour les formats minuscules. */
export function SubjectDot({ subject, size = 44 }: { subject: SubjectKey; size?: number }) {
  const meta = metaOf(subject);
  const kind = subject !== 'GRIS_AUTRE' && subject !== 'AUTRE' && Object.hasOwn(EMBLEM_OF, subject)
    ? EMBLEM_OF[subject] : null;
  return (
    <span
      aria-hidden="true"
      className="subject-object inline-flex shrink-0 items-center justify-center rounded-[30%]"
      style={{ width: `var(--subject-size, ${size}px)`, aspectRatio: '1', backgroundColor: meta.soft, color: meta.color }}
    >
      {kind && size >= 32 ? (
        <svg className="il size-[80%]" data-detail="silhouette" viewBox="-2 -3 44 46" focusable="false">
          <Emblem kind={kind} color={meta.color} />
        </svg>
      ) : <span className="size-1/2 [&>svg]:size-full">{meta.icon}</span>}
    </span>
  );
}
