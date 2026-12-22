/**
 * Verbes du 3e groupe et verbes irréguliers : des TABLES, jamais des devinettes.
 * Un verbe du 3e groupe qui n'est pas ici n'est pas conjugué par le moteur (voir `resolveVerb`).
 *
 * Les verbes sont regroupés en familles qui se conjuguent pareil (prendre → apprendre, comprendre…) ;
 * chaque famille est une petite fonction qui écrit la fiche à partir de l'infinitif.
 * Les formes portent une barre « | » entre le radical et la terminaison (voir `types.ts`).
 */

import { DOUBLE_AUX, buildAller } from './groupe1';
import type { Auxiliary, TenseId, VerbSpec } from './types';
import { je } from './utils';

type Note = { tense: TenseId | 'all'; text: string };

const E6 = ['e', 'es', 'e', 'ons', 'ez', 'ent'] as const;
const S6 = ['s', 's', 't', 'ons', 'ez', 'ent'] as const;
const X6 = ['x', 'x', 't', 'ons', 'ez', 'ent'] as const;
const PS_I = ['is', 'is', 'it', 'îmes', 'îtes', 'irent'] as const;
const PS_U = ['us', 'us', 'ut', 'ûmes', 'ûtes', 'urent'] as const;
const PS_IN = ['ins', 'ins', 'int', 'înmes', 'întes', 'inrent'] as const;

type Six = readonly [string, string, string, string, string, string];

function forms(radicals: Six, ends: readonly string[]): string[] {
  return radicals.map((s, i) => `${s}|${ends[i]}`);
}
const same = (s: string): Six => [s, s, s, s, s, s];
/** Radicaux : singulier (je, tu, il), pluriel (nous, vous) et 3e personne du pluriel. */
const stems = (sing: string, plu: string, third: string = plu): Six => [sing, sing, sing, plu, plu, third];
const psI = (s: string) => forms(same(s), PS_I);
const psU = (s: string) => forms(same(s), PS_U);
const psIn = (s: string) => forms(same(s), PS_IN);

interface Def {
  inf: string;
  aux?: Auxiliary;
  pres: string[];
  /** Radical de l'imparfait (le radical de « nous » au présent, sauf pour être) ; `null` : pas d'imparfait (« frire », « clore »). */
  imp: string | null;
  fut: string;
  ps: string[];
  pp: string;
  /** `undefined` : dérivé du présent ; `null` : pas d'impératif. */
  imper?: string[] | null;
  notes?: Note[];
  defective?: boolean;
  alt?: VerbSpec['alt'];
}

/** L'impératif se tire du présent : tu, nous, vous (le -s de « tu -es » tombe : « ouvre »). */
function deriveImperative(pres: string[]): string[] {
  return [pres[1].replace(/es$/, 'e'), pres[3], pres[4]];
}

function spec(d: Def): VerbSpec {
  return {
    inf: d.inf,
    group: 3,
    aux: d.aux ?? 'avoir',
    pp: d.pp,
    pres: d.pres,
    imp: Array(6).fill(d.imp ?? ''),
    fut: d.fut,
    ps: d.ps,
    imper: d.imper === undefined ? deriveImperative(d.pres) : d.imper,
    notes: d.notes ?? [],
    defective: d.defective,
    alt: d.alt,
    doubleAux: DOUBLE_AUX.has(d.inf),
    verified: true,
  };
}

/* ------------------------------ Familles ------------------------------ */

/** partir, sortir, dormir, sentir, servir, mentir… : je pars, nous partons. */
function partirType(inf: string, aux: Auxiliary = 'avoir'): VerbSpec {
  const plu = inf.slice(0, -2);
  const sing = plu.slice(0, -1);
  return spec({
    inf,
    aux,
    pres: forms(stems(sing, plu), S6),
    imp: plu,
    fut: inf,
    ps: psI(plu),
    pp: `${plu}|i`,
    notes: [
      { tense: 'present', text: `Au singulier, la dernière consonne du radical tombe : ${je(`${sing}s`)}, mais nous ${plu}ons.` },
    ],
  });
}

/** ouvrir, offrir, couvrir, souffrir, cueillir… : j'ouvre (comme un verbe en -er). */
function ouvrirType(inf: string): VerbSpec {
  const stem = inf.slice(0, -2);
  const cueillir = inf.endsWith('cueillir');
  // tressaillir, assaillir, défaillir : « il tressaille », mais le participe est « tressailli » et le futur « tressaillira ».
  const aillir = inf.endsWith('aillir');
  return spec({
    inf,
    pres: forms(same(stem), E6),
    imp: stem,
    fut: cueillir ? `${stem}er` : inf,
    ps: psI(stem),
    pp: cueillir || aillir ? `${stem}|i` : `${stem.slice(0, -1)}ert`,
    notes: [
      {
        tense: 'present',
        text: `Ce verbe en -ir se conjugue au présent comme un verbe en -er : ${je(`${stem}e`)}, tu ${stem}es, il ${stem}e.`,
      },
    ],
  });
}

