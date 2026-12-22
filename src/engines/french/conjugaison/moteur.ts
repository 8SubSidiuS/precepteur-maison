/**
 * Moteur de conjugaison : reconnaît un verbe tapé par l'enfant, puis écrit un temps avec son radical et sa terminaison.
 *
 * Principes
 * - On ne devine jamais un verbe du 3e groupe : s'il n'est pas dans les tables, `resolveVerb` répond
 *   « Je ne connais pas encore ce verbe ».
 * - Un verbe en -er absent de la liste est conjugué d'après sa terminaison, et signalé « non vérifié ».
 * - Le moteur est pur et local ; il ne touche pas au DOM.
 */

import { recomposePastedText } from '../../pasted-text';
import { buildGroup1 } from './groupe1';
import { GROUP2_VERBS, buildGroup2 } from './groupe2';
import { FREQUENT_VERBS, GROUP3 } from './groupe3';
import { FIRST_GROUP_VERBS, NOT_VERBS_ER } from './listes';
import {
  PERSON_INDEXES,
  TENSES,
  TENSE_ORDER,
  type ConjugationRow,
  type ConjugationTable,
  type Person,
  type ResolveResult,
  type Segment,
  type TenseId,
  type VerbInfo,
  type VerbSpec,
} from './types';
import { startsWithVowelSound, stripAccents } from './utils';

export { TENSES, TENSE_ORDER };
export type { ConjugationRow, ConjugationTable, ResolveResult, TenseId, VerbInfo };

/* ------------------------------ Reconnaître un verbe ------------------------------ */

const specCache = new Map<string, VerbSpec>();

function specFor(inf: string): VerbSpec | undefined {
  const cached = specCache.get(inf);
  if (cached) return cached;
  let spec: VerbSpec | undefined = GROUP3.get(inf);
  if (!spec && GROUP2_VERBS.includes(inf)) spec = buildGroup2(inf);
  if (!spec && FIRST_GROUP_VERBS.includes(inf)) spec = buildGroup1(inf);
  if (spec) specCache.set(inf, spec);
  return spec;
}

let registry: Map<string, string[]> | null = null;

/** Infinitifs connus par clé sans accent : « etre » → [« être »]. */
function knownByKey(): Map<string, string[]> {
  if (registry) return registry;
  registry = new Map();
  const all = new Set<string>([...GROUP3.keys(), ...GROUP2_VERBS, ...FIRST_GROUP_VERBS]);
  for (const inf of all) {
    const key = stripAccents(inf);
    const list = registry.get(key);
    if (list) list.push(inf);
    else registry.set(key, [inf]);
  }
  return registry;
}

/** Tous les infinitifs que le moteur connaît. */
export function knownInfinitives(): string[] {
  return [...knownByKey().values()].flat();
}

const GROUP_LABELS = { 1: '1er groupe', 2: '2e groupe', 3: '3e groupe' } as const;

function plain(marked: string): string {
  return marked.replace('|', '');
}

/** Ces verbes ne se disent qu'avec « se » : « souvenir » tapé seul est « se souvenir » (« je souviens » n'existe pas). */
const ONLY_PRONOMINAL = new Set([
  'souvenir', 'enfuir', 'repentir', 'méprendre', 'évanouir', 'blottir', 'accroupir', 'envoler', 'moquer', 'méfier', 'écrier', 'exclamer',
  'absenter', 'emparer', 'évader', 'réfugier', 'agenouiller', 'efforcer', 'écrouler', 'obstiner',
]);

/**
 * « se » y est complément d'objet indirect (on parle à quelqu'un) : le participe passé ne s'accorde pas, « elles se sont parlé ».
 * « se rire » suit la même règle. « s'acheter », « s'offrir », « se donner » n'y sont pas : l'accord y dépend de la phrase.
 */
const NO_AGREEMENT_WITH_SE = new Set([
  'parler', 'téléphoner', 'plaire', 'déplaire', 'complaire', 'sourire', 'rire', 'succéder', 'nuire', 'mentir', 'ressembler', 'survivre',
  'suffire', 'convenir', 'appartenir', 'demander', 'répondre', 'dire', 'écrire', 'permettre', 'promettre', 'pardonner', 'reprocher',
  'souhaiter', 'jurer', 'obéir', 'désobéir', 'résister',
]);

