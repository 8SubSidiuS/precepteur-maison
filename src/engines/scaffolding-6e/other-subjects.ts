/**
 * Les matières rangées dans « Autre » (`GRIS_AUTRE`) : celles qui ne sont ni les maths, ni le français, ni l'histoire-géo, ni les
 * sciences, ni l'anglais. Une seule liste de leurs noms, lue par le découpeur (pour écrire « Espagnol » plutôt que « Autre matière » sur
 * la fiche du devoir quand le texte le dit) et par la lecture de la matière d'un devoir reçu sans matière.
 *
 * Sans React ni store.
 */

/** Le libellé d'un devoir de « Autre » dont le texte ne nomme pas la matière. */
export const OTHER_SUBJECT_LABEL = 'Autre matière';

/** Une matière de « Autre » : le nom à montrer, et les façons de l'écrire (source d'expression régulière, sans les bornes de mot). */
export interface OtherSubject {
  label: string;
  names: string;
}

/**
 * (« EMC » n'est pas ici : l'enseignement moral et civique est fait par le professeur d'histoire-géographie, il se range avec elle.
 * La technologie et la physique-chimie non plus : en 6e, elles font avec la SVT le programme « Sciences et technologie ».)
 */
export const OTHER_SUBJECTS: readonly OtherSubject[] = [
  { label: 'Espagnol', names: 'espagnol' },
  { label: 'Allemand', names: 'allemand' },
  { label: 'Italien', names: 'italien' },
  { label: 'Latin', names: 'latin' },
  { label: 'Arts plastiques', names: 'arts?\\s+pla(?:stiques?|\\.)?|arts\\s+visuels' },
  { label: 'Musique', names: '[ée]ducation\\s+musicale|[ée]d\\.?\\s*musicale|musique' },
  { label: 'EPS', names: 'eps|[ée]ducation\\s+physique(?:\\s+et\\s+sportive)?' },
];

const namedIn = (subject: OtherSubject, text: string): boolean =>
  new RegExp(`(?<![\\p{L}])(?:${subject.names})(?![\\p{L}])`, 'iu').test(text);

/**
 * Le nom de la matière d'un devoir de « Autre », quand son texte en nomme une et une seule (« Espagnol : apprendre le vocabulaire »
 * donne « Espagnol »). `null` s'il n'en nomme aucune, ou plusieurs (« arts plastiques : … ; musique : … ») : la fiche garde alors
 * « Autre matière », plutôt qu'un nom pris au hasard.
 */
export function otherSubjectNamedIn(text: string): string | null {
  const named = OTHER_SUBJECTS.filter((subject) => namedIn(subject, text));
  return named.length === 1 ? named[0].label : null;
}
