/** Les couleurs historiques servent aussi aux devoirs et au Dojo. L'identité d'une leçon est plus précise. */
export const coreSubjects = ['maths', 'francais', 'histoire_geo', 'svt', 'anglais', 'physique_chimie'] as const;
export const collegeSubjects = [
  ...coreSubjects, 'emc', 'technologie', 'arts_plastiques', 'education_musicale', 'eps',
  'espagnol', 'allemand', 'italien', 'portugais', 'langue_vivante', 'langue_regionale',
  'latin', 'grec', 'histoire_des_arts', 'chant_choral', 'cultures_europeennes', 'education_aux_medias',
  'enseignement_complementaire',
] as const;
export type LessonSubject = typeof collegeSubjects[number];

export const subjectLabels = {
  maths: 'Maths', francais: 'Français', histoire_geo: 'Histoire-géo', svt: 'SVT', anglais: 'Anglais',
  physique_chimie: 'Physique-chimie', emc: 'Enseignement moral et civique', technologie: 'Technologie',
  arts_plastiques: 'Arts plastiques', education_musicale: 'Éducation musicale', eps: 'EPS',
  espagnol: 'Espagnol', allemand: 'Allemand', italien: 'Italien', portugais: 'Portugais',
  langue_vivante: 'Autre langue vivante', langue_regionale: 'Langue et culture régionales',
  latin: 'Latin', grec: 'Grec ancien', histoire_des_arts: 'Histoire des arts', chant_choral: 'Chant choral',
  cultures_europeennes: 'Langues et cultures européennes', education_aux_medias: 'Éducation aux médias',
  enseignement_complementaire: 'Enseignement complémentaire', autre: 'Autre matière',
} satisfies Record<LessonSubject | 'autre', string>;

export const customSubjectNames = ['langue_vivante', 'langue_regionale', 'enseignement_complementaire'] as const;
export const subjectNamesAllowed = [...customSubjectNames, 'cultures_europeennes'] as const;
export const MAX_DRAFT_SUBJECT_NAME_LENGTH = 40;
export function needsSubjectName(subject: string) {
  return customSubjectNames.some(value => value === subject);
}
export function acceptsSubjectName(subject: string) {
  return subjectNamesAllowed.some(value => value === subject);
}
export function draftSubjectLabel(payload: {subject: keyof typeof subjectLabels; subject_name?: string}) {
  return needsSubjectName(payload.subject) && payload.subject_name ? payload.subject_name : subjectLabels[payload.subject];
}

export const coreColors = {
  maths: 'ROUGE_MATHS', francais: 'BLEU_FRANCAIS', histoire_geo: 'JAUNE_HISTOIRE_GEO', svt: 'VERT_SVT',
  anglais: 'VIOLET_ANGLAIS', physique_chimie: 'ORANGE_PHYSIQUE_CHIMIE',
} as const;
export function lessonColor(subject: LessonSubject): (typeof coreColors)[keyof typeof coreColors] | 'GRIS_AUTRE' {
  return Object.hasOwn(coreColors, subject) ? coreColors[subject as keyof typeof coreColors] : 'GRIS_AUTRE';
}
