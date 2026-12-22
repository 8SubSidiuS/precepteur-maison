/**
 * Aides communes au Lecteur, aux consignes et aux leçons, gardées par enfant.
 * La clé historique `lecteur/reglages` conserve les préférences des profils existants.
 * Police et taille de base viennent du profil ; les aides peuvent les ajuster.
 */

import type { AgeBand } from '@/stores/useProfileStore';

export type ReaderMode = 'estomper' | 'cacher';
export type LineSpacing = 'serre' | 'normal' | 'aere';
export type ColumnWidth = 'etroite' | 'moyenne' | 'large';
export type VoiceSpeed = 'normale' | 'lente';
export type VoiceUnit = 'ligne' | 'phrase';
export type SyllablePalette = 'bleu-ambre' | 'bleu-vert';
export type SilentStyle = 'discretes' | 'pointillees';
export type LetterSpacing = 'profil' | 'normal' | 'aere';
export type GroupFamily = 'tous' | 'voyelles' | 'consonnes' | 'nasales';

export interface ReaderSettings {
  /** Profil neuf sur PC : régler la voix ne doit pas activer la règle ni rétrécir une leçon. */
  miseEnPageAuto?: boolean;
  /** Ce qui arrive aux lignes qui ne sont pas en cours : estompées ou cachées. */
  mode: ReaderMode;
  /** Syllabes en deux couleurs. */
  syllabes: boolean;
  /** La règle peut être coupée sans couper les aides au déchiffrage ni la voix. */
  regle: boolean;
  groupes: boolean;
  groupesCibles: GroupFamily;
  muettes: boolean;
  styleMuettes: SilentStyle;
  palette: SyllablePalette;
  espacement: LetterSpacing;
  suiviVoix: boolean;
  /** Rang dans `SIZE_STEPS` ; `null` : la taille qui convient à son âge. */
  taille: number | null;
  interligne: LineSpacing;
  largeur: ColumnWidth;
  vitesse: VoiceSpeed;
  /** Ce que la voix lit : la ligne en cours ou la phrase qui la contient. */
  unite: VoiceUnit;
  /** La voix passe toute seule à la suite quand elle a fini. */
  enchainer: boolean;
  /** Rang du premier mot de la ligne en cours (la ligne se retrouve même si la mise en page change). */
  pos: number;
}

/**
 * Une consigne ou une question de deux lignes se lit d'un regard : la règle y coupait la phrase en deux (« Par quoi préfères-tu /
 * commencer ? »), grisait ou cachait la moitié de la question et ajoutait « Ligne 1 sur 2 » avec deux flèches. Elle ne guide qu'à
 * partir de trois lignes. Le Lecteur des outils, qui a sa propre règle, n'est pas concerné.
 */
export const MIN_GUIDED_LINES = 3;

export const DEFAULT_SETTINGS: ReaderSettings = {
  mode: 'estomper',
  syllabes: false,
  regle: true,
  groupes: false,
  groupesCibles: 'tous',
  muettes: false,
  styleMuettes: 'discretes',
  palette: 'bleu-ambre',
  espacement: 'profil',
  suiviVoix: true,
  taille: null,
  interligne: 'normal',
  largeur: 'moyenne',
  vitesse: 'normale',
  unite: 'ligne',
  enchainer: false,
  pos: 0,
};

/** Taille du texte, en multiple de la taille de base du site (qui suit déjà le réglage du profil). */
export const SIZE_STEPS = [0.9, 1, 1.15, 1.3, 1.5, 1.75] as const;
export const DEFAULT_SIZE_BY_BAND: Record<AgeBand, number> = { explorateur: 3, aventurier: 2, pilote: 1 };

export const LINE_HEIGHT: Record<LineSpacing, number> = { serre: 1.6, normal: 1.9, aere: 2.3 };
export const COLUMN_WIDTH: Record<ColumnWidth, string> = { etroite: '22ch', moyenne: '32ch', large: '46ch' };
/** 1 est la vitesse normale d'une voix ; « lente » aide à suivre du doigt. */
export const VOICE_RATE: Record<VoiceSpeed, number> = { normale: 0.95, lente: 0.7 };
export const LETTER_SPACING: Record<LetterSpacing, string | undefined> = { profil: undefined, normal: '0em', aere: '0.08em' };

