/**
 * Verbes du 1er groupe (-er) : une règle régulière et les particularités d'orthographe qu'un élève de 6e rencontre.
 *
 * Particularités gérées :
 * - -ger : ge devant a et o (« mangeons », « il mangeait ») ;
 * - -cer : ç devant a et o (« commençons », « il commençait ») ;
 * - -eler / -eter : consonne doublée devant un e muet (« appelle », « jette ») ou accent grave (« achète », « gèle ») ;
 * - e + consonne + er (lever, mener, peser…) : è devant un e muet (« je lève ») ;
 * - é + consonne + er (céder, espérer, répéter…) : è devant un e muet (« je cède »), mais é au futur (« je céderai ») ;
 * - -yer : y devant a, o ; i devant un e muet (« j'envoie », « nous envoyons ») ; futur de « envoyer » : « enverrai » ;
 * - -ier, -uer, -ouer, -éer : réguliers (« nous étudiions », « créer »).
 * « aller » est traité à part : c'est le seul verbe en -er du 3e groupe.
 *
 * Un verbe en -er absent des listes est conjugué d'après sa terminaison et marqué « non vérifié » : c'est sûr sauf
 * pour -eler / -eter (consonne doublée ou accent ?), que le moteur signale.
 */

import type { TenseId, VerbSpec } from './types';
import { je } from './utils';

/** Verbes en -eler / -eter qui prennent un accent grave au lieu de doubler la consonne. */
export const EL_ET_ACCENT = new Set([
  'acheter', 'racheter', 'geler', 'dégeler', 'congeler', 'surgeler', 'peler', 'marteler', 'modeler', 'remodeler',
  'harceler', 'haleter', 'celer', 'déceler', 'receler', 'ciseler', 'démanteler', 'écarteler', 'fureter',
  'crocheter', 'fileter', 'corseter', 'bégueter',
]);

/** Verbes en -eler / -eter qui doublent la consonne. */
export const EL_ET_DOUBLE = new Set([
  'appeler', 'rappeler', 'épeler', 'jeter', 'rejeter', 'projeter', 'feuilleter', 'étiqueter', 'renouveler',
  'cacheter', 'décacheter', 'chanceler', 'ensorceler', 'morceler', 'ruisseler', 'museler', 'niveler', 'déniveler',
  'atteler', 'craqueler', 'bosseler', 'étinceler', 'empaqueter', 'ficeler', 'grommeler', 'amonceler', 'carreler',
  'denteler', 'javeler', 'pelleter', 'pommeler', 'tacheter',
]);

/** Verbes en -er qui prennent l'auxiliaire être au passé composé. */
export const ETRE_ER = new Set(['arriver', 'entrer', 'rentrer', 'rester', 'tomber', 'retomber', 'retourner', 'monter', 'remonter', 'passer', 'demeurer', 'décéder']);
/** Verbes qui prennent aussi avoir quand ils ont un complément d'objet. */
export const DOUBLE_AUX = new Set(['monter', 'remonter', 'rentrer', 'retourner', 'passer', 'sortir', 'descendre', 'entrer']);
/** h aspiré : pas d'élision (« le héros », donc « je hurle »). */
export const H_ASPIRE = new Set([
  'hurler', 'heurter', 'hisser', 'harceler', 'harponner', 'hacher', 'hausser', 'hanter', 'happer', 'hasarder',
  'hennir', 'hérisser', 'houspiller', 'héler', 'haïr', 'haleter', 'harasser', 'hocher',
  // « se hâter » : « je me hâte » (jamais « je m'hâte »), comme « le hâle », « la huée », « le handicap ».
  'hâter', 'hâler', 'haler', 'huer', 'hululer', 'handicaper', 'harnacher', 'haranguer', 'hoqueter', 'herser', 'hâbler',
]);

/** Les verbes de la météo ne se disent qu'avec « il » (« il neige »), comme « pleuvoir ». */
export const IMPERSONAL_ER = new Set(['neiger', 'venter', 'grêler', 'bruiner']);

const ER_ENDINGS_PS = ['ai', 'as', 'a', 'âmes', 'âtes', 'èrent'] as const;
const ER_ENDINGS_IMP = ['ais', 'ais', 'ait', 'ions', 'iez', 'aient'] as const;
const ER_ENDINGS_PRES = ['e', 'es', 'e', 'ons', 'ez', 'ent'] as const;

type Spelling = 'ger' | 'cer' | null;