function infoFrom(spec: VerbSpec, typedWithSe: boolean): VerbInfo {
  const pronominal = typedWithSe || ONLY_PRONOMINAL.has(spec.inf);
  const display = pronominal ? (startsWithVowelSound(spec.inf, spec.hAspire) ? `s’${spec.inf}` : `se ${spec.inf}`) : spec.inf;
  return {
    infinitive: spec.inf,
    display,
    pronominal,
    group: spec.group,
    groupLabel: GROUP_LABELS[spec.group],
    aux: pronominal ? 'etre' : spec.aux,
    participle: plain(spec.pp),
    verified: spec.verified,
    spec,
  };
}

const UNKNOWN_MESSAGE = 'Je ne connais pas encore ce verbe. Vérifie son orthographe ou essaie un autre verbe.';

/** Découpe « se laver », « s'habiller » : le verbe et s'il est pronominal. */
function splitPronominal(raw: string): { word: string; pronominal: boolean } {
  // Un verbe collé peut arriver avec ses accents décomposés (« e » puis accent) ou une ligature (« ﬁnir ») : on le remet en état d'abord.
  // Un point final derrière une lettre (« manger. » : la tablette l'ajoute quand on tape deux fois sur la barre d'espace) et une apostrophe oubliée (« s asseoir ») ne rendent pas le verbe inconnu.
  const text = recomposePastedText(raw)
    .trim()
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/([a-zà-öø-ÿœæç])\s*[.!?]+\s*$/u, '$1')
    .replace(/\s+/g, ' ');
  const match = /^(?:se |s' ?|s )(.+)$/.exec(text);
  return match ? { word: match[1].trim(), pronominal: true } : { word: text, pronominal: false };
}

/**
 * Reconnaît le verbe tapé par l'enfant : tolère la casse, les accents manquants (« etre » → « être ») et
 * « se » / « s' » devant un verbe pronominal.
 */
export function resolveVerb(input: string): ResolveResult {
  const { word, pronominal } = splitPronominal(input);
  if (word === '') return { ok: false, reason: 'vide', message: '' };
  // « s'en aller », « s'en sortir » : le moteur ne place pas encore « en » (« je m'en vais »). Le dire, au lieu de réclamer « un seul verbe ».
  const withEn = pronominal ? /^en ([a-zà-öø-ÿœæç]+)$/i.exec(word)?.[1] : undefined;
  if (withEn) {
    return {
      ok: false,
      reason: 'inconnu',
      message:
        withEn === 'aller'
          ? 'Je ne sais pas encore conjuguer « s’en aller ». Conjugue « aller », puis ajoute « m’en », « t’en » ou « s’en » : je m’en vais, tu t’en vas, il s’en va.'
          : `Je ne sais pas encore conjuguer « s’en ${withEn} ». Essaie « ${withEn} » sans « s’en ».`,
    };
  }
  if (!/^[a-zà-öø-ÿœæç]+$/i.test(word)) {
    return {
      ok: false,
      reason: 'pas-un-verbe',
      message: 'Écris un seul verbe, à l’infinitif, avec des lettres (par exemple : finir).',
    };
  }

  const key = stripAccents(word);
  const candidates = knownByKey().get(key) ?? [];
  const exact = candidates.find((c) => c === word);
  const matches = exact ? [exact] : candidates;

  if (matches.length === 1) {
    const spec = specFor(matches[0]);
    if (spec) return { ok: true, verb: infoFrom(spec, pronominal) };
  }
  if (matches.length > 1) {
    return {
      ok: false,
      reason: 'ambigu',
      message: `Plusieurs verbes s’écrivent presque pareil : ${matches.join(' ou ')}. Écris le tien avec ses accents.`,
      candidates: matches,
    };
  }

  // Verbe en -er inconnu : la règle du 1er groupe est sûre, on conjugue en le disant.
  if (word.endsWith('er') && word.length >= 4 && !NOT_VERBS_ER.has(word) && word !== 'aller') {
    const spec = { ...buildGroup1(word), verified: false };
    return { ok: true, verb: infoFrom(spec, pronominal) };
  }
  if (NOT_VERBS_ER.has(word)) {
    return {
      ok: false,
      reason: 'pas-un-verbe',
      message: `« ${word} » n’est pas un verbe. Essaie un verbe comme manger, finir ou prendre.`,
    };
  }
  if (/(?:[iï]r|re|oir)$/.test(word)) {
    return { ok: false, reason: 'inconnu', message: UNKNOWN_MESSAGE };
  }
  return {
    ok: false,
    reason: 'pas-un-verbe',
    message: `« ${word} » ne finit pas comme un verbe à l’infinitif (-er, -ir, -re, -oir). Essaie par exemple : finir.`,
  };
}