/** venir, tenir et leurs composés : je viens, nous venons, ils viennent. */
function venirType(inf: string, aux: Auxiliary): VerbSpec {
  const root = inf.slice(0, -4); // « v », « dev », « t », « maint »…
  return spec({
    inf,
    aux,
    pres: forms(stems(`${root}ien`, `${root}en`, `${root}ienn`), S6),
    imp: `${root}en`,
    fut: `${root}iendr`,
    ps: psIn(root),
    pp: `${root}en|u`,
    notes: [
      { tense: 'present', text: `Le radical change : ${je(`${root}iens`)}, nous ${root}enons, ils ${root}iennent.` },
      { tense: 'passe-simple', text: `Au passé simple : il ${root}int, ils ${root}inrent.` },
    ],
  });
}

/** prendre, apprendre, comprendre, surprendre… */
function prendreType(inf: string): VerbSpec {
  const root = inf.slice(0, -5); // « pr », « appr », « compr »…
  return spec({
    inf,
    pres: [`${root}end|s`, `${root}end|s`, `${root}en|d`, `${root}en|ons`, `${root}en|ez`, `${root}enn|ent`],
    imp: `${root}en`,
    fut: `${root}endr`,
    ps: psI(root),
    pp: `${root}is`,
    notes: [{ tense: 'present', text: `Le radical change : il ${root}end, nous ${root}enons, ils ${root}ennent.` }],
  });
}

/** mettre, permettre, promettre, remettre… */
function mettreType(inf: string): VerbSpec {
  const root = inf.slice(0, -6); // « », « per », « pro »…
  return spec({
    inf,
    pres: [`${root}met|s`, `${root}met|s`, `${root}me|t`, `${root}mett|ons`, `${root}mett|ez`, `${root}mett|ent`],
    imp: `${root}mett`,
    fut: `${root}mettr`,
    ps: psI(`${root}m`),
    pp: `${root}mis`,
  });
}

/** attendre, répondre, vendre, perdre, entendre… : j'attends, il attend. */
function dreType(inf: string, aux: Auxiliary = 'avoir'): VerbSpec {
  const b = inf.slice(0, -2); // « attend »
  return spec({
    inf,
    aux,
    pres: [`${b}|s`, `${b}|s`, `${b.slice(0, -1)}|d`, `${b}|ons`, `${b}|ez`, `${b}|ent`],
    imp: b,
    fut: `${b}r`,
    ps: psI(b),
    pp: `${b}|u`,
    notes: [{ tense: 'present', text: `À la 3e personne du singulier, la terminaison est -d : il ${b}.` }],
  });
}

/** peindre, craindre, joindre, éteindre… : je peins, nous peignons. */
function peindreType(inf: string): VerbSpec {
  const root = inf.slice(0, -4); // « pei », « crai », « joi »
  return spec({
    inf,
    pres: forms(stems(`${root}n`, `${root}gn`), S6),
    imp: `${root}gn`,
    fut: `${root}ndr`,
    ps: psI(`${root}gn`),
    pp: `${root}nt`,
    notes: [{ tense: 'present', text: `Au pluriel, le radical prend un g : nous ${root}gnons, ils ${root}gnent.` }],
  });
}

function lireType(inf: string): VerbSpec {
  const r = inf.slice(0, -4);
  return spec({
    inf,
    pres: forms(stems(`${r}li`, `${r}lis`), S6),
    imp: `${r}lis`,
    fut: `${r}lir`,
    ps: psU(`${r}l`),
    pp: `${r}lu`,
  });
}

function ecrireType(inf: string): VerbSpec {
  const r = inf.slice(0, -5);
  return spec({
    inf,
    pres: forms(stems(`${r}cri`, `${r}criv`), S6),
    imp: `${r}criv`,
    fut: `${r}crir`,
    ps: psI(`${r}criv`),
    pp: `${r}crit`,
    notes: [{ tense: 'present', text: `Au pluriel, on entend le v : nous ${r}crivons, ils ${r}crivent.` }],
  });
}

function direType(inf: string, vousDites: boolean): VerbSpec {
  const r = inf.slice(0, -4);
  return spec({
    inf,
    pres: [`${r}di|s`, `${r}di|s`, `${r}di|t`, `${r}dis|ons`, vousDites ? `${r}di|tes` : `${r}dis|ez`, `${r}dis|ent`],
    imp: `${r}dis`,
    fut: `${r}dir`,
    ps: psI(`${r}d`),
    pp: `${r}dit`,
    notes: vousDites ? [{ tense: 'present', text: `Avec « vous », ce verbe fait : vous ${r}dites.` }] : [],
  });
}