/** ge devant a, o, â ; ç devant a, o, â, u. */
function adapt(stem: string, ending: string, spelling: Spelling): string {
  if (spelling === 'ger' && stem.endsWith('g') && /^[aoâ]/.test(ending)) return `${stem}e`;
  if (spelling === 'cer' && stem.endsWith('c') && /^[aoâu]/.test(ending)) return `${stem.slice(0, -1)}ç`;
  return stem;
}

function join(stem: string, ending: string, spelling: Spelling): string {
  return `${adapt(stem, ending, spelling)}|${ending}`;
}

type Family = 'yer' | 'double' | 'accent' | 'lever' | 'ceder' | 'plain';

interface Plan {
  family: Family;
  /** Radical devant un e muet (e, es, ent, -e de l'impératif). */
  stemA: string;
  /** Radical devant une terminaison prononcée (ons, ez, imparfait, passé simple). */
  stemB: string;
  fut: string;
  verified: boolean;
  notes: Array<{ tense: TenseId | 'all'; text: string }>;
}

function plan(inf: string): Plan {
  const base = inf.slice(0, -2);
  const last = base[base.length - 1];
  const notes: Plan['notes'] = [];
  const spelling: Spelling = inf.endsWith('ger') ? 'ger' : inf.endsWith('cer') ? 'cer' : null;

  const nousForm = `${adapt(base, 'ons', spelling)}ons`;
  let family: Family = 'plain';
  let stemA = base;
  let futStem = inf;
  let verified = true;

  if (last === 'y') {
    family = 'yer';
    stemA = `${base.slice(0, -1)}i`;
    futStem = `${stemA}er`;
    if (inf === 'envoyer' || inf === 'renvoyer') futStem = `${base.slice(0, -2)}err`;
    notes.push({
      tense: 'present',
      text: `Devant un e muet, le y devient i : ${je(`${stemA}e`)}, ils ${stemA}ent (mais nous ${nousForm}).`,
    });
  } else if (/(?:[^aeiouyàâäéèêëîïôöùûü]|[qg]u)e[lt]$/.test(base)) {
    const l = base[base.length - 1];
    if (EL_ET_ACCENT.has(inf)) {
      family = 'accent';
      stemA = `${base.slice(0, -2)}è${l}`;
      futStem = `${stemA}er`;
      notes.push({ tense: 'present', text: `Devant un e muet, le e devient è : ${je(`${stemA}e`)}, ils ${stemA}ent (mais nous ${nousForm}).` });
    } else {
      family = 'double';
      stemA = `${base}${l}`;
      futStem = `${stemA}er`;
      verified = EL_ET_DOUBLE.has(inf);
      if (verified) notes.push({ tense: 'present', text: `Devant un e muet, on double le ${l} : ${je(`${stemA}e`)}, ils ${stemA}ent (mais nous ${nousForm}).` });
      // Verbe inconnu : la règle n'est pas sûre. Les deux écritures possibles, aux temps où le e muet se trouve.
      else for (const tense of ['present', 'futur', 'conditionnel', 'imperatif'] as const) {
        notes.push({ tense, text: `Ici, j’ai doublé le ${l} : ${je(`${stemA}e`)}. Mais il faut peut-être un accent : ${je(`${base.slice(0, -2)}è${l}e`)}.` });
      }
    }
  } else if (/[^aeiouyàâäéèêëîïôöùûü]e[bcdfgjkmnpqrsvz]$/.test(base) || /^(?:dés)?sevr$/.test(base)) {
    // Jamais -exer (« vexer », « annexer » : je vexe, j'annexe). « Sevrer » (je sèvre) est le seul en -evrer.
    family = 'lever';
    stemA = /evr$/.test(base) ? base.replace(/evr$/, 'èvr') : `${base.slice(0, -2)}è${base.slice(-1)}`;
    futStem = `${stemA}er`;
    notes.push({ tense: 'present', text: `Devant un e muet, le e devient è : ${je(`${stemA}e`)}, ils ${stemA}ent (mais nous ${nousForm}).` });
  } else if (/é(?:[^aeiouyàâäéèêëîïôöùûü]{1,2}|gu)$/.test(base)) {
    family = 'ceder';
    const at = base.search(/é(?:[^aeiouyàâäéèêëîïôöùûü]{1,2}|gu)$/);
    stemA = `${base.slice(0, at)}è${base.slice(at + 1)}`;
    futStem = inf;
    notes.push({
      tense: 'present',
      text: `Devant un e muet, le é devient è : ${je(`${stemA}e`)}, ils ${stemA}ent (mais nous ${nousForm}).`,
    });
    notes.push({ tense: 'futur', text: `Au futur, le é ne change pas : ${je(`${base}erai`)}.` });
  }

  if (spelling === 'ger') {
    notes.push({
      tense: 'present',
      text: `Devant a ou o, le g devient ge : nous ${adapt(base, 'ons', 'ger')}ons.`,
    });
    notes.push({ tense: 'imparfait', text: `Devant a, le g devient ge : il ${adapt(base, 'ait', 'ger')}ait.` });
  }
  if (spelling === 'cer') {
    notes.push({ tense: 'present', text: `Devant a ou o, le c devient ç : nous ${adapt(base, 'ons', 'cer')}ons.` });
    notes.push({ tense: 'imparfait', text: `Devant a, le c devient ç : il ${adapt(base, 'ait', 'cer')}ait.` });
  }
  if (inf === 'demeurer') {
    notes.push({ tense: 'passe-compose', text: 'Quand « demeurer » veut dire « habiter », on emploie avoir : il a demeuré à Lyon. Avec être, il veut dire « rester ».' });
  }
  return { family, stemA, stemB: base, fut: futStem, verified, notes };
}

