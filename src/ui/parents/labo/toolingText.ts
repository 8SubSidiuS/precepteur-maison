import type { ToolingGapRfcProposal } from '@/ai/schemas/why-trace.schema';
import { plural } from '../format';

/**
 * D'où vient une proposition, pour la pastille d'origine. Avant l'origine « soumise par le parent », le formulaire du Laboratoire
 * écrivait `NIGHTLY_GAP_DETECTOR` avec un identifiant `rfc-auto-…` : c'était le seul code à produire de tels identifiants (le
 * détecteur de la nuit ne crée aucune proposition), donc une telle proposition vient du parent. Les propositions d'exemple de la
 * démonstration (identifiants `rfc-widget-…`) gardent leur origine.
 */
export function rfcOriginOf(rfc: Pick<ToolingGapRfcProposal, 'rfcId' | 'sourceOrigin'>): ToolingGapRfcProposal['sourceOrigin'] {
  return rfc.sourceOrigin === 'NIGHTLY_GAP_DETECTOR' && rfc.rfcId.startsWith('rfc-auto-') ? 'PARENT_SUBMISSION' : rfc.sourceOrigin;
}

/** Seuil du moteur : au moins ce nombre de réglages essayés sans succès avant de proposer un nouvel outil. */
export const MIN_SETTINGS_TRIED = 3;

/**
 * Le titre d'une proposition d'outil, sans son numéro de dossier (« RFC #2 — », « RFC Auto — », « RFC Co-Conception Zoé — »)
 * ni le nom interne du composant entre parenthèses, que « Détails techniques » donne déjà (relevé : « … (jit-codesign-ferry-
 * 1792261802145) » sous les yeux du parent).
 */
export function rfcTitleForParent(title: string): string {
  return title
    .replace(/\s*\(`[^`]*`\)/gu, '')
    .replace(/^RFC Co-Conception\s+(.+?)\s+—\s+/u, 'Outil imaginé par $1 : ')
    .replace(/^RFC(?:\s+Auto|\s+#\d+)?\s+—\s+/u, '')
    .replace(/^Micro-Composant\s+/u, 'Nouvel outil pour ')
    .replace(/Outil Co-Conçu\s*:\s*/u, '')
    .replace(/`/gu, '')
    .trim();
}

/**
 * Ce que le Précepteur répond au parent qui décrit une difficulté, en mots simples. Le moteur écrit son diagnostic en
 * jargon (« Zone d'Ombre Outillée », « +2,35σ », « Palier 4 », « RFC ») et le cite même avec un sujet vide (« sur « » ») :
 * le verdict (`detected`) vient du moteur, la phrase est écrite ici pour le parent.
 */
export function toolingCheckSentence(input: {
  detected: boolean;
  topic: string;
  subject: string;
  longTime: boolean;
  reachedFullAutonomy: boolean;
  settingsTried: number;
}): string {
  const topic = input.topic.trim();
  if (!topic) {
    return 'Indiquez le type d’exercice qui bloque : Précepteur vérifiera alors si un nouvel outil peut aider.';
  }
  const subject = input.subject.trim();
  const where = `« ${topic} »${subject ? ` (${subject})` : ''}`;
  if (input.detected) {
    return `Un nouvel outil peut aider pour ${where} : c’est nettement plus long que d’habitude, et ${input.settingsTried} aides n’ont pas suffi. Vous pouvez ajouter la proposition à la liste.`;
  }
  const missing: string[] = [];
  if (!input.longTime) missing.push('le temps passé reste normal');
  if (input.reachedFullAutonomy) missing.push('votre enfant y arrive déjà sans aide');
  if (input.settingsTried < MIN_SETTINGS_TRIED) {
    missing.push(
      `${input.settingsTried} ${plural(input.settingsTried, 'aide essayée', 'aides essayées')} seulement (il en faut au moins ${MIN_SETTINGS_TRIED})`
    );
  }
  const why = missing.length > 0 ? ` Ici : ${missing.join(' ; ')}.` : '';
  return `Pas besoin d’un nouvel outil pour ${where}.${why} Un nouvel outil est utile quand c’est nettement plus long que d’habitude et qu’au moins ${MIN_SETTINGS_TRIED} aides ont été essayées sans succès.`;
}