function rireType(inf: string): VerbSpec {
  const r = inf.slice(0, -4);
  return spec({
    inf,
    pres: forms(same(`${r}ri`), S6),
    imp: `${r}ri`,
    fut: `${r}rir`,
    ps: psI(`${r}r`),
    pp: `${r}ri`,
  });
}

function voirType(inf: string, futureStem?: string): VerbSpec {
  const r = inf.slice(0, -4);
  return spec({
    inf,
    pres: forms(stems(`${r}voi`, `${r}voy`, `${r}voi`), S6),
    imp: `${r}voy`,
    fut: futureStem ?? `${r}verr`,
    ps: psI(`${r}v`),
    pp: `${r}vu`,
    notes: futureStem ? [] : [{ tense: 'futur', text: `Au futur, ce verbe double le r : ${je(`${r}verrai`)}.` }],
  });
}

function recevoirType(inf: string): VerbSpec {
  const r = inf.slice(0, -6); // « re », « aper », « con », « dé »…
  return spec({
    inf,
    pres: forms(stems(`${r}çoi`, `${r}cev`, `${r}çoiv`), S6),
    imp: `${r}cev`,
    fut: `${r}cevr`,
    ps: psU(`${r}ç`),
    pp: `${r}çu`,
    notes: [{ tense: 'present', text: `Le c prend une cédille devant o : ${je(`${r}çois`)}, mais nous ${r}cevons.` }],
  });
}

function courirType(inf: string): VerbSpec {
  const r = inf.slice(0, -6);
  return spec({
    inf,
    pres: forms(same(`${r}cour`), S6),
    imp: `${r}cour`,
    fut: `${r}courr`,
    ps: psU(`${r}cour`),
    pp: `${r}cour|u`,
    notes: [{ tense: 'futur', text: `Au futur, ce verbe double le r : ${je(`${r}courrai`)}.` }],
  });
}

function connaitreType(inf: string, aux: Auxiliary = 'avoir'): VerbSpec {
  const r = inf.slice(0, -5); // « conn », « par », « appar »…
  return spec({
    inf,
    aux,
    pres: forms([`${r}ai`, `${r}ai`, `${r}aî`, `${r}aiss`, `${r}aiss`, `${r}aiss`], S6),
    imp: `${r}aiss`,
    fut: `${r}aîtr`,
    ps: psU(r),
    pp: `${r}u`,
    notes: [{ tense: 'present', text: `Devant le t, le i prend un accent circonflexe : il ${r}aît.` }],
  });
}

function vivreType(inf: string): VerbSpec {
  const r = inf.slice(0, -5);
  return spec({
    inf,
    pres: forms(stems(`${r}vi`, `${r}viv`), S6),
    imp: `${r}viv`,
    fut: `${r}vivr`,
    ps: psU(`${r}véc`),
    pp: `${r}vécu`,
  });
}

function suivreType(inf: string): VerbSpec {
  const r = inf.slice(0, -6);
  return spec({
    inf,
    pres: forms(stems(`${r}sui`, `${r}suiv`), S6),
    imp: `${r}suiv`,
    fut: `${r}suivr`,
    ps: psI(`${r}suiv`),
    pp: `${r}suivi`,
  });
}

function faireType(inf: string): VerbSpec {
  const r = inf.slice(0, -5);
  return spec({
    inf,
    pres: [`${r}fai|s`, `${r}fai|s`, `${r}fai|t`, `${r}fais|ons`, `${r}fai|tes`, `${r}f|ont`],
    imp: `${r}fais`,
    fut: `${r}fer`,
    ps: psI(`${r}f`),
    pp: `${r}fait`,
    notes: [
      {
        tense: 'present',
        text: `Avec « vous », ce verbe fait : vous ${r}faites ; avec « ils » : ils ${r}font. Dans « nous ${r}faisons », le ai se prononce comme un e.`,
      },
    ],
  });
}

function conduireType(inf: string): VerbSpec {
  const r = inf.slice(0, -3); // « condu », « constru »…
  return spec({
    inf,
    pres: forms(stems(`${r}i`, `${r}is`), S6),
    imp: `${r}is`,
    fut: `${r}ir`,
    ps: psI(`${r}is`),
    pp: `${r}it`,
  });
}

function battreType(inf: string): VerbSpec {
  const r = inf.slice(0, -6);
  return spec({
    inf,
    pres: [`${r}bat|s`, `${r}bat|s`, `${r}ba|t`, `${r}batt|ons`, `${r}batt|ez`, `${r}batt|ent`],
    imp: `${r}batt`,
    fut: `${r}battr`,
    ps: psI(`${r}batt`),
    pp: `${r}batt|u`,
  });
}

