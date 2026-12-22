/**
 * Aides de mise en forme de l'Espace Parents (fonctions pures, testées).
 * Les moteurs écrivent leurs textes avec des emojis, des balises techniques et le prénom
 * du cas pilote : on les nettoie et on les personnalise ici, sans toucher aux moteurs.
 */

import { que, withFirstOrdinal } from '@/ui/text';
import { frenchClockText } from '@/ui/lib/heure';
import { applyJargonRules } from './jargon';

const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu;

/**
 * Retire les emojis et normalise les espaces. Un texte absent (« undefined », « null », un nombre : un enregistrement d'une
 * autre version, un fichier modifié) devient un texte vide au lieu de faire planter la page qui l'affiche.
 */
export function stripEmoji(text: string): string {
  if (typeof text !== 'string') return '';
  return text.replace(EMOJI, '').replace(/[ \t]{2,}/g, ' ').trim();
}

const ELISIONS: Record<string, string> = {
  d: 'de',
  qu: 'que',
  lorsqu: 'lorsque',
  puisqu: 'puisque',
  jusqu: 'jusque',
};

/** Le prénom élide-t-il la conjonction qui le précède ? La règle est celle de `ui/text.ts` (h aspiré : « que Hugo »). */
function elidesBefore(name: string): boolean {
  return que(name).startsWith('qu’');
}

/** Remplace le prénom du cas pilote par celui de l'enfant (avec l'élision : « d’EleveModele » → « de Karim »). */
export function personalize(text: string, childName: string): string {
  const name = childName.trim() || 'votre enfant';
  return text
    .replace(/\b(d|qu|lorsqu|puisqu|jusqu)[’']EleveModele\b/gi, (_match: string, head: string) => {
      if (elidesBefore(name)) return `${head}’${name}`;
      const full = ELISIONS[head.toLowerCase()] ?? head;
      return `${head[0] === head[0].toUpperCase() ? full[0].toUpperCase() + full.slice(1) : full} ${name}`;
    })
    .replace(/\b([lL])[’']EleveModele\b/g, (_m, l: string) => `${l}a ${name}`)
    .replace(/\bEleveModele\b/g, name);
}

/**
 * Retire le tutoiement adressé à « Papa » dans les textes de moments fierté :
 * « Papa, à ton avis… » devient « À ton avis… » ou « Maman, à ton avis… » selon le surnom.
 */
export function addressParent(text: string, nickname: string): string {
  const nick = nickname.trim();
  if (nick) return text.replace(/\bPapa\b/g, nick);
  return text
    .replace(/(«\s*)Papa,\s*(\p{L})/gu, (_m, quote: string, letter: string) => `${quote}${letter.toUpperCase()}`)
    .replace(/\bton père\b/g, 'toi')
    .replace(/\bPapa\b/g, 'vous');
}

export interface SplitTag {
  tag: string | null;
  body: string;
}

/** Sépare une éventuelle balise technique en tête (« [Cas A — …] ») du reste du message. */
export function splitTag(text: string): SplitTag {
  const cleaned = stripEmoji(text);
  const match = cleaned.match(/^\[([^\]]+)\]\s*(.*)$/s);
  if (!match) return { tag: null, body: cleaned };
  return { tag: match[1].trim(), body: match[2].trim() };
}

/**
 * Remplace le jargon des moteurs par des mots courants (« TTFK » → « temps de démarrage », « Z-score contextuel = -1.47 »
 * → « démarrage bien plus rapide que prévu ce soir »). Les règles vivent dans `jargon.ts`.
 */
export function simplifyJargon(text: string): string {
  return applyJargonRules(text);
}

/** Retire le préfixe technique d'un titre de version (« feat(genome-x): … » devient « … »). */
export function cleanCommitTitle(title: string): string {
  // Un profil d’avant garde « réglages de départ à confirmer » : le parent n’a rien à confirmer, on ne le lui demande pas.
  return title.replace(/^[a-z]+\([^)]*\):\s*/i, '').replace(/^(réglages de départ) à confirmer$/iu, '$1').trim();
}

/** Typographie française : virgule décimale, espace insécable avant « % », heures en « 18 h 45 ». */
export function frenchTypography(text: string): string {
  return frenchClockText(text.replace(/(\d)\.(\d)/g, '$1,$2').replace(/(\d)\s?%/g, '$1\u00A0%'));
}