export const LABELS = {
  mode: { estomper: 'Moins visibles', cacher: 'Cacher' },
  interligne: { serre: 'Serré', normal: 'Normal', aere: 'Aéré' },
  largeur: { etroite: 'Étroite', moyenne: 'Moyenne', large: 'Large' },
  vitesse: { normale: 'Normale', lente: 'Lente' },
  unite: { ligne: 'La ligne', phrase: 'La phrase' },
  palette: { 'bleu-ambre': 'Bleu et ambre', 'bleu-vert': 'Bleu et vert' },
  styleMuettes: { discretes: 'Grisées', pointillees: 'Soulignées en pointillés' },
  espacement: { profil: 'Mon réglage habituel', normal: 'Normal', aere: 'Aéré' },
  groupesCibles: { tous: 'Tous', voyelles: 'ou, au, eau…', consonnes: 'ch, ph, gn…', nasales: 'an, on, in…' },
} as const;

export function sizeIndex(settings: ReaderSettings, band: AgeBand): number {
  const wanted = settings.taille ?? DEFAULT_SIZE_BY_BAND[band];
  return Math.min(SIZE_STEPS.length - 1, Math.max(0, wanted));
}

const isOneOf = <T extends string>(value: unknown, options: readonly T[]): value is T =>
  typeof value === 'string' && (options as readonly string[]).includes(value);

type AddedKeys = 'regle' | 'groupes' | 'groupesCibles' | 'muettes' | 'styleMuettes' | 'palette' | 'espacement' | 'suiviVoix';
/** Les anciens brouillons restent valides ; les nouveaux champs reçoivent leurs valeurs de départ. */
export type StoredReaderSettings = Omit<ReaderSettings, AddedKeys> & Partial<Pick<ReaderSettings, AddedKeys>>;

export function restoreReaderSettings(settings: StoredReaderSettings): ReaderSettings {
  const defined: Partial<ReaderSettings> = Object.fromEntries(Object.entries(settings).filter(([, value]) => value !== undefined));
  return { ...DEFAULT_SETTINGS, ...defined };
}

export function isReaderSettings(value: unknown): value is StoredReaderSettings {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    isOneOf(v.mode, ['estomper', 'cacher']) &&
    (v.miseEnPageAuto === undefined || typeof v.miseEnPageAuto === 'boolean') &&
    typeof v.syllabes === 'boolean' &&
    ['regle', 'groupes', 'muettes', 'suiviVoix'].every((key) => v[key] === undefined || typeof v[key] === 'boolean') &&
    (v.groupesCibles === undefined || isOneOf(v.groupesCibles, ['tous', 'voyelles', 'consonnes', 'nasales'])) &&
    (v.styleMuettes === undefined || isOneOf(v.styleMuettes, ['discretes', 'pointillees'])) &&
    (v.palette === undefined || isOneOf(v.palette, ['bleu-ambre', 'bleu-vert'])) &&
    (v.espacement === undefined || isOneOf(v.espacement, ['profil', 'normal', 'aere'])) &&
    (v.taille === null || (typeof v.taille === 'number' && Number.isInteger(v.taille))) &&
    isOneOf(v.interligne, ['serre', 'normal', 'aere']) &&
    isOneOf(v.largeur, ['etroite', 'moyenne', 'large']) &&
    isOneOf(v.vitesse, ['normale', 'lente']) &&
    isOneOf(v.unite, ['ligne', 'phrase']) &&
    typeof v.enchainer === 'boolean' &&
    typeof v.pos === 'number' &&
    Number.isInteger(v.pos) &&
    v.pos >= 0
  );
}

export const isString = (value: unknown): value is string => typeof value === 'string';

/** Un court texte pour découvrir l'outil (le texte de l'enfant remplace toujours l'exemple). */
export const EXAMPLE_TEXT =
  'Le renard avait faim. Il marchait depuis l’aube dans la forêt quand il aperçut une grappe de raisins accrochée très haut.\n' +
  'Il sauta, encore et encore, mais il n’arriva pas à l’atteindre. À la fin, il s’éloigna en disant que ces raisins étaient trop verts.';