function plaireType(inf: string): VerbSpec {
  const r = inf.slice(0, -6);
  return spec({
    inf,
    pres: forms([`${r}plai`, `${r}plai`, `${r}plaî`, `${r}plais`, `${r}plais`, `${r}plais`], S6),
    imp: `${r}plais`,
    fut: `${r}plair`,
    ps: psU(`${r}pl`),
    pp: `${r}plu`,
    notes: [{ tense: 'present', text: `Devant le t, le i prend un accent circonflexe : il ${r}plaît.` }],
  });
}

/**
 * soustraire, extraire, distraire, abstraire, traire : je soustrais, nous soustrayons, ils soustraient. Pas de passé simple
 * (« je soustraisis » n'existe pas) ; le participe passé est « soustrait ».
 */
function traireType(inf: string): VerbSpec {
  const r = inf.slice(0, -3); // « soustra »
  return spec({
    inf,
    pres: forms(stems(`${r}i`, `${r}y`, `${r}i`), S6),
    imp: `${r}y`,
    fut: `${r}ir`,
    ps: ['', '', '', '', '', ''],
    pp: `${r}it`,
    notes: [
      { tense: 'present', text: `Au pluriel, le i devient y : nous ${r}yons, vous ${r}yez, mais ils ${r}ient.` },
    ],
  });
}

/** conquérir, acquérir, requérir : je conquiers, nous conquérons, ils conquièrent ; futur « conquerr- ». */
function conquerirType(inf: string): VerbSpec {
  const r = inf.slice(0, -4); // « conqu »
  return spec({
    inf,
    pres: forms(stems(`${r}ier`, `${r}ér`, `${r}ièr`), S6),
    imp: `${r}ér`,
    fut: `${r}err`,
    ps: psI(r),
    pp: `${r}is`,
    notes: [{ tense: 'present', text: `Le radical change : ${je(`${r}iers`)}, nous ${r}érons, ils ${r}ièrent. Au futur, deux r : ${je(`${r}errai`)}.` }],
  });
}

/** conclure, exclure, inclure : je conclus, nous concluons (« inclus » au participe). */
function concluType(inf: string, pp: string): VerbSpec {
  const r = inf.slice(0, -2); // « conclu »
  return spec({
    inf,
    pres: forms(same(r), S6),
    imp: r,
    fut: inf.slice(0, -1), // « conclur »
    ps: psU(inf.slice(0, -3)), // « concl » + us
    pp,
    notes: [{ tense: 'present', text: `Le u reste partout : ${je(`${r}s`)}, nous ${r}ons, ils ${r}ent.` }],
  });
}

/** vaincre, convaincre : je vaincs, il vainc (sans t), nous vainquons. */
function vaincreType(inf: string): VerbSpec {
  const r = inf.slice(0, -2); // « vainc »
  const q = `${r.slice(0, -1)}qu`; // « vainqu »
  return spec({
    inf,
    pres: [`${r}|s`, `${r}|s`, `${r}|`, `${q}|ons`, `${q}|ez`, `${q}|ent`],
    imp: q,
    fut: `${r}r`,
    ps: psI(q),
    pp: `${r}|u`,
    notes: [
      {
        tense: 'present',
        text: `Devant une terminaison qui se prononce, le c devient qu : nous ${q}ons. À « il », pas de t : il ${r}.`,
      },
    ],
  });
}

/** rompre, interrompre, corrompre : comme « attendre », mais « il rompt » prend un t. */
function rompreType(inf: string): VerbSpec {
  const b = inf.slice(0, -2); // « romp »
  return spec({
    inf,
    pres: forms(same(b), S6),
    imp: b,
    fut: `${b}r`,
    ps: psI(b),
    pp: `${b}|u`,
    notes: [{ tense: 'present', text: `À la 3e personne du singulier, la terminaison est -t : il ${b}t.` }],
  });
}

/** croître (je croîs, il croît : l'accent évite la confusion avec croire) et accroître (j'accrois, il accroît). */
function croitreType(inf: string): VerbSpec {
  const bare = inf === 'croître';
  const r = inf.slice(0, -5); // « cr », « accr »
  const sing = bare ? `${r}oî` : `${r}oi`;
  return spec({
    inf,
    pres: [`${sing}|s`, `${sing}|s`, `${r}oî|t`, `${r}oiss|ons`, `${r}oiss|ez`, `${r}oiss|ent`],
    imp: `${r}oiss`,
    fut: `${r}oîtr`,
    ps: bare ? ['crû|s', 'crû|s', 'crû|t', 'crû|mes', 'crû|tes', 'crû|rent'] : psU(r),
    pp: bare ? 'crû' : `${r}u`,
    notes: [
      {
        tense: 'present',
        text: bare
          ? 'Croître garde l’accent circonflexe : je croîs, il croît (sans accent, ce serait croire).'
          : 'Devant le t, le i prend un accent circonflexe : il accroît.',
      },
    ],
  });
}

