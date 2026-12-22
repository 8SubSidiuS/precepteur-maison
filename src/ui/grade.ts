/**
 * La classe de l'enfant : reconnaissance d'une classe écrite librement par le parent, cycle (primaire,
 * collège, lycée) et matières qu'on peut proposer pour « Ajouter un devoir ».
 * Fonctions pures, sans React ni store (testables).
 *
 * Les matières nommées couvrent le collège. « Autre » accueille notamment les arts, l’EPS et les autres langues.
 * Au primaire, on propose les matières adaptées à la classe, ainsi qu’« Autre » pour « Questionner le monde »
 * ou les autres devoirs.
 */

import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import { SUBJECT_ORDER } from '@/stores/subjectOrder';

/** Les classes proposées par la rencontre (liste déroulante du parent), de la plus jeune à la plus âgée. */
export const GRADES = ['CP', 'CE1', 'CE2', 'CM1', 'CM2', '6e', '5e', '4e', '3e', '2nde', '1re', 'Tle'] as const;

export type GradeId = (typeof GRADES)[number];
export type SchoolCycle = 'primaire' | 'college' | 'lycee';

/**
 * Classe la plus probable pour un âge (le parent peut toujours la changer) : CP à 6 ans, puis une classe par an
 * jusqu'à la Terminale, où l'on range un enfant de 17 ans ou plus (l'âge va jusqu'à 18 ans).
 */
export function gradeForAge(age: number): string {
  if (age <= 6) return 'CP';
  return GRADES[Math.min(GRADES.length - 1, age - 6)];
}

/** Minuscules, sans accents ni ponctuation ni espaces : « 6ème », « 6 eme » et « Sixième » se rejoignent. */
function squash(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const GRADE_PATTERNS: Array<[GradeId, RegExp]> = [
  ['CP', /^(cp|courspreparatoire)$/],
  ['CE1', /^(ce1|courselementaire1)$/],
  ['CE2', /^(ce2|courselementaire2)$/],
  ['CM1', /^(cm1|coursmoyen1)$/],
  ['CM2', /^(cm2|coursmoyen2)$/],
  ['6e', /^(6|6e|6eme|6ieme|sixieme)$/],
  ['5e', /^(5|5e|5eme|5ieme|cinquieme)$/],
  ['4e', /^(4|4e|4eme|4ieme|quatrieme)$/],
  ['3e', /^(3|3e|3eme|3ieme|troisieme)$/],
  ['2nde', /^(2nde|2de|2nd|2ndegt|seconde)$/],
  ['1re', /^(1re|1ere|premiere)$/],
  ['Tle', /^(tle|term|terminale)$/],
];

/** Reconnaît une classe écrite librement (« 6ème », « ce 1 », « Sixième »). `null` si on ne la reconnaît pas. */
export function parseGrade(raw: string | null | undefined): GradeId | null {
  if (!raw) return null;
  const key = squash(raw);
  if (!key) return null;
  return GRADE_PATTERNS.find(([, pattern]) => pattern.test(key))?.[0] ?? null;
}

export function cycleOf(grade: GradeId): SchoolCycle {
  if (grade === 'CP' || grade === 'CE1' || grade === 'CE2' || grade === 'CM1' || grade === 'CM2') return 'primaire';
  if (grade === '6e' || grade === '5e' || grade === '4e' || grade === '3e') return 'college';
  return 'lycee';
}

/**
 * La classe à retenir : celle que le parent a saisie si on la reconnaît, sinon celle qu'on déduit de l'âge,
 * sinon `null` (on ne sait pas : mieux vaut tout proposer que cacher une matière).
 */
export function resolveGrade(raw: string | null | undefined, age?: number | null): GradeId | null {
  const parsed = parseGrade(raw);
  if (parsed) return parsed;
  if (typeof age === 'number' && Number.isFinite(age)) return parseGrade(gradeForAge(age));
  return null;
}

/** L'ordre historique : les cinq premières touches ne changent pas au collège ; Physique-chimie précède « Autre ». */
export const ALL_HOMEWORK_SUBJECTS: readonly SubjectBridgeColor[] = SUBJECT_ORDER;

/**
 * Les matières proposées par classe. « Autre » reste en dernier.
 * - CP : Maths, Français, Autre.
 * - CE1 à CM2 : Maths, Français, Anglais, Autre.
 * - Collège, lycée et classe inconnue : toutes les matières.
 */
export function homeworkSubjectsForGrade(raw: string | null | undefined, age?: number | null): SubjectBridgeColor[] {
  const grade = resolveGrade(raw, age);
  if (!grade) return [...ALL_HOMEWORK_SUBJECTS];
  if (cycleOf(grade) !== 'primaire') return [...ALL_HOMEWORK_SUBJECTS];
  return grade === 'CP' ? ['ROUGE_MATHS', 'BLEU_FRANCAIS', 'GRIS_AUTRE'] : ['ROUGE_MATHS', 'BLEU_FRANCAIS', 'VIOLET_ANGLAIS', 'GRIS_AUTRE'];
}
