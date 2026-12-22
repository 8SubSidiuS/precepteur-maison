/**
 * Choix d'une voix de synthèse vocale pour une langue, sans rien supposer sur l'appareil.
 * Pur : on lui passe la liste des voix du navigateur (`speechSynthesis.getVoices()`).
 *
 * - d'abord une voix fiable : installée sur l'appareil, ou voix « naturelle » de Microsoft (Edge). Les voix
 *   Google en ligne de Chrome lâchent parfois après une interruption : Chrome lit alors avec la voix par défaut
 *   de l'ordinateur (française sur un Mac français), et un mot anglais sort prononcé à la française ;
 * - français : fr-FR d'abord, puis fr-CA, fr-BE, fr-CH… ;
 * - anglais : en-GB d'abord (accent attendu à l'école), puis en-US, puis toute voix « en » ;
 * - à fiabilité et langue égales, les voix « naturelles » d'abord, et tout au bout les voix de fantaisie de macOS.
 * Une voix choisie à la main (par son nom) passe avant tout, tant qu'elle parle la bonne langue.
 */

export interface VoiceLike {
  name: string;
  lang: string;
  localService?: boolean;
}

export type VoiceLang = 'fr' | 'en';

/** « fr_FR » (Android) et « fr-fr » deviennent « fr-FR ». */
export function normalizeLang(lang: string): string {
  const [language = '', region] = lang.replace('_', '-').split('-');
  return region ? `${language.toLowerCase()}-${region.toUpperCase()}` : language.toLowerCase();
}

const NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|junior|kathy|organ|pipe organ|ralph|superstar|trinoids|whisper|wobble|zarvox|fred|princess)\b/i;
const NATURAL = /natural|neural/i;

const REGION_ORDER: Record<VoiceLang, string[]> = {
  fr: ['fr-FR'],
  en: ['en-GB', 'en-US'],
};

/** Voix sur laquelle on peut compter : installée sur l'appareil, ou voix naturelle (Edge). */
export function isReliableVoice(voice: VoiceLike): boolean {
  return voice.localService === true || NATURAL.test(voice.name);
}

/** Note de la voix pour la langue, ou `null` si elle ne la parle pas. */
function score(voice: VoiceLike, lang: VoiceLang): number | null {
  const code = normalizeLang(voice.lang);
  if (code.split('-')[0] !== lang) return null;
  let value = 0;
  if (isReliableVoice(voice)) value += 1000;
  const rank = REGION_ORDER[lang].indexOf(code);
  if (rank >= 0) value += (REGION_ORDER[lang].length - rank) * 100;
  if (NATURAL.test(voice.name)) value += 30;
  if (NOVELTY.test(voice.name)) value -= 2000;
  return value;
}

/** Les voix de l'appareil pour la langue, de la meilleure à la moins bonne. */
export function rankVoices<T extends VoiceLike>(voices: readonly T[], lang: VoiceLang): T[] {
  return voices
    .map((voice, index) => ({ voice, index, value: score(voice, lang) }))
    .filter((entry): entry is { voice: T; index: number; value: number } => entry.value !== null)
    .sort((a, b) => b.value - a.value || a.index - b.index)
    .map((entry) => entry.voice);
}

/**
 * La meilleure voix pour la langue, ou `undefined` si l'appareil n'en a aucune.
 * `preferredName` : la voix choisie à la main, retenue seulement si elle existe et parle la langue.
 */
export function pickVoice<T extends VoiceLike>(voices: readonly T[], lang: VoiceLang, preferredName?: string | null): T | undefined {
  if (preferredName) {
    const chosen = voices.find((voice) => voice.name === preferredName && score(voice, lang) !== null);
    if (chosen) return chosen;
  }
  return rankVoices(voices, lang)[0];
}

/** Vrai si l'appareil a au moins une voix pour la langue. */
export function hasVoiceFor(voices: readonly VoiceLike[], lang: VoiceLang): boolean {
  return voices.some((voice) => score(voice, lang) !== null);
}

/** Le code de langue à donner à l'énoncé (`utterance.lang`) pour la voix choisie, ou une valeur par défaut. */
export function utteranceLang(voice: VoiceLike | undefined, lang: VoiceLang): string {
  if (voice) return voice.lang.replace('_', '-');
  return lang === 'fr' ? 'fr-FR' : 'en-GB';
}

const REGION_NAMES: Record<string, string> = {
  'en-GB': 'Royaume-Uni',
  'en-US': 'États-Unis',
  'en-AU': 'Australie',
  'en-CA': 'Canada',
  'en-IE': 'Irlande',
  'en-IN': 'Inde',
  'en-NZ': 'Nouvelle-Zélande',
  'en-ZA': 'Afrique du Sud',
  'fr-FR': 'France',
  'fr-CA': 'Canada',
  'fr-BE': 'Belgique',
  'fr-CH': 'Suisse',
};

/** « Daniel · Royaume-Uni », « Google UK English Female · Royaume-Uni · en ligne » : pour choisir une voix. */
export function voiceLabel(voice: VoiceLike): string {
  const code = normalizeLang(voice.lang);
  const name = voice.name.replace(/\s*\((?:[^()]|\([^()]*\))*\)\s*$/, '').trim() || voice.name;
  const parts = [name, REGION_NAMES[code] ?? code];
  if (!isReliableVoice(voice)) parts.push('en ligne');
  return parts.join(' · ');
}