/* ------------------------------ Verbes à part ------------------------------ */

const ETRE = spec({
  inf: 'être',
  pres: ['suis', 'es', 'est', 'sommes', 'êtes', 'sont'],
  imp: 'ét',
  fut: 'ser',
  ps: psU('f'),
  pp: 'été',
  imper: ['sois', 'soyons', 'soyez'],
  notes: [
    { tense: 'all', text: 'Être est le verbe le plus irrégulier : il sert aussi d’auxiliaire (je suis allé).' },
    { tense: 'present', text: 'Au présent, toutes les formes sont à apprendre par cœur.' },
  ],
});

const AVOIR = spec({
  inf: 'avoir',
  pres: ['ai', 'as', 'a', 'av|ons', 'av|ez', 'ont'],
  imp: 'av',
  fut: 'aur',
  ps: psU('e'),
  pp: 'eu',
  imper: ['aie', 'ay|ons', 'ay|ez'],
  notes: [
    { tense: 'all', text: 'Avoir est un verbe très irrégulier : il sert aussi d’auxiliaire (j’ai mangé).' },
    { tense: 'present', text: 'Au présent, j’ai, tu as, il a et ils ont sont à apprendre par cœur.' },
  ],
});

const FALLOIR = spec({
  inf: 'falloir',
  pres: ['', '', 'fau|t', '', '', ''],
  imp: 'fall',
  fut: 'faudr',
  ps: ['', '', 'fall|ut', '', '', ''],
  pp: 'fallu',
  imper: null,
  defective: true,
  notes: [{ tense: 'all', text: 'Falloir n’existe qu’à la 3e personne du singulier : il faut, il fallait, il faudra.' }],
});

const PLEUVOIR = spec({
  inf: 'pleuvoir',
  pres: ['', '', 'pleu|t', '', '', ''],
  imp: 'pleuv',
  fut: 'pleuvr',
  ps: ['', '', 'pl|ut', '', '', ''],
  pp: 'plu',
  imper: null,
  defective: true,
  notes: [{ tense: 'all', text: 'Pleuvoir n’existe qu’à la 3e personne du singulier : il pleut, il pleuvait, il pleuvra.' }],
});

const DEVOIR = spec({
  inf: 'devoir',
  pres: forms(stems('doi', 'dev', 'doiv'), S6),
  imp: 'dev',
  fut: 'devr',
  ps: psU('d'),
  pp: 'dû',
  notes: [{ tense: 'present', text: 'Le radical change : je dois, nous devons, ils doivent.' }],
});

const POUVOIR = spec({
  inf: 'pouvoir',
  pres: forms(stems('peu', 'pouv', 'peuv'), X6),
  imp: 'pouv',
  fut: 'pourr',
  ps: psU('p'),
  pp: 'pu',
  imper: null,
  notes: [
    { tense: 'present', text: 'Je peux et tu peux finissent par -x ; il peut finit par -t.' },
    { tense: 'futur', text: 'Au futur, ce verbe double le r : je pourrai.' },
  ],
});

const VOULOIR = spec({
  inf: 'vouloir',
  pres: forms(stems('veu', 'voul', 'veul'), X6),
  imp: 'voul',
  fut: 'voudr',
  ps: psU('voul'),
  pp: 'voul|u',
  imper: ['veu|x', 'voul|ons', 'voul|ez'],
  notes: [
    { tense: 'present', text: 'Je veux et tu veux finissent par -x ; il veut finit par -t.' },
    { tense: 'imperatif', text: 'Pour demander poliment, on dit aussi : veuillez.' },
  ],
});

const SAVOIR = spec({
  inf: 'savoir',
  pres: forms(stems('sai', 'sav'), S6),
  imp: 'sav',
  fut: 'saur',
  ps: psU('s'),
  pp: 'su',
  imper: ['sach|e', 'sach|ons', 'sach|ez'],
  notes: [{ tense: 'imperatif', text: 'À l’impératif, savoir devient : sache, sachons, sachez.' }],
});

const BOIRE = spec({
  inf: 'boire',
  pres: forms(stems('boi', 'buv', 'boiv'), S6),
  imp: 'buv',
  fut: 'boir',
  ps: psU('b'),
  pp: 'bu',
  notes: [{ tense: 'present', text: 'Le radical change : je bois, nous buvons, ils boivent.' }],
});

const CROIRE = spec({
  inf: 'croire',
  pres: forms(stems('croi', 'croy', 'croi'), S6),
  imp: 'croy',
  fut: 'croir',
  ps: psU('cr'),
  pp: 'cru',
  notes: [{ tense: 'present', text: 'Le i devient y devant une terminaison qui se prononce : nous croyons, vous croyez.' }],
});

