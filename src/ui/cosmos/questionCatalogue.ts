import type { freeDestinations } from './freeDestinations';
import { earthQuestions } from './modelTopics';

type QuestionId = Exclude<keyof typeof freeDestinations, 'systeme-solaire' | 'galaxies' | 'vol-planetaire'>;

export const skyQuestions = {
  'ciel-local': { art: 'lunaison', label: 'Qui a mangé la Lune ?' },
  marees: { art: 'marees', label: 'Pourquoi la mer monte-t-elle ?' },
  orbites: { art: 'orbites', label: 'Pourquoi les planètes tournent-elles autour du Soleil ?' },
  crepuscule: { art: 'terre', label: 'À quoi ressemble le coucher du Soleil vu de l’espace ?' },
  ballon: { art: 'ballon', label: earthQuestions.ballon },
  'fuseaux-horaires': { art: 'fuseaux', label: 'Quelle heure est-il chez toi ?' },
  'orbite-lune': { art: 'orbite-lune', label: earthQuestions['orbite-lune'] },
  station: { art: 'station', label: earthQuestions.station },
  retour: { art: 'retour', label: earthQuestions.retour },
  bouclier: { art: 'bouclier', label: earthQuestions.bouclier },
  'eclipse-solaire-2026-08-12': { art: 'eclipse-soleil', label: 'Qui cache le Soleil pendant une éclipse ?', date: '12 août 2026' },
  'eclipse-lunaire-2025-03-14': { art: 'eclipse-lune', label: 'Pourquoi la Lune devient-elle rouge ?', date: '14 mars 2025' },
  saisons: { art: 'saisons', label: 'Pourquoi est-ce l’été ici et l’hiver ailleurs ?' },
  cometes: { art: 'cometes', label: 'Pourquoi les comètes ont-elles des queues ?' },
  'matiere-noire': { art: 'matiere-noire', label: 'Comment repérer la matière noire si on ne la voit pas ?' },
  m31: { art: 'andromede', label: 'Notre galaxie va-t-elle rencontrer Andromède ?' },
  'lunation-2026-05': { art: 'lunaison', label: 'Phases de la Lune en mai et juin 2026' },
} as const satisfies Record<QuestionId, { art: string; label: string; date?: string }>;

export function isSkyQuestion(id: string): id is QuestionId {
  return Object.hasOwn(skyQuestions, id);
}

export const skyQuestionIds = Object.keys(skyQuestions).filter(isSkyQuestion);
