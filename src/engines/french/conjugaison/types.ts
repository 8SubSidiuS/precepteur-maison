/**
 * Types du moteur de conjugaison.
 *
 * Une forme est écrite dans les tables avec une barre verticale qui sépare le radical de la terminaison :
 * « mang|eons », « fin|issions ». Une forme sans barre (« suis », « vont ») est irrégulière : on la montre
 * en entier, sans terminaison colorée.
 */

export type TenseId =
  | 'present'
  | 'imparfait'
  | 'futur'
  | 'passe-compose'
  | 'passe-simple'
  | 'imperatif'
  | 'conditionnel';

/** Ordre d'affichage : d'abord ce que le programme de 6e demande le plus. */
export const TENSE_ORDER: readonly TenseId[] = [
  'present',
  'imparfait',
  'futur',
  'passe-compose',
  'passe-simple',
  'imperatif',
  'conditionnel',
];

export interface TenseMeta {
  id: TenseId;
  /** « présent », « passé composé »… */
  label: string;
  /** Début de la règle : « Au présent », « À l'imparfait »… */
  intro: string;
}

export const TENSES: Record<TenseId, TenseMeta> = {
  present: { id: 'present', label: 'présent', intro: 'Au présent' },
  imparfait: { id: 'imparfait', label: 'imparfait', intro: 'À l’imparfait' },
  futur: { id: 'futur', label: 'futur', intro: 'Au futur' },
  'passe-compose': { id: 'passe-compose', label: 'passé composé', intro: 'Au passé composé' },
  'passe-simple': { id: 'passe-simple', label: 'passé simple', intro: 'Au passé simple' },
  imperatif: { id: 'imperatif', label: 'impératif', intro: 'À l’impératif' },
  conditionnel: { id: 'conditionnel', label: 'conditionnel', intro: 'Au conditionnel' },
};

export type Person = 0 | 1 | 2 | 3 | 4 | 5;
export const PERSON_INDEXES: readonly Person[] = [0, 1, 2, 3, 4, 5];

/** radical, terminaison (en couleur), auxiliaire (passé composé) ou texte neutre. */
export type SegmentKind = 'rad' | 'fin' | 'aux' | 'plain';

export interface Segment {
  text: string;
  kind: SegmentKind;
}

export interface ConjugationRow {
  person: Person;
  /** Ce qui s'écrit à gauche : « j' », « tu », « il / elle / on », « je m' », « (nous) » à l'impératif. */
  label: string;
  /** Le libellé se colle à la forme (« j'ai », « je m'habille »). */
  glue: boolean;
  segments: Segment[];
  /** Le libellé et la forme, pour recopier : « j'ai mangé(e) », « nous finissions ». À l'impératif : la forme seule. */
  text: string;
  /** Même chose pour la lecture à voix haute (sans « (e) ») ; l'impératif garde le pronom pour être compris. */
  spoken: string;
  /** La forme sans le pronom (« ai mangé(e) ») : ce que l'enfant doit retrouver. */
  answer: string;
  /** Réponses acceptées dans « je m'entraîne », en minuscules (avec ou sans accord entre parenthèses). */
  accepted: string[];
  /** 3e personne (il, ils) : mise en avant, c'est ce que le programme de 6e demande le plus. */
  emphasis: boolean;
  /** Vrai si cette personne n'existe pas pour ce verbe (« il faut » n'a que la 3e personne). */
  missing?: boolean;
}

export interface ConjugationTable {
  tense: TenseId;
  rows: ConjugationRow[];
  /** La règle courte du temps : « Au futur, les terminaisons sont : -ai, -as, -a, -ons, -ez, -ont. » */
  rule: string;
  /** Remarques utiles pour ce verbe à ce temps (accord, orthographe qui change…). */
  notes: string[];
  /** Si le verbe n'a pas ce temps (« pouvoir » n'a pas d'impératif), le dit simplement. */
  unavailable?: string;
}

export type Group = 1 | 2 | 3;
export type Auxiliary = 'avoir' | 'etre';

/** Fiche d'un verbe, telle qu'écrite dans les tables. Interne au moteur. */
export interface VerbSpec {
  inf: string;
  group: Group;
  aux: Auxiliary;
  /** Participe passé, marqué ou non (« mang|é », « pris »). */
  pp: string;
  /** Présent : 6 formes marquées, ou « » si la personne n'existe pas. */
  pres: string[];
  /** Imparfait : le radical de chaque personne (6) ; les terminaisons sont toujours -ais, -ais, -ait, -ions, -iez, -aient. */
  imp: string[];
  /** Radical du futur et du conditionnel (« mangèr », « ser », « irr ») ; on y ajoute les terminaisons. */
  fut: string;
  /** Passé simple : 6 formes marquées. */
  ps: string[];
  /** Impératif présent : tu, nous, vous (marqués), ou null si le verbe n'en a pas. */
  imper: string[] | null;
  /** Remarques propres à ce verbe, rattachées à un temps (ou à tous). */
  notes: Array<{ tense: TenseId | 'all'; text: string }>;
  /** Seule la 3e personne du singulier existe (« il faut », « il pleut »). */
  defective?: boolean;
  /** h aspiré : « le héros » (pas d'élision devant la forme). */
  hAspire?: boolean;
  /** Avec un complément d'objet, on emploie avoir (« il a monté la valise »). */
  doubleAux?: boolean;
  /**
   * Une autre écriture admise du même verbe (« j'assieds » / « j'assois ») : les formes qui changent, écrites comme celles de la fiche
   * (présent, radicaux de l'imparfait, radical du futur, impératif). Le tableau montre la principale ; l'entraînement accepte les deux.
   */
  alt?: { pres?: string[]; imp?: string[]; fut?: string; imper?: string[] };
  /** Faux si le verbe n'est pas dans la liste du moteur et a été conjugué d'après sa seule terminaison. */
  verified: boolean;
}

export interface VerbInfo {
  /** L'infinitif sans « se » : « laver ». */
  infinitive: string;
  /** Ce que l'enfant a tapé, remis en forme : « se laver », « finir ». */
  display: string;
  pronominal: boolean;
  group: Group;
  groupLabel: string;
  aux: Auxiliary;
  /** Participe passé en clair : « mangé », « pris ». */
  participle: string;
  verified: boolean;
  spec: VerbSpec;
}

export type ResolveFailure = {
  ok: false;
  reason: 'vide' | 'inconnu' | 'pas-un-verbe' | 'ambigu';
  message: string;
  candidates?: string[];
};

export type ResolveResult = { ok: true; verb: VerbInfo } | ResolveFailure;