const MOURIR = spec({
  inf: 'mourir',
  aux: 'etre',
  pres: forms(stems('meur', 'mour', 'meur'), S6),
  imp: 'mour',
  fut: 'mourr',
  ps: psU('mour'),
  pp: 'mort',
  notes: [{ tense: 'futur', text: 'Au futur, ce verbe double le r : je mourrai.' }],
});

const NAITRE = spec({
  inf: 'naître',
  aux: 'etre',
  pres: forms(['nai', 'nai', 'naî', 'naiss', 'naiss', 'naiss'], S6),
  imp: 'naiss',
  fut: 'naîtr',
  ps: psI('naqu'),
  pp: 'né',
  notes: [{ tense: 'present', text: 'Devant le t, le i prend un accent circonflexe : il naît.' }],
});

/** fuir, s'enfuir : je fuis, nous fuyons, ils fuient. */
function fuirType(inf: string): VerbSpec {
  const r = inf.slice(0, -3); // « f », « enf »
  return spec({
    inf,
    pres: forms(stems(`${r}ui`, `${r}uy`, `${r}ui`), S6),
    imp: `${r}uy`,
    fut: inf,
    ps: psI(`${r}u`),
    pp: `${r}ui`,
  });
}

const RESOUDRE = spec({
  inf: 'résoudre',
  pres: forms(stems('résou', 'résolv'), S6),
  imp: 'résolv',
  fut: 'résoudr',
  ps: psU('résol'),
  pp: 'résol|u',
  notes: [{ tense: 'present', text: 'Le radical change : je résous, nous résolvons, ils résolvent.' }],
});

const TAIRE = spec({
  inf: 'taire',
  pres: forms(stems('tai', 'tais'), S6),
  imp: 'tais',
  fut: 'tair',
  ps: psU('t'),
  pp: 'tu',
  notes: [
    { tense: 'present', text: 'À la 3e personne du singulier, pas d’accent circonflexe : il tait.' },
    { tense: 'passe-simple', text: 'Au passé simple : je tus, il tut, ils turent.' },
  ],
});

/** Deux écritures admises : j'assieds / j'assois, nous asseyons / assoyons, j'assiérai / j'assoirai. */
const ASSEOIR = spec({
  inf: 'asseoir',
  pres: ['assied|s', 'assied|s', 'assied|', 'assey|ons', 'assey|ez', 'assey|ent'],
  imp: 'assey',
  fut: 'assiér',
  ps: psI('ass'),
  pp: 'assis',
  imper: ['assied|s', 'assey|ons', 'assey|ez'],
  notes: [{ tense: 'present', text: 'Le radical change : j’assieds, nous asseyons, ils asseyent. À « il », pas de t : il assied.' }],
  alt: {
    pres: ['assoi|s', 'assoi|s', 'assoi|t', 'assoy|ons', 'assoy|ez', 'assoi|ent'],
    imp: Array(6).fill('assoy'),
    fut: 'assoir',
    imper: ['assoi|s', 'assoy|ons', 'assoy|ez'],
  },
});

/** Pas d'imparfait, de passé simple, ni de pluriel au présent : au pluriel on dit « faire frire ». */
const FRIRE = spec({
  inf: 'frire',
  pres: ['fri|s', 'fri|s', 'fri|t', '', '', ''],
  imp: null,
  fut: 'frir',
  ps: ['', '', '', '', '', ''],
  pp: 'frit',
  imper: ['fri|s', '', ''],
  notes: [
    { tense: 'all', text: 'Frire n’a pas toutes ses formes. Au pluriel, on dit « faire frire » : nous faisons frire des frites.' },
  ],
});

const CLORE = spec({
  inf: 'clore',
  pres: ['clo|s', 'clo|s', 'clô|t', 'clos|ons', 'clos|ez', 'clos|ent'],
  imp: null,
  fut: 'clor',
  ps: ['', '', '', '', '', ''],
  pp: 'clos',
  notes: [
    { tense: 'all', text: 'Clore s’emploie peu : on le trouve surtout à la 3e personne (il clôt) et au participe passé (clos).' },
  ],
});

const BOUILLIR = spec({
  inf: 'bouillir',
  pres: forms(stems('bou', 'bouill'), S6),
  imp: 'bouill',
  fut: 'bouillir',
  ps: psI('bouill'),
  pp: 'bouill|i',
  notes: [{ tense: 'present', text: 'Au singulier, le radical est court : je bous, il bout. Au pluriel, on entend ill : nous bouillons.' }],
});

const VALOIR = spec({
  inf: 'valoir',
  pres: forms(stems('vau', 'val'), X6),
  imp: 'val',
  fut: 'vaudr',
  ps: psU('val'),
  pp: 'val|u',
  notes: [{ tense: 'present', text: 'Je vaux et tu vaux finissent par -x ; il vaut finit par -t.' }],
});