/** Propose des verbes qui commencent comme ce que l'enfant tape (sans tenir compte des accents). */
export function suggestVerbs(input: string, limit = 6): string[] {
  const { word } = splitPronominal(input);
  const key = stripAccents(word);
  const rank = new Map(FREQUENT_VERBS.map((v, i) => [v, i]));
  const pool = knownInfinitives();
  const matches = key === '' ? [...FREQUENT_VERBS] : pool.filter((inf) => stripAccents(inf).startsWith(key));
  matches.sort((a, b) => {
    const ra = rank.get(a) ?? 10_000;
    const rb = rank.get(b) ?? 10_000;
    return ra - rb || a.length - b.length || stripAccents(a).localeCompare(stripAccents(b));
  });
  // Si l'enfant a déjà tapé le verbe en entier, il n'a pas besoin qu'on le lui re-propose seul.
  return matches.slice(0, limit);
}

/* ------------------------------ Écrire un temps ------------------------------ */

const SUBJECTS = ['je', 'tu', 'il / elle / on', 'nous', 'vous', 'ils / elles'] as const;
const CLITICS = ['me', 'te', 'se', 'nous', 'vous', 'se'] as const;
const AUX_AVOIR = ['ai', 'as', 'a', 'avons', 'avez', 'ont'] as const;
const AUX_ETRE = ['suis', 'es', 'est', 'sommes', 'êtes', 'sont'] as const;
const FUT_ENDINGS = ['ai', 'as', 'a', 'ons', 'ez', 'ont'] as const;
const IMP_ENDINGS = ['ais', 'ais', 'ait', 'ions', 'iez', 'aient'] as const;
const IMPERATIVE_PERSONS: readonly Person[] = [1, 3, 4];
const IMPERATIVE_PRONOUN_SUFFIX = ['-toi', '-nous', '-vous'] as const;

function segmentsOf(marked: string): Segment[] {
  if (marked === '') return [];
  const bar = marked.indexOf('|');
  if (bar < 0) return [{ text: marked, kind: 'rad' }];
  const radical = marked.slice(0, bar);
  const ending = marked.slice(bar + 1);
  const out: Segment[] = [];
  if (radical) out.push({ text: radical, kind: 'rad' });
  if (ending) out.push({ text: ending, kind: 'fin' });
  return out;
}

const textOf = (segments: Segment[]) => segments.map((s) => s.text).join('');

/**
 * Le pronom sujet d'une personne. Un verbe impersonnel (« il faut », « il pleut ») ne se dit qu'avec le « il » impersonnel :
 * ni « elle faut » ni « on pleut ».
 */
function subjectOf(verb: VerbInfo, person: Person): string {
  return verb.spec.defective && person === 2 ? 'il' : SUBJECTS[person];
}

/** Le pronom sujet (et le pronom réfléchi des verbes pronominaux), élidé devant une voyelle. */
function labelFor(verb: VerbInfo, person: Person, nextWord: string): { label: string; glue: boolean } {
  const elide = startsWithVowelSound(nextWord, verb.spec.hAspire);
  if (verb.pronominal) {
    const subject = subjectOf(verb, person);
    const clitic = CLITICS[person];
    if (clitic === 'nous' || clitic === 'vous') return { label: `${subject} ${clitic}`, glue: false };
    if (elide) return { label: `${subject} ${clitic[0]}’`, glue: true };
    return { label: `${subject} ${clitic}`, glue: false };
  }
  if (person === 0 && elide) return { label: 'j’', glue: true };
  return { label: subjectOf(verb, person), glue: false };
}

