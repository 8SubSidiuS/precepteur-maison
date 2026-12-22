import { contentFingerprint } from '@/shared/contentFingerprint';
import type { Echo20sFlashChallenge } from './echo-scheduler';

const canonical = (s: string) => s.normalize('NFC').replaceAll('’', "'").trim().replace(/\s+/gu,' ').toLowerCase();

// Les distracteurs et leur ordre ne sont pas un nouvel exercice. Un tableau
// différent, en revanche, peut changer les données d'une même consigne.
export function questionIdentity(prompt: string, solutions: string[], data?: unknown) {
  return contentFingerprint([JSON.stringify([canonical(prompt), solutions.map(canonical).sort(), data])]);
}

export function echoIdentity(e: Echo20sFlashChallenge) {
  return questionIdentity(e.question20sFr, e.options.filter(o => o.isCorrect).map(o => o.labelFr),
    e.lessonReview?.support?.content);
}
