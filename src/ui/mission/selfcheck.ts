import type { MonoconsigneStep } from '@/ai/schemas/monoconsigne.schema';
import { mentionsVerb, tokenLabel } from './text';

/**
 * Indice local de secours pour les réponses sans corrigé ni relecture autorisée. Après la réponse de l'enfant
 * il ne dit ni « juste » ni « faux » : il propose UNE vérification rapide et utile, la plus pertinente pour cette
 * étape. Aucune vérification ne contient de résultat.
 * Ordre : un ordre de grandeur (si l'étape est une opération simple), l'unité (si l'énoncé en donne une et que la
 * réponse n'en a pas), les données de l'énoncé (si l'étape en a plusieurs), sinon la relecture de la question.
 */

export type OwnCheckKind = 'order' | 'unit' | 'data' | 'reread';

export interface OwnCheck {
  kind: OwnCheckKind;
  text: string;
}

/** Unités de mesure dont l'oubli change la réponse (pas « billes » ni « élèves », qui ne sont pas des unités). */
const MEASURE_UNIT = /^(?:km|hm|dam|m|dm|cm|mm|kg|g|mg|t|€|euros?|%|h|min|s|l|cl|ml|litres?|minutes?|heures?|secondes?)$/iu;

const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;
/** Une opération entre deux nombres simples, avec ou sans verbe devant (« Calcule 3 + 4 »), rien d'autre. */
const SIMPLE_OPERATION = new RegExp(`^(?:\\p{L}[\\p{L}\\s'’-]*?\\s+)?${NUMBER}\\s*([+\\-−×÷*:xX])\\s*${NUMBER}$`, 'u');

function toNumber(text: string): number {
  return Number(text.replace(',', '.'));
}

/** L'ordre de grandeur d'une opération simple, ou `null` quand on ne peut rien affirmer sans risque. */
function orderOfMagnitude(instruction: string): string | null {
  const match = instruction.trim().replace(/[.?!\s]+$/u, '').match(SIMPLE_OPERATION);
  if (!match) return null;
  const [, aText, symbol, bText] = match;
  const a = toNumber(aText);
  const b = toNumber(bText);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) return null;
  const biggest = a >= b ? aText : bText;
  if (symbol === '+') return `une addition donne un résultat plus grand que ${biggest}`;
  if ((symbol === '-' || symbol === '−') && a > b) return `une soustraction donne un résultat plus petit que ${aText}`;
  if ((symbol === '×' || symbol === '*' || /[xX]/u.test(symbol)) && a > 1 && b > 1) {
    return `une multiplication donne un résultat plus grand que ${biggest}`;
  }
  if ((symbol === '÷' || symbol === ':') && a > b && b > 1) return `une division donne un résultat plus petit que ${aText}`;
  return null;
}

/** L'unité de mesure de la dernière donnée de l'étape qui en porte une (« 48 m » → « m »). */
function measureUnitOf(tokens: string[]): string | null {
  for (const token of [...tokens].reverse()) {
    const unit = token.trim().match(/^\d[\d\s.,]*\s*([\p{L}€%]+)$/u)?.[1];
    if (unit && MEASURE_UNIT.test(unit)) return unit;
  }
  return null;
}