/** Construit la fiche d'un verbe du 1er groupe à partir de son infinitif (qui finit par -er). */
export function buildGroup1(inf: string): VerbSpec {
  const base = inf.slice(0, -2);
  const spelling: Spelling = inf.endsWith('ger') ? 'ger' : inf.endsWith('cer') ? 'cer' : null;
  const p = plan(inf);
  const aux = ETRE_ER.has(inf) ? 'etre' : 'avoir';

  const stems = [p.stemA, p.stemA, p.stemA, p.stemB, p.stemB, p.stemA];
  const pres = stems.map((s, i) => join(s, ER_ENDINGS_PRES[i], spelling));
  const imp = ER_ENDINGS_IMP.map((e) => adapt(p.stemB, e, spelling));
  const ps = ER_ENDINGS_PS.map((e) => join(p.stemB, e, spelling));
  const imper = [join(p.stemA, 'e', spelling), join(p.stemB, 'ons', spelling), join(p.stemB, 'ez', spelling)];

  // -ayer : « je paie » ou « je paye », « je paierai » ou « je payerai », « paie » ou « paye » (les autres -yer n'ont qu'une écriture).
  const withY: VerbSpec['alt'] | undefined =
    p.family === 'yer' && /ay$/.test(base)
      ? { pres: ER_ENDINGS_PRES.map((e) => `${base}|${e}`), fut: inf, imper: [`${base}|e`, `${base}|ons`, `${base}|ez`] }
      : undefined;

  const impersonal = IMPERSONAL_ER.has(inf);
  const notes = impersonal
    ? [
        // « nous neigeons » n'existe pas : la remarque du présent ne vaut que pour les autres verbes.
        ...p.notes.filter((n) => n.tense !== 'present'),
        {
          tense: 'all' as const,
          text: `« ${inf} » ne se dit qu’avec « il » : il ${pres[2].replace('|', '')}, il ${imp[2]}ait, il ${p.fut}a.`,
        },
      ]
    : p.notes;

  return {
    inf,
    group: 1,
    aux,
    pp: `${base}|é`,
    pres,
    imp,
    fut: p.fut,
    ps,
    imper: impersonal ? null : imper,
    notes,
    defective: impersonal || undefined,
    alt: withY,
    hAspire: H_ASPIRE.has(inf),
    doubleAux: DOUBLE_AUX.has(inf),
    verified: p.verified,
  };
}

/** « aller » : le seul verbe en -er du 3e groupe. */
export function buildAller(): VerbSpec {
  return {
    inf: 'aller',
    group: 3,
    aux: 'etre',
    pp: 'all|é',
    pres: ['vais', 'vas', 'va', 'all|ons', 'all|ez', 'vont'],
    imp: Array(6).fill('all'),
    fut: 'ir',
    ps: ER_ENDINGS_PS.map((e) => `all|${e}`),
    imper: ['va', 'all|ons', 'all|ez'],
    notes: [
      { tense: 'all', text: 'Aller est le seul verbe en -er du 3e groupe : il est très irrégulier.' },
      { tense: 'present', text: 'Au présent, les formes je vais, tu vas, il va, ils vont sont à apprendre par cœur.' },
    ],
    verified: true,
  };
}