const COUDRE = spec({
  inf: 'coudre',
  pres: ['coud|s', 'coud|s', 'cou|d', 'cous|ons', 'cous|ez', 'cous|ent'],
  imp: 'cous',
  fut: 'coudr',
  ps: psI('cous'),
  pp: 'cous|u',
  notes: [{ tense: 'present', text: 'Le radical change : je couds, nous cousons, ils cousent.' }],
});

const SUFFIRE = spec({
  inf: 'suffire',
  pres: forms(stems('suffi', 'suffis'), S6),
  imp: 'suffis',
  fut: 'suffir',
  ps: psI('suff'),
  pp: 'suffi',
  notes: [{ tense: 'present', text: 'Au pluriel, on entend le s : nous suffisons, ils suffisent.' }],
});

/** Verbes en -dre qui se conjuguent comme « attendre » (j'attends, il attend). */
const DRE_VERBS = [
  'attendre', 'entendre', 'répondre', 'vendre', 'perdre', 'rendre', 'tendre', 'étendre', 'défendre', 'pendre',
  'fendre', 'fondre', 'confondre', 'pondre', 'mordre', 'tordre', 'correspondre', 'dépendre', 'prétendre',
  'suspendre', 'descendre', 'redescendre', 'détendre', 'répandre', 'tondre', 'revendre',
];

/* ------------------------------ Le tableau ------------------------------ */

const LIST: VerbSpec[] = [
  ETRE,
  AVOIR,
  buildAller(),
  faireType('faire'),
  faireType('refaire'),
  faireType('défaire'),
  faireType('satisfaire'),
  faireType('contrefaire'),
  direType('dire', true),
  direType('redire', true),
  direType('prédire', false),
  direType('contredire', false),
  direType('interdire', false),
  direType('médire', false),
  venirType('venir', 'etre'),
  venirType('devenir', 'etre'),
  venirType('revenir', 'etre'),
  venirType('parvenir', 'etre'),
  venirType('intervenir', 'etre'),
  venirType('survenir', 'etre'),
  venirType('convenir', 'avoir'),
  venirType('prévenir', 'avoir'),
  venirType('souvenir', 'etre'),
  venirType('provenir', 'etre'),
  venirType('tenir', 'avoir'),
  venirType('maintenir', 'avoir'),
  venirType('obtenir', 'avoir'),
  venirType('retenir', 'avoir'),
  venirType('contenir', 'avoir'),
  venirType('soutenir', 'avoir'),
  venirType('appartenir', 'avoir'),
  venirType('détenir', 'avoir'),
  venirType('entretenir', 'avoir'),
  prendreType('prendre'),
  prendreType('apprendre'),
  prendreType('comprendre'),
  prendreType('surprendre'),
  prendreType('reprendre'),
  prendreType('entreprendre'),
  prendreType('désapprendre'),
  prendreType('méprendre'),
  mettreType('mettre'),
  mettreType('permettre'),
  mettreType('promettre'),
  mettreType('remettre'),
  mettreType('admettre'),
  mettreType('commettre'),
  mettreType('soumettre'),
  mettreType('transmettre'),
  mettreType('émettre'),
  mettreType('omettre'),
  mettreType('démettre'),
  mettreType('compromettre'),
  POUVOIR,
  VOULOIR,
  voirType('voir'),
  voirType('revoir'),
  voirType('entrevoir'),
  voirType('prévoir', 'prévoir'),
  DEVOIR,
  SAVOIR,
  FALLOIR,
  PLEUVOIR,
  partirType('partir', 'etre'),
  partirType('repartir', 'etre'),
  partirType('sortir', 'etre'),
  partirType('dormir'),
  partirType('endormir'),
  partirType('sentir'),
  partirType('ressentir'),
  partirType('pressentir'),
  partirType('rendormir'),
  partirType('desservir'),
  partirType('resservir'),
  partirType('ressortir', 'etre'),
  partirType('consentir'),
  partirType('servir'),
  partirType('mentir'),
  partirType('démentir'),
  partirType('repentir'),
  courirType('courir'),
  courirType('encourir'),
  courirType('parcourir'),
  courirType('accourir'),
  courirType('secourir'),
  courirType('concourir'),
  courirType('recourir'),
  courirType('discourir'),
  lireType('lire'),
  lireType('relire'),
  lireType('élire'),
  lireType('réélire'),
  ecrireType('écrire'),
  ecrireType('décrire'),
  ecrireType('inscrire'),
  ecrireType('prescrire'),
  ecrireType('souscrire'),
  ecrireType('réécrire'),
  ecrireType('transcrire'),
  ecrireType('récrire'),
  ecrireType('circonscrire'),
  CROIRE,
  BOIRE,
  connaitreType('connaître'),
  connaitreType('reconnaître'),
  connaitreType('paraître'),
  connaitreType('apparaître', 'etre'),
  connaitreType('disparaître'),
  connaitreType('comparaître'),
  connaitreType('méconnaître'),
  recevoirType('recevoir'),
  recevoirType('apercevoir'),
  recevoirType('concevoir'),
  recevoirType('décevoir'),
  recevoirType('percevoir'),
  ouvrirType('ouvrir'),
  ouvrirType('rouvrir'),
  ouvrirType('entrouvrir'),
  ouvrirType('couvrir'),
  ouvrirType('découvrir'),
  ouvrirType('recouvrir'),
  ouvrirType('offrir'),
  ouvrirType('souffrir'),
  ouvrirType('cueillir'),
  ouvrirType('accueillir'),
  ouvrirType('recueillir'),
  ouvrirType('tressaillir'),
  ouvrirType('assaillir'),
  ouvrirType('défaillir'),
  rireType('rire'),
  rireType('sourire'),
  vivreType('vivre'),
  vivreType('revivre'),
  vivreType('survivre'),
  suivreType('suivre'),
  suivreType('poursuivre'),
  peindreType('peindre'),
  peindreType('repeindre'),
  peindreType('éteindre'),
  peindreType('atteindre'),
  peindreType('teindre'),
  peindreType('craindre'),
  peindreType('plaindre'),
  peindreType('contraindre'),
  peindreType('joindre'),
  peindreType('rejoindre'),
  peindreType('étreindre'),
  peindreType('feindre'),
  peindreType('enfreindre'),
  peindreType('restreindre'),
  peindreType('astreindre'),
  peindreType('geindre'),
  MOURIR,
  NAITRE,
  plaireType('plaire'),
  plaireType('déplaire'),
  fuirType('fuir'),
  fuirType('enfuir'),
  conduireType('conduire'),
  conduireType('construire'),
  conduireType('produire'),
  conduireType('traduire'),
  conduireType('détruire'),
  conduireType('réduire'),
  conduireType('séduire'),
  conduireType('introduire'),
  conduireType('cuire'),
  conduireType('déduire'),
  conduireType('reproduire'),
  conduireType('induire'),
  conduireType('instruire'),
  conduireType('reconduire'),
  // « nuire » se conjugue comme « conduire », sauf le participe passé : nui, sans t.
  { ...conduireType('nuire'), pp: 'nui' },
  battreType('battre'),
  battreType('combattre'),
  battreType('abattre'),
  battreType('débattre'),
  battreType('rabattre'),
  RESOUDRE,
  concluType('conclure', 'conclu'),
  concluType('exclure', 'exclu'),
  concluType('inclure', 'inclus'),
  vaincreType('vaincre'),
  vaincreType('convaincre'),
  TAIRE,
  ASSEOIR,
  FRIRE,
  CLORE,
  BOUILLIR,
  VALOIR,
  croitreType('croître'),
  croitreType('accroître'),
  COUDRE,
  rompreType('rompre'),
  rompreType('interrompre'),
  rompreType('corrompre'),
  traireType('traire'),
  traireType('soustraire'),
  traireType('extraire'),
  traireType('distraire'),
  traireType('abstraire'),
  conquerirType('conquérir'),
  conquerirType('acquérir'),
  conquerirType('requérir'),
  SUFFIRE,
  ...DRE_VERBS.map((v) => dreType(v, v === 'descendre' || v === 'redescendre' ? 'etre' : 'avoir')),
];