function joinWithAnd(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`;
}

const READING_PROMPTS = new Map([
  ['justifie', 'As-tu donné une raison pour expliquer ta réponse ?'],
  ['compare', 'As-tu indiqué ce qui se ressemble ou ce qui change ?'],
  ['conjugue', 'Ton verbe s’accorde-t-il avec le sujet au temps demandé ?'],
  ['relève', 'As-tu repris les mots exacts du texte ?'],
  ['décris', 'Tes mots permettent-ils d’imaginer ce que tu décris ?'],
  ['explique', 'Quelqu’un qui lit ta réponse peut-il comprendre ton idée ?'],
]);

export function buildOwnCheck(params: {
  /** La consigne affichée, sans préfixe (« Calcule 3 + 4 »). */
  instruction: string;
  verb: string;
  /** Le verbe est écrit dans la consigne. */
  verbInText: boolean;
  /** Les données de l'étape, déjà nettoyées (« 3/4 », « 48 m »). */
  tokens: string[];
  /** La réponse de l'enfant, nettoyée. */
  answer: string;
  /** Consigne relue par le parent : ses données ne sont pas une liste de valeurs toutes obligatoires. */
  reviewedInstruction?: boolean;
}): OwnCheck {
  // Une date ou un nombre à traduire n’est pas une opération à calculer.
  if (/^(?:traduis|traduire|translate)\b/iu.test(params.instruction.trim())) {
    return { kind: 'reread', text: 'Ta traduction garde-t-elle le même sens ?' };
  }
  const order = orderOfMagnitude(params.instruction);
  if (order) {
    return { kind: 'order', text: `Pour vérifier : ${order}. C’est le cas de ta réponse ?` };
  }

  const unit = measureUnitOf(params.tokens);
  const answerHasUnit = /[\p{L}€%]/u.test(params.answer);
  if (params.reviewedInstruction) {
    // Une conversion demande une unité de sortie : recopier l'unité d'entrée serait trompeur.
    // Aucune valeur n'est calculée et aucune réponse n'est déclarée correcte ici.
    const requestedUnits = [...new Set(Array.from(params.instruction.matchAll(/\ben\s+([\p{L}€%]+)/giu), (match) => match[1])
      .filter((candidate) => MEASURE_UNIT.test(candidate)))];
    const conversion = /\bconvert|\bexprime|\bconversion/iu.test(params.instruction);
    if ((unit || requestedUnits.length > 0 || conversion) && /\d/u.test(params.answer) && !answerHasUnit) {
      return { kind: 'unit', text: requestedUnits.length === 1
        ? `Regarde l’unité demandée dans la consigne : « ${requestedUnits[0]} ». L’as-tu indiquée dans ta réponse ?`
        : 'Regarde l’unité demandée dans la consigne. L’as-tu indiquée dans ta réponse ?' };
    }
    if (conversion) {
      return { kind: 'unit', text: 'Vérifie ta conversion : as-tu gardé la même quantité et utilisé l’unité demandée dans la consigne ?' };
    }
  }
  if (unit && /\d/u.test(params.answer) && !answerHasUnit) {
    return { kind: 'unit', text: `Regarde l’unité : l’énoncé parle de « ${unit} ». Ta réponse en a-t-elle une ?` };
  }

  // Seules des données chiffrées se vérifient ainsi : un titre ou un nom propre (« Le Cancre ») n'est pas une donnée à utiliser.
  const tokens = params.tokens.filter((token) => /\d/u.test(token)).slice(0, 3);
  if (tokens.length >= 2) {
    return { kind: 'data', text: params.reviewedInstruction
      ? 'Relis la consigne : as-tu choisi les données utiles à cette étape ?'
      : `As-tu utilisé ${joinWithAnd(tokens)} ?` };
  }

  if (params.verbInText) {
    const prompt = READING_PROMPTS.get(params.verb.toLowerCase());
    return { kind: 'reread', text: prompt ?? 'Ta réponse donne-t-elle ce que demande la consigne ?' };
  }
  return { kind: 'reread', text: 'Relis la question : ta réponse dit-elle bien ce qu’on cherche ?' };
}

/** Conserver la consigne réellement vue (y compris la version courte) dans
 * l’écran de relecture. Le cahier ne reçoit que la réponse de l’enfant. */
export function notedAnswer(step: MonoconsigneStep, instruction: string, answer: string, reviewedInstruction: boolean) {
  const check: OwnCheck = step.selfCheck ? { kind: 'reread', text: step.selfCheck } : buildOwnCheck({
    instruction,
    verb: step.actionVerbDetected,
    verbInText: mentionsVerb(instruction, step.actionVerbDetected),
    tokens: step.extractedDataTokens.map(tokenLabel),
    answer,
    reviewedInstruction,
  });
  return { answer, instruction, check };
}