function normalizeTyped(text: string): string {
  return recomposePastedText(text)
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .trim()
    // Un point, un point d'exclamation ou d'interrogation final : « nous mangeons. » (une espace de plus derrière, que la dictée ajoute souvent, ne le cache pas).
    .replace(/[.!?¡¿]+\s*$/g, '')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Accord du participe avec être, écrit comme dans un cahier : allé(e), allé(e)s. */
const AGREEMENT = ['(e)', '(e)', '(e)', '(e)s', '(e)(s)', '(e)s'] as const;

/**
 * L'accord à écrire derrière un participe. Un participe en -s (assis, mis, pris, permis) ne prend pas de s de plus au masculin pluriel :
 * « ils se sont assis(es) », et non « assis(e)s » qui se lirait « assiss ».
 */
function agreementFor(person: Person, participle: string): string {
  const agreement = AGREEMENT[person];
  return agreement === '(e)s' && participle.endsWith('s') ? '(es)' : agreement;
}

/** « elles se sont parlé » : avec ce verbe pronominal, le participe passé ne s'accorde pas. */
const keepsParticiple = (verb: VerbInfo): boolean => verb.pronominal && NO_AGREEMENT_WITH_SE.has(verb.spec.inf);

/** Les écritures acceptées pour une forme : les accords entre parenthèses peuvent être écrits ou non. */
function acceptedForms(answer: string): string[] {
  const forms = new Set<string>([normalizeTyped(answer)]);
  if (!/\(/.test(answer)) return [...forms];
  const base = answer.replace(/\(e\)\(s\)|\(es\)|\(e\)s?/, '');
  const suffixes = /\(e\)\(s\)/.test(answer) ? ['', 'e', 's', 'es'] : /\(es\)|\(e\)s/.test(answer) ? ['s', 'es'] : ['', 'e'];
  // Après un -s (« assis »), le pluriel s'écrit comme le singulier : « ils se sont assis », jamais « assiss ».
  for (const suffix of suffixes) forms.add(normalizeTyped(base.endsWith('s') && suffix === 's' ? base : base + suffix));
  return [...forms];
}

interface RowParts {
  /** Segments de la forme (sans pronom). */
  segments: Segment[];
  /** Premier mot qui suit le pronom (pour l'élision). */
  first: string;
}

function buildRow(verb: VerbInfo, tense: TenseId, person: Person, parts: RowParts | null, imperativeIndex = -1): ConjugationRow {
  const emphasis = person === 2 || person === 5;
  if (!parts || parts.segments.length === 0) {
    const label = tense === 'imperatif' ? `(${SUBJECTS[person]})` : SUBJECTS[person];
    return { person, label, glue: false, segments: [], text: '', spoken: '', answer: '', accepted: [], emphasis, missing: true };
  }
  const answer = textOf(parts.segments);
  const spokenAnswer = answer.replace(/\((?:e|s|es)\)/g, '');
  if (tense === 'imperatif') {
    const suffix = verb.pronominal ? IMPERATIVE_PRONOUN_SUFFIX[imperativeIndex] : '';
    const segments = suffix ? [...parts.segments, { text: suffix, kind: 'plain' as const }] : parts.segments;
    const form = textOf(segments);
    return {
      person,
      label: `(${SUBJECTS[person]})`,
      glue: false,
      segments,
      text: form,
      spoken: form,
      answer,
      accepted: acceptedForms(answer).concat(verb.pronominal ? [normalizeTyped(form)] : []),
      emphasis,
    };
  }
  const { label, glue } = labelFor(verb, person, parts.first);
  const join = (form: string) => (glue ? `${label}${form}` : `${label} ${form}`);
  return {
    person,
    label,
    glue,
    segments: parts.segments,
    text: join(answer),
    spoken: join(spokenAnswer).replace('il / elle / on', 'il').replace('ils / elles', 'ils'),
    answer,
    accepted: acceptedForms(answer),
    emphasis,
  };
}

function simpleParts(marked: string): RowParts | null {
  const segments = segmentsOf(marked);
  return segments.length ? { segments, first: textOf(segments) } : null;
}

function stemParts(stem: string, ending: string, defective: boolean, person: Person): RowParts | null {
  if (defective && person !== 2) return null;
  // Un radical vide : le verbe n'a pas ce temps (« frire » n'a pas d'imparfait).
  if (stem === '') return null;
  return simpleParts(`${stem}|${ending}`);
}

function compoundParts(verb: VerbInfo, person: Person): RowParts | null {
  const { spec } = verb;
  if (spec.defective && person !== 2) return null;
  const useEtre = verb.aux === 'etre';
  const aux = (useEtre ? AUX_ETRE : AUX_AVOIR)[person];
  const segments: Segment[] = [
    { text: aux, kind: 'aux' },
    { text: ' ', kind: 'plain' },
    ...segmentsOf(spec.pp),
  ];
  if (useEtre && !keepsParticiple(verb)) segments.push({ text: agreementFor(person, plain(spec.pp)), kind: 'plain' });
  return { segments, first: aux };
}

function endingsOf(rows: ConjugationRow[]): Array<string | null> {
  return rows
    .filter((row) => !row.missing)
    .map((row) => row.segments.find((s) => s.kind === 'fin')?.text ?? null);
}

function ruleFor(verb: VerbInfo, tense: TenseId, rows: ConjugationRow[]): string {
  const meta = TENSES[tense];
  if (tense === 'passe-compose') {
    const auxiliary = verb.aux === 'etre' ? 'être' : 'avoir';
    return `Au passé composé, on écrit l’auxiliaire ${auxiliary} au présent, puis le participe passé : ${verb.participle}.`;
  }
  const endings = endingsOf(rows);
  if (endings.length > 0 && endings.every((e): e is string => e !== null)) {
    const list = endings.map((e) => `-${e}`).join(', ');
    return endings.length === 1
      ? `${meta.intro}, la terminaison de ce verbe est : ${list}.`
      : `${meta.intro}, les terminaisons sont : ${list}.`;
  }
  return `${meta.intro}, « ${verb.display} » a des formes irrégulières : apprends-les par cœur.`;
}

/** Les formes citées dans une remarque gardent leur « se » : « je souviens, nous souvenons » devient « je me souviens, nous nous souvenons ». */
function withReflexive(verb: VerbInfo, text: string): string {
  if (!verb.pronominal) return text;
  const { spec } = verb;
  const forms = new Set([
    ...[...spec.pres, ...spec.ps].map(plain),
    ...PERSON_INDEXES.flatMap((i) => [spec.imp[i] + IMP_ENDINGS[i], spec.fut + FUT_ENDINGS[i]]),
  ]);
  return text.replace(/(?<!\p{L})(j’|je |tu |il |nous |vous |ils )(\p{L}+)/gu, (whole, subject: string, form: string) => {
    if (!forms.has(form)) return whole;
    const word = subject === 'j’' ? 'je' : subject.trim();
    const clitic = CLITICS[(['je', 'tu', 'il', 'nous', 'vous', 'ils'] as const).indexOf(word as 'je')];
    const elided = clitic.length === 2 && startsWithVowelSound(form, spec.hAspire);
    return `${word} ${elided ? `${clitic[0]}’` : `${clitic} `}${form}`;
  });
}

function notesFor(verb: VerbInfo, tense: TenseId): string[] {
  const { spec } = verb;
  // Dans l'ordre d'importance : ce qui concerne ce temps, ce qui s'applique à toute la conjugaison de ce verbe, le reste.
  const ofTense = spec.notes.filter((n) => n.tense === tense).map((n) => withReflexive(verb, n.text));
  const ofVerb = spec.notes.filter((n) => n.tense === 'all').map((n) => withReflexive(verb, n.text));
  const computed: string[] = [];
  const pp = verb.participle;

  if (tense === 'passe-compose') {
    if (keepsParticiple(verb)) {
      const why = spec.inf === 'rire' ? '' : ` On dit « ${verb.infinitive} à quelqu’un » : ici, « se » est un complément d’objet indirect (COI).`;
      computed.push(`Avec « ${verb.display} », le participe passé ne s’accorde pas avec le sujet : elles se sont ${pp}.${why}`);
    } else if (verb.aux === 'etre') {
      computed.push(
        verb.pronominal
          ? `Avec être, le participe passé s’accorde le plus souvent avec le sujet : elle s’est lavée, elles se sont lavées.`
          : `Avec être, le participe passé s’accorde avec le sujet : elle est ${pp}e, ils sont ${pp}s.`
      );
    } else if (!spec.defective) {
      computed.push(`Avec avoir, le participe passé ne s’accorde pas avec le sujet : elles ont ${pp}.`);
    }
    if (spec.doubleAux && !verb.pronominal) {
      computed.push(`Quand « ${verb.infinitive} » a un complément d’objet direct (COD), on emploie avoir : il a ${pp} quelque chose.`);
    }
  }
  if (tense === 'passe-simple' && !spec.defective) {
    computed.push('Au passé simple, ce sont surtout les formes avec il et ils que tu trouves dans les récits.');
  }
  if (tense === 'imperatif') {
    computed.push('À l’impératif, on n’écrit pas « tu », « nous » ou « vous » devant le verbe.');
    const tu = spec.imper?.[0] ? plain(spec.imper[0]) : '';
    const presentTu = plain(spec.pres[1] ?? '');
    if (tu && tu.endsWith('e') && presentTu.endsWith('es') && !verb.pronominal) {
      computed.push(`À « tu », pas de -s avec ce verbe : ${tu} !`);
    }
  }
  if (verb.pronominal) {
    if (tense === 'present') {
      computed.push('Un verbe pronominal a un pronom de plus devant lui : me, te, se, nous, vous, se.');
    }
    if (tense === 'imperatif') {
      const tu = spec.imper?.[0] ? plain(spec.imper[0]) : verb.infinitive;
      computed.push(`Avec un verbe pronominal, le pronom se met après le verbe, avec un trait d’union : ${tu}-toi.`);
    }
  }
  const unverified = spec.verified
    ? []
    : ['Ce verbe n’est pas dans ma liste : je l’ai conjugué comme un verbe du 1er groupe (-er). Vérifie dans ton cahier.'];
  return [...ofTense, ...computed, ...ofVerb, ...unverified];
}

/** « « frire » n’a pas d’imparfait. » : aucune personne n'a de forme à ce temps. */
function noFormAtAll(verb: VerbInfo, tense: TenseId): string {
  const label = TENSES[tense].label;
  const de = /^[aeiouyéèêh]/iu.test(label) ? 'd’' : 'de ';
  return `« ${verb.display} » n’a pas ${de}${label}.`;
}

/**
 * Écrit le tableau d'un temps pour un verbe. Quand le verbe a deux écritures admises (« j'assieds » / « j'assois »), le tableau montre la
 * principale, l'entraînement accepte les deux, et une remarque donne l'autre.
 */
export function conjugate(verb: VerbInfo, tense: TenseId): ConjugationTable {
  const table = conjugateMain(verb, tense);
  const alt = verb.spec.alt;
  if (!alt || table.unavailable) return table;
  const { spec } = verb;
  const altSpec: VerbSpec = {
    ...spec,
    pres: alt.pres ?? spec.pres,
    imp: alt.imp ?? spec.imp,
    fut: alt.fut ?? spec.fut,
    imper: alt.imper ?? spec.imper,
    alt: undefined,
  };
  const other = conjugateMain({ ...verb, spec: altSpec }, tense);
  if (other.unavailable || !other.rows.some((row, i) => row.answer !== table.rows[i]?.answer)) return table;
  const rows = table.rows.map((row, i) => ({ ...row, accepted: [...new Set([...row.accepted, ...(other.rows[i]?.accepted ?? [])])] }));
  const written = other.rows.filter((row) => !row.missing).map((row) => row.text);
  return { ...table, rows, notes: [...table.notes, `On peut aussi écrire : ${written.join(', ')}.`] };
}

function conjugateMain(verb: VerbInfo, tense: TenseId): ConjugationTable {
  const { spec } = verb;
  const defective = Boolean(spec.defective);
  const notes = notesFor(verb, tense);

  if (tense === 'imperatif') {
    if (!spec.imper) {
      return {
        tense,
        rows: [],
        rule: '',
        notes: spec.notes.filter((n) => n.tense === tense || n.tense === 'all').map((n) => n.text),
        unavailable: `« ${verb.display} » n’a pas d’impératif.`,
      };
    }
    const rows = IMPERATIVE_PERSONS.map((person, i) =>
      buildRow(verb, tense, person, simpleParts(spec.imper![i]), i)
    );
    return { tense, rows, rule: ruleFor(verb, tense, rows), notes };
  }

  const rows = PERSON_INDEXES.map((person) => {
    let parts: RowParts | null;
    switch (tense) {
      case 'present':
        parts = defective && person !== 2 ? null : simpleParts(spec.pres[person]);
        break;
      case 'passe-simple':
        parts = defective && person !== 2 ? null : simpleParts(spec.ps[person]);
        break;
      case 'imparfait':
        parts = stemParts(spec.imp[person], IMP_ENDINGS[person], defective, person);
        break;
      case 'futur':
        parts = stemParts(spec.fut, FUT_ENDINGS[person], defective, person);
        break;
      case 'conditionnel':
        parts = stemParts(spec.fut, IMP_ENDINGS[person], defective, person);
        break;
      case 'passe-compose':
        parts = compoundParts(verb, person);
        break;
      default:
        parts = null;
    }
    return buildRow(verb, tense, person, parts);
  });
  if (rows.every((row) => row.missing)) {
    return {
      tense,
      rows: [],
      rule: '',
      notes: spec.notes.filter((n) => n.tense === tense || n.tense === 'all').map((n) => n.text),
      unavailable: noFormAtAll(verb, tense),
    };
  }
  return { tense, rows, rule: ruleFor(verb, tense, rows), notes };
}

/** Tous les temps d'un verbe, dans l'ordre d'affichage. */
export function conjugateAll(verb: VerbInfo, includeConditional = true): ConjugationTable[] {
  return TENSE_ORDER.filter((t) => includeConditional || t !== 'conditionnel').map((t) => conjugate(verb, t));
}

/** Le tableau recopié dans un cahier : un temps, une ligne par personne. */
export function tableAsText(verb: VerbInfo, table: ConjugationTable): string {
  const title = `${verb.display} — ${TENSES[table.tense].label}`;
  if (table.unavailable) return `${title}\n${table.unavailable}`;
  const lines = table.rows.filter((r) => !r.missing).map((r) => r.text);
  return [title, ...lines].join('\n');
}

/* ------------------------------ « Je m'entraîne » ------------------------------ */

export type AnswerCheck = 'ok' | 'accents' | 'no';

const SUBJECT_PREFIX = /^(?:j'|je |tu |il\/elle\/on |il |elle |on |nous |vous |ils\/elles |ils |elles )/;
const REFLEXIVE_PREFIX = /^(?:me |m'|te |t'|se |s'|nous |vous )/;

/** Les pronoms sujets de chaque personne : un autre pronom tapé devant la forme la rend fausse (« ils mangeons » pour « nous mangeons »). */
const SUBJECTS_OF: Record<Person, readonly string[]> = {
  0: ["j'", 'je '],
  1: ['tu '],
  2: ['il/elle/on ', 'il ', 'elle ', 'on '],
  3: ['nous '],
  4: ['vous '],
  5: ['ils/elles ', 'ils ', 'elles '],
};
/** Les pronoms réfléchis de chaque personne (« je me lave », « nous nous lavons »). */
const REFLEXIVES_OF: Record<Person, readonly string[]> = {
  0: ['me ', "m'"],
  1: ['te ', "t'"],
  2: ['se ', "s'"],
  3: ['nous '],
  4: ['vous '],
  5: ['se ', "s'"],
};

/**
 * Les écritures possibles de ce que l'enfant a tapé, avec ou sans pronom devant. Le pronom retiré est celui de la personne demandée :
 * avec un autre pronom (sujet ou réfléchi), la forme n'est pas retirée et ne peut pas être jugée juste.
 */
function typedVariants(typed: string, pronominal: boolean, impersonal: boolean, person: Person, elided?: boolean): string[] {
  const t = normalizeTyped(typed);
  const out = [t];
  const subject = SUBJECT_PREFIX.exec(t)?.[0];
  if (subject === undefined) return out;
  // « on pleut », « elle faut » : un verbe impersonnel n'a que le « il ».
  let allowed: readonly string[] = impersonal ? ['il '] : SUBJECTS_OF[person];
  // « j'aime » mais « je mange », « je m'appelle » mais « je me lave » : le pronom s'élide ou non selon le mot qui suit. « je aime », « j'mange »,
  // « je me appelle » sont des fautes, pas des formes justes sans pronom (l'imperatif n'a pas de pronom sujet : `elided` y est inconnu).
  if (!impersonal && person === 0 && elided !== undefined) allowed = pronominal ? ['je '] : elided ? ["j'"] : ['je '];
  if (!allowed.includes(subject)) return out;
  const noSubject = t.slice(subject.length);
  out.push(noSubject);
  if (pronominal) {
    const reflexive = REFLEXIVE_PREFIX.exec(noSubject)?.[0];
    const reflexiveElidesAsExpected = elided === undefined || (reflexive !== undefined && reflexive.endsWith("'") === elided);
    if (reflexive !== undefined && REFLEXIVES_OF[person].includes(reflexive) && reflexiveElidesAsExpected) out.push(noSubject.slice(reflexive.length));
  }
  return out;
}

/**
 * L'apostrophe oubliée, comme on fait sur une tablette où elle est cachée derrière une touche : « jaime », « j aime », « tu tappelles », « il sappelle » se lisent
 * « j'aime », « tu t'appelles », « il s'appelle ». Ce n'est qu'une autre lecture de ce que l'enfant a tapé : elle ne vaut que si elle donne la forme juste.
 */
function restoreElision(typed: string): string {
  const words = typed.split(' ');
  const SUBJECT_WORDS = ['je', 'tu', 'il', 'elle', 'on', 'ils', 'elles', 'nous', 'vous'];
  const VOWEL_START = /^[aeiouyâàéèêëîïôöùûh]/u;
  // Un pronom élidé se trouve à une place : le premier mot (« jaime »), ou le deuxième quand le premier est le sujet (« tu tappelles »). Ailleurs, « mange » reste « mange ».
  const glue = (index: number, letters: string): void => {
    const word = words[index];
    if (word === undefined) return;
    if (word.length === 1 && letters.includes(word) && words[index + 1] !== undefined && VOWEL_START.test(words[index + 1])) {
      words.splice(index, 2, `${word}'${words[index + 1]}`);
      return;
    }
    const m = new RegExp(`^([${letters}])([aeiouyâàéèêëîïôöùûh].*)$`, 'u').exec(word);
    if (m) words[index] = `${m[1]}'${m[2]}`;
  };
  if (SUBJECT_WORDS.includes(words[0] ?? '')) glue(1, 'mts');
  else glue(0, 'jmts');
  return words.join(' ');
}

/**
 * Compare la réponse de l'enfant à la forme attendue.
 * `ok` : bonne forme (pronom devant ou non) ; `accents` : les lettres sont bonnes, mais pas les accents ; `no` sinon.
 */
export function checkAnswer(verb: VerbInfo, row: ConjugationRow, typed: string): AnswerCheck {
  if (row.missing || typed.trim() === '') return 'no';
  // Un pronom élidé (« j'aime », « tu t'habilles ») ou non (« je mange », « tu te laves ») : l'impératif écrit « (tu) » sans pronom sujet, il garde la tolérance.
  const elided = row.label.startsWith('(') ? undefined : row.glue;
  const asTyped = normalizeTyped(typed);
  const withElision = restoreElision(asTyped);
  const variants = [
    ...typedVariants(typed, verb.pronominal, Boolean(verb.spec.defective), row.person, elided),
    ...(withElision === asTyped ? [] : typedVariants(withElision, verb.pronominal, Boolean(verb.spec.defective), row.person, elided)),
  ];
  const accepted = [...row.accepted, normalizeTyped(row.text)];
  if (variants.some((v) => accepted.includes(v))) return 'ok';
  const loose = accepted.map(stripAccents);
  if (variants.some((v) => loose.includes(stripAccents(v)))) return 'accents';
  return 'no';
}