/** Texte moteur prêt à afficher à un parent : sans emoji, sans balise, sans jargon, avec le bon prénom. */
export function plainText(text: string, childName: string): string {
  const out = frenchTypography(personalize(simplifyJargon(splitTag(text).body), childName)).replace(/[ \t]{2,}/g, ' ').trim();
  // Une phrase commence par une majuscule, même quand la balise du moteur ou une règle de vocabulaire en a retiré le début.
  return out.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());
}

export function plural(count: number, one: string, many: string): string {
  return count > 1 ? many : one;
}

/** Nombre à la française (virgule décimale). */
export function formatNumber(value: number, digits = 0): string {
  return value.toLocaleString('fr-FR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** Des points de copie : jusqu'à deux décimales (le champ de saisie en accepte deux), sans zéro inutile (« 13,75 », « 12 »). */
export function formatPoints(value: number): string {
  return value.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export function formatPct(value: number): string {
  // Espace insécable : le « % » ne passe jamais seul à la ligne (comme `frenchTypography` pour les textes des moteurs).
  return `${formatNumber(Math.round(value))} %`;
}

/** Une durée en jours à la française : « 1 jour », « 4,5 jours » (virgule décimale ; le pluriel commence à 2). */
export function formatDays(value: number): string {
  return `${formatNumber(value, Number.isInteger(value) ? 0 : 1)} ${value >= 2 ? 'jours' : 'jour'}`;
}

/** « demain », « dans 3 jours »… pour le compte à rebours d'un contrôle. */
export function daysLabel(days: number): string {
  if (days <= 0) return 'aujourd’hui';
  if (days === 1) return 'demain';
  return `dans ${days} jours`;
}

/** « jeudi 22 octobre » pour un jour `AAAA-MM-JJ` (court : « jeu. 22 oct. »). */
export function isoDayLabel(iso: string, style: 'long' | 'short' = 'long'): string {
  const date = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return withFirstOrdinal(
    date.toLocaleDateString('fr-FR', {
      weekday: style,
      day: 'numeric',
      month: style,
    }),
    date
  );
}

function isoDay(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

export interface WeekBucket {
  /** Libellé court de la semaine (« 6 oct. »). */
  label: string;
  /** Jours travaillés cette semaine-là. */
  count: number;
}

/**
 * Regroupe les jours travaillés (AAAA-MM-JJ) par semaine glissante de 7 jours,
 * de la plus ancienne à la semaine en cours.
 */
export function bucketWorkedDays(workedDays: string[], now: Date, weeks: number): WeekBucket[] {
  const set = new Set(workedDays);
  const buckets: WeekBucket[] = [];
  for (let w = weeks - 1; w >= 0; w -= 1) {
    let count = 0;
    const end = new Date(now);
    end.setDate(end.getDate() - w * 7);
    const start = new Date(end);
    start.setDate(start.getDate() - 6);
    for (let d = 0; d < 7; d += 1) {
      const day = new Date(start);
      day.setDate(start.getDate() + d);
      if (set.has(isoDay(day))) count += 1;
    }
    buckets.push({
      label: withFirstOrdinal(start.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }), start),
      count,
    });
  }
  return buckets;
}

/**
 * Graduations « rondes » de 0 jusqu'à un maximum ≥ `max` (environ `target` intervalles).
 * Ex. niceTicks(23.4, 4) → [0, 10, 20, 30] ; niceTicks(5, 5) → [0, 1, 2, 3, 4, 5].
 * `whole` : un comptage (minutes, soirs) ne se gradue jamais en demis : niceTicks(2, 4, true) → [0, 1, 2], pas [0, 0.5, 1, 1.5, 2].
 */
export function niceTicks(max: number, target = 4, whole = false): number[] {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 1;
  const rough = safeMax / Math.max(1, target);
  const exp = Math.floor(Math.log10(rough));
  const base = 10 ** exp;
  const norm = rough / base;
  const nice = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * base;
  const step = whole ? Math.max(1, nice) : nice;
  const ticks: number[] = [];
  for (let value = 0; value < safeMax + step * 0.999; value += step) {
    ticks.push(Number(value.toFixed(10)));
    if (value >= safeMax) break;
  }
  return ticks;
}
