/**
 * Passerelle entre les matières « Ponts-Couleurs » du kit (`SubjectBridgeColor`)
 * et les libellés longs utilisés par le radar d'horizon et les copies corrigées.
 */

import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import type { UpcomingExamHorizonItem } from '@/engines/daily-life/horizon-radar';
import { examTopicInfo, type ExamTopic } from '@/engines/daily-life/exam-subject';
import { otherSubjectNamedIn } from '@/engines/scaffolding-6e/other-subjects';
import { SUBJECT_ORDER } from '@/stores/subjectOrder';
import { de } from '@/ui/text';

export type ExamSubject = UpcomingExamHorizonItem['subject'];

/**
 * Ordre d'affichage stable des matières d'un contrôle ou d'une copie (une seule liste, dans `@/stores/subjectOrder`) : les six
 * matières à couleur dédiée, puis « Autre » (un contrôle d'espagnol ou de musique s'annonce et se prépare comme les autres).
 */
export { SUBJECT_ORDER };

/** Le libellé d'un contrôle ou d'une copie qui n'est d'aucune des six matières à couleur dédiée. */
export const OTHER_EXAM_SUBJECT = 'Autre matière' satisfies ExamSubject;

const TO_EXAM_SUBJECT: Record<SubjectBridgeColor, ExamSubject> = {
  ROUGE_MATHS: 'Mathématiques',
  BLEU_FRANCAIS: 'Français',
  JAUNE_HISTOIRE_GEO: 'Histoire-Géographie',
  VERT_SVT: 'SVT',
  VIOLET_ANGLAIS: 'Anglais',
  ORANGE_PHYSIQUE_CHIMIE: 'Physique-chimie',
  GRIS_AUTRE: OTHER_EXAM_SUBJECT,
};

export function examSubjectFromBridge(color: SubjectBridgeColor): ExamSubject {
  return TO_EXAM_SUBJECT[color];
}

/** Un libellé que cette version ne connaît pas (une matière d'une version plus récente) donne « Autre » : il se lisait « Anglais ». */
export function bridgeFromExamSubject(subject: ExamSubject): SubjectBridgeColor {
  const entry = (Object.entries(TO_EXAM_SUBJECT) as Array<[SubjectBridgeColor, ExamSubject]>).find(
    ([, label]) => label === subject
  );
  return entry ? entry[0] : 'GRIS_AUTRE';
}

const SHORT_LABEL: Record<ExamSubject, string> = {
  Mathématiques: 'Maths',
  Français: 'Français',
  'Histoire-Géographie': 'Histoire-Géo',
  SVT: 'SVT',
  Anglais: 'Anglais',
  'Physique-chimie': 'Physique-chimie',
  'Autre matière': 'Autre',
};

/**
 * Le nom qu'un contrôle ou une copie de « Autre matière » donne lui-même à sa matière, lu dans son sujet ou son titre
 * (« Espagnol : la familia » donne « Espagnol »). `undefined` pour les six autres matières, ou quand le sujet n'en nomme aucune :
 * la pastille dit alors « Autre matière ».
 */
export function ownSubjectName(subject: string, topic: string): string | undefined {
  return subject === OTHER_EXAM_SUBJECT ? (otherSubjectNamedIn(topic) ?? undefined) : undefined;
}

/**
 * « de Maths », « d’Histoire-Géo », « d’Anglais » (noms courts de `SHORT_LABEL`) : l'élision vient de l'utilitaire partagé `de`.
 * Pour « Autre matière » : le nom que le sujet donne (« d’Espagnol »), sinon « d’une autre matière » (jamais « d’Autre »).
 */
export function deSubject(subject: ExamSubject, topic = ''): string {
  if (subject === OTHER_EXAM_SUBJECT) return deOtherSubject(topic);
  return de(SHORT_LABEL[subject]);
}

/** Comme `deSubject`, avec le nom long de la matière (« de Mathématiques », « d’Histoire-Géographie »), pour l'Espace Parents. */
export function deExamSubject(subject: string, topic = ''): string {
  if (subject === OTHER_EXAM_SUBJECT) return deOtherSubject(topic);
  return de(subject);
}

export function examOwnLabel(exam: ExamTopic) {
  const {lessonSubject, subject} = examTopicInfo(exam);
  return lessonSubject ? subject : ownSubjectName(exam.subject, exam.topicTitleFr);
}

export function examPhrase(exam: UpcomingExamHorizonItem, parent = false) {
  const label = examOwnLabel(exam);
  if (label) return de(label);
  return parent ? deExamSubject(exam.subject, exam.topicTitleFr) : deSubject(exam.subject, exam.topicTitleFr);
}

function deOtherSubject(topic: string): string {
  const named = otherSubjectNamedIn(topic);
  return named ? de(named) : 'd’une autre matière';
}

/** Le titre d'un contrôle ou d'une copie dont l'enfant n'a pas dit le sujet : « Contrôle de Maths » ; « Contrôle » pour « Autre ». */
export function untitledExamTitle(color: SubjectBridgeColor, subjectLabel: string): string {
  return color === 'GRIS_AUTRE' ? 'Contrôle' : `Contrôle ${de(subjectLabel)}`;
}