/** Toutes les fiches du 3e groupe et des verbes irréguliers, par infinitif. */
export const GROUP3: ReadonlyMap<string, VerbSpec> = new Map(LIST.map((v) => [v.inf, v]));

/** Les verbes les plus utiles en 6e, dans l'ordre où on les propose à l'enfant. */
export const FREQUENT_VERBS: readonly string[] = [
  'être', 'avoir', 'aller', 'faire', 'dire', 'voir', 'pouvoir', 'vouloir', 'savoir', 'venir', 'prendre', 'mettre',
  'devoir', 'finir', 'partir', 'lire', 'écrire', 'connaître', 'tenir', 'comprendre', 'apprendre', 'attendre',
  'répondre', 'sortir', 'dormir', 'courir', 'croire', 'boire', 'ouvrir', 'offrir', 'recevoir', 'rire', 'vivre',
  'suivre', 'peindre', 'craindre', 'choisir', 'réussir', 'grandir', 'remplir', 'réfléchir',
  'aimer', 'parler', 'manger', 'jouer', 'regarder', 'écouter', 'chanter', 'danser', 'commencer', 'appeler',
  'jeter', 'acheter', 'lever', 'envoyer', 'travailler', 'marcher', 'donner', 'trouver', 'penser', 'demander',
  'arriver', 'entrer', 'rester', 'tomber', 'monter', 'passer', 'retourner',
];
