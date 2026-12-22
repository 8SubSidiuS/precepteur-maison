/**
 * Le calcul que l'enfant écrit : « (146 − 3,5) ÷ 3,75 ». L'outil calcule CE qu'elle a écrit, sans chercher
 * une réponse attendue : parenthèses d'abord, puis × et ÷, puis + et −, de gauche à droite. Il sait lire le « : »
 * et le « x » comme des signes d'opération, et ne signale que ce qui est faux pour de bon (une parenthèse
 * oubliée, une division par zéro, des m et des cm mélangés).
 * Fonctions pures, sans React.
 */

import { zeroForLetterO } from './decimal';
import { canonicalUnit, dimensionOf } from './statement';
import {
  ratAdd,
  ratDiv,
  ratEq,
  ratFromDecimal,
  ratInt,
  ratMul,
  ratNeg,
  ratSub,
  ratToDecimal,
  type Rat,
} from './rational';

export type Operator = '+' | '-' | '*' | '/';

export type Node =
  | { t: 'num'; v: Rat; unit: string | null }
  | { t: 'bin'; op: Operator; l: Node; r: Node }
  | { t: 'paren'; e: Node }
  | { t: 'neg'; e: Node };

export interface ExprProblem {
  kind: 'vide' | 'incomplet' | 'caractere' | 'parenthese' | 'operateur' | 'division-zero' | 'nombre';
  message: string;
  /** Vrai quand le calcul n'est simplement pas fini (il se termine par « × »…) : ce n'est pas une erreur. */
  unfinished: boolean;
}

export type ExprResult =
  | {
      ok: true;
      ast: Node;
      value: Rat;
      /** Le résultat à la française (« 38 », « 3,333333 » arrondi). */
      text: string;
      /** Faux quand le résultat est arrondi (10 ÷ 3). */
      exact: boolean;
      /** Le calcul réécrit étape par étape : (146 − 3,5) ÷ 3,75 → 142,5 ÷ 3,75 → 38. */
      steps: string[];
      /** Le calcul relu, bien écrit (« (146 − 3,5) ÷ 3,75 »). */
      written: string;
      /**
       * Le calcul et son résultat, prêts à recopier : « (146 − 3,5) ÷ 3,75 = 38 », mais « 10 ÷ 3 ≈ 3,333333 » quand le résultat est arrondi
       * (écrire « = » devant une valeur arrondie serait une égalité fausse dans le cahier).
       */
      equation: string;
    }
  | { ok: false; problem: ExprProblem };

/* ------------------------------------------------------------------------- */
/* Lecture du texte                                                           */
/* ------------------------------------------------------------------------- */

type Token =
  | { k: 'num'; v: Rat; unit: string | null; text: string; at: number }
  | { k: 'op'; op: Operator; raw: string; at: number }
  | { k: '(' | ')'; at: number };

const OPERATOR_SYMBOL: Record<Operator, string> = { '+': '+', '-': '−', '*': '×', '/': '÷' };

function operatorOf(ch: string): Operator | null {
  if (ch === '+') return '+';
  if (ch === '-' || ch === '−' || ch === '–' || ch === '—') return '-';
  if (ch === '×' || ch === '*' || ch === 'x' || ch === 'X' || ch === '·' || ch === '⋅') return '*';
  if (ch === '÷' || ch === ':' || ch === '/') return '/';
  return null;
}

const NUMBER_AT = /^(\d{1,3}(?:[   ]\d{3})+(?![\d])|\d+)(?:[.,]\d+)?/;
const UNIT_WORD_AT = /^[ ]?([\p{L}²%€°][\p{L}²³/]*(?:[23](?![\d\p{L}]))?)/u;

/** Longueur et profondeur de parenthèses qu'un calcul d'élève de 6e n'atteint jamais ; au-delà, le moteur refuse poliment au lieu de calculer. */
const MAX_EXPRESSION_LENGTH = 1000;
const MAX_NESTING = 100;

function fail(kind: ExprProblem['kind'], message: string, unfinished = false): ExprResult {
  return { ok: false, problem: { kind, message, unfinished } };
}

function tokenize(src: string): Token[] | ExprResult {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '=') break; // « = 38 » écrit à la fin : on ne calcule que ce qui est avant
    if (ch === '(' || ch === '[') {
      tokens.push({ k: '(', at: i });
      i++;
      continue;
    }
    if (ch === ')' || ch === ']') {
      tokens.push({ k: ')', at: i });
      i++;
      continue;
    }
    if (/\d/.test(ch) || ((ch === ',' || ch === '.') && /\d/.test(src[i + 1] ?? ''))) {
      const rest = src.slice(i);
      const m = NUMBER_AT.exec(rest) ?? /^[.,]\d+/.exec(rest);
      if (!m) return fail('nombre', `Je ne lis pas ce nombre : « ${rest.slice(0, 6)} ».`);
      const value = ratFromDecimal(m[0]);
      if (!value) return fail('nombre', `Je ne lis pas ce nombre : « ${m[0]} ».`);
      i += m[0].length;
      // Une unité écrite juste après le nombre (« 146 m ») est lue, pas refusée.
      let unit: string | null = null;
      const word = UNIT_WORD_AT.exec(src.slice(i));
      if (word && word[1] === '%') {
        // « 25 % × 80 » : le signe « % » dit « pour cent », c'est ÷ 100. Le lire comme une unité qu'on ignore donnerait 2 000 au lieu de 20.
        i += word[0].length;
        tokens.push(
          { k: '(', at: i },
          { k: 'num', v: value, unit: null, text: m[0], at: i },
          { k: 'op', op: '/', raw: '÷', at: i },
          { k: 'num', v: ratInt(100), unit: null, text: '100', at: i },
          { k: ')', at: i }
        );
        continue;
      }
      if (word && !/^[xX]$/.test(word[1])) {
        const symbol = canonicalUnit(word[1]);
        if (symbol) {
          unit = symbol;
          i += word[0].length;
        } else if (/^\p{L}{2,}$/u.test(word[1])) {
          // Un mot après un nombre (« 146 mètres »...) : on l'ignore s'il est long, c'est probablement une unité.
          i += word[0].length;
        }
      }
      tokens.push({ k: 'num', v: value, unit, text: m[0], at: i });
      continue;
    }
    const op = operatorOf(ch);
    if (op) {
      tokens.push({ k: 'op', op, raw: ch, at: i });
      i++;
      continue;
    }
    return fail('caractere', `Je ne comprends pas « ${ch} ». Utilise des nombres et + − × ÷.`);
  }
  return tokens;
}

/* ------------------------------------------------------------------------- */
/* Lecture de la structure                                                    */
/* ------------------------------------------------------------------------- */

class Parser {
  private pos = 0;
  constructor(private readonly tokens: Token[]) {}

  parse(): Node | ExprResult {
    if (this.tokens.length === 0) return fail('vide', 'Écris ton calcul.', true);
    const node = this.parseSum();
    if ('ok' in node) return node;
    const next = this.tokens[this.pos];
    if (next) {
      if (next.k === ')') return fail('parenthese', 'Il y a une parenthèse fermante « ) » de trop.');
      if (next.k === 'num') return fail('operateur', `Il manque un signe (+, −, × ou ÷) avant ${ratToDecimal(next.v).text}.`);
      return fail('operateur', 'Je ne comprends pas la fin de ce calcul.');
    }
    return node;
  }

  private parseSum(): Node | ExprResult {
    let left = this.parseProduct();
    if ('ok' in left) return left;
    for (;;) {
      const tok = this.tokens[this.pos];
      if (!tok || tok.k !== 'op' || (tok.op !== '+' && tok.op !== '-')) return left;
      this.pos++;
      const right = this.parseProduct(tok.op);
      if ('ok' in right) return right;
      left = { t: 'bin', op: tok.op, l: left, r: right };
    }
  }

  private parseProduct(after?: Operator): Node | ExprResult {
    let left = this.parseFactor(after);
    if ('ok' in left) return left;
    for (;;) {
      const tok = this.tokens[this.pos];
      if (!tok) return left;
      if (tok.k === 'op' && (tok.op === '*' || tok.op === '/')) {
        this.pos++;
        const right = this.parseFactor(tok.op);
        if ('ok' in right) return right;
        left = { t: 'bin', op: tok.op, l: left, r: right };
        continue;
      }
      // 2(3 + 4) et (3 + 4)2 : le signe × est sous-entendu.
      const previous = this.tokens[this.pos - 1];
      if (tok.k === '(' && previous && (previous.k === 'num' || previous.k === ')')) {
        const right = this.parseFactor('*');
        if ('ok' in right) return right;
        left = { t: 'bin', op: '*', l: left, r: right };
        continue;
      }
      if (tok.k === 'num' && previous && previous.k === ')') {
        const right = this.parseFactor('*');
        if ('ok' in right) return right;
        left = { t: 'bin', op: '*', l: left, r: right };
        continue;
      }
      return left;
    }
  }

  private parseFactor(after?: Operator): Node | ExprResult {
    const tok = this.tokens[this.pos];
    const afterText = after ? OPERATOR_SYMBOL[after] : null;
    if (!tok) {
      return fail('incomplet', afterText ? `Il manque un nombre après « ${afterText} ».` : 'Écris ton calcul.', true);
    }
    if (tok.k === 'num') {
      this.pos++;
      return { t: 'num', v: tok.v, unit: tok.unit };
    }
    if (tok.k === '(') {
      this.pos++;
      const next = this.tokens[this.pos];
      if (next && next.k === ')') return fail('parenthese', 'Il n’y a rien entre les parenthèses.');
      const inner = this.parseSum();
      if ('ok' in inner) return inner;
      const close = this.tokens[this.pos];
      if (!close || close.k !== ')') return fail('parenthese', 'Il manque une parenthèse fermante « ) ».', true);
      this.pos++;
      return { t: 'paren', e: inner };
    }
    if (tok.k === 'op' && tok.op === '-') {
      // Un moins devant un nombre ou une parenthèse : −3, −(2 + 1).
      this.pos++;
      const inner = this.parseFactor('-');
      if ('ok' in inner) return inner;
      return inner.t === 'num' ? { t: 'num', v: ratNeg(inner.v), unit: inner.unit } : { t: 'neg', e: inner };
    }
    if (tok.k === 'op') {
      const symbol = OPERATOR_SYMBOL[tok.op];
      if (afterText) return fail('operateur', `Il y a deux signes de suite : « ${afterText} » puis « ${symbol} ». Il manque un nombre entre les deux.`);
      return fail('operateur', `Un calcul ne commence pas par « ${symbol} ».`);
    }
    return fail('parenthese', 'Il y a une parenthèse fermante « ) » de trop.');
  }
}

/* ------------------------------------------------------------------------- */
/* Calcul                                                                     */
/* ------------------------------------------------------------------------- */

function evaluate(node: Node): Rat {
  switch (node.t) {
    case 'num':
      return node.v;
    case 'paren':
      return evaluate(node.e);
    case 'neg':
      return ratNeg(evaluate(node.e));
    case 'bin': {
      const a = evaluate(node.l);
      const b = evaluate(node.r);
      return applyOperator(node.op, a, b);
    }
  }
}

function applyOperator(op: Operator, a: Rat, b: Rat): Rat {
  switch (op) {
    case '+':
      return ratAdd(a, b);
    case '-':
      return ratSub(a, b);
    case '*':
      return ratMul(a, b);
    case '/':
      return ratDiv(a, b);
  }
}

function numberText(v: Rat): string {
  return ratToDecimal(v, 6).text;
}

/** Réécrit un calcul : les parenthèses de l'enfant sont gardées, jusqu'à ce qu'on les calcule. */
export function printNode(node: Node): string {
  switch (node.t) {
    case 'num':
      return numberText(node.v);
    case 'paren':
      return `(${printNode(node.e)})`;
    case 'neg':
      return `−${printNode(node.e)}`;
    case 'bin':
      return `${printNode(node.l)} ${OPERATOR_SYMBOL[node.op]} ${printNode(node.r)}`;
  }
}

/** Retire les parenthèses qui n'entourent plus qu'un nombre. */
function unwrap(node: Node): Node {
  switch (node.t) {
    case 'paren': {
      const inner = unwrap(node.e);
      return inner.t === 'num' ? inner : { t: 'paren', e: inner };
    }
    case 'neg': {
      const inner = unwrap(node.e);
      return inner.t === 'num' ? { t: 'num', v: ratNeg(inner.v), unit: inner.unit } : { t: 'neg', e: inner };
    }
    case 'bin':
      return { t: 'bin', op: node.op, l: unwrap(node.l), r: unwrap(node.r) };
    default:
      return node;
  }
}

/**
 * Un seul calcul, dans l'ordre : les × et ÷ d'abord (de gauche à droite), puis les + et −. « 1 + 2 + 3 × 4 » se réduit
 * donc en « 1 + 2 + 12 » avant « 3 + 12 », jamais en « 3 + 3 × 4 ».
 */
function stepPlain(node: Node): Node | null {
  return stepPlainOf(node, true) ?? stepPlainOf(node, false);
}

/** Le premier calcul possible, en ne regardant que les × et ÷ (`onlyMulDiv`) ou tous les signes. */
function stepPlainOf(node: Node, onlyMulDiv: boolean): Node | null {
  switch (node.t) {
    case 'num':
      return null;
    case 'paren': {
      const inner = stepPlainOf(node.e, onlyMulDiv);
      return inner ? { t: 'paren', e: inner } : null;
    }
    case 'neg': {
      const inner = stepPlainOf(node.e, onlyMulDiv);
      return inner ? { t: 'neg', e: inner } : null;
    }
    case 'bin': {
      if (node.l.t !== 'num') {
        const l = stepPlainOf(node.l, onlyMulDiv);
        if (l) return { ...node, l };
      }
      if (node.r.t !== 'num') {
        const r = stepPlainOf(node.r, onlyMulDiv);
        if (r) return { ...node, r };
      }
      if (node.l.t === 'num' && node.r.t === 'num' && (!onlyMulDiv || node.op === '*' || node.op === '/')) {
        return { t: 'num', v: applyOperator(node.op, node.l.v, node.r.v), unit: null };
      }
      return null;
    }
  }
}

/** Un calcul dans la parenthèse qui en a encore à faire (la plus à gauche, la plus profonde d'abord). */
function stepInParens(node: Node): Node | null {
  switch (node.t) {
    case 'num':
      return null;
    case 'neg': {
      const inner = stepInParens(node.e);
      return inner ? { t: 'neg', e: inner } : null;
    }
    case 'paren': {
      const nested = stepInParens(node.e);
      if (nested) return { t: 'paren', e: nested };
      const plain = stepPlain(node.e);
      return plain ? { t: 'paren', e: plain } : null;
    }
    case 'bin': {
      const l = stepInParens(node.l);
      if (l) return { ...node, l };
      const r = stepInParens(node.r);
      if (r) return { ...node, r };
      return null;
    }
  }
}

/** Le calcul réécrit étape par étape, du calcul de départ jusqu'au nombre final. */
export function reductionSteps(ast: Node): string[] {
  let current = unwrap(ast);
  const steps = [printNode(current)];
  for (let guard = 0; guard < 60 && current.t !== 'num'; guard++) {
    const next = stepInParens(current) ?? stepPlain(current);
    if (!next) break;
    current = unwrap(next);
    steps.push(printNode(current));
  }
  return steps;
}

/** Lit et calcule le calcul de l'enfant. */
export function parseExpression(source: string): ExprResult {
  // Le champ de l'écran s'arrête à 160 caractères ; un brouillon restauré ou collé plus long ne doit ni figer ni faire planter la page (pile d'appels des parenthèses imbriquées).
  if (source.length > MAX_EXPRESSION_LENGTH) return fail('caractere', 'Ce calcul est trop long pour que je le lise : coupe-le en deux.');
  // « 25 % de 80 » : après un pourcentage, « de » (ou « du », « des », « d' ») dit « fois ».
  const tokens = tokenize(zeroForLetterO(source).replace(/%\s*(?:de|du|des|d['’])\s*(?=[\d(])/giu, '% × '));
  if (!Array.isArray(tokens)) return tokens;
  let depth = 0;
  for (const token of tokens) {
    depth += token.k === '(' ? 1 : token.k === ')' ? -1 : 0;
    if (depth > MAX_NESTING) return fail('parenthese', 'Il y a trop de parenthèses les unes dans les autres : simplifie ton calcul.');
  }
  const parsed = new Parser(tokens).parse();
  if ('ok' in parsed) return parsed;
  let value: Rat;
  try {
    value = evaluate(parsed);
  } catch (error) {
    if (error instanceof RangeError) return fail('division-zero', 'On ne peut pas diviser par 0.');
    throw error;
  }
  const { text, exact } = ratToDecimal(value, 6);
  const written = printNode(parsed);
  return {
    ok: true,
    ast: parsed,
    value,
    text,
    exact,
    steps: reductionSteps(parsed),
    written,
    equation: `${written} ${exact ? '=' : '≈'} ${text}`,
  };
}

/* ------------------------------------------------------------------------- */
/* Les unités dans le calcul                                                  */
/* ------------------------------------------------------------------------- */

export interface KnownQuantity {
  value: Rat;
  unit: string | null;
}

export interface UnitIssue {
  kind: 'meme-grandeur' | 'grandeurs-differentes';
  op: Operator;
  a: string;
  b: string;
  message: string;
}

interface UnitOutcome {
  unit: string | null;
  issues: UnitIssue[];
}

function matchKnown(node: Extract<Node, { t: 'num' }>, known: KnownQuantity[]): string | null {
  if (node.unit) return node.unit;
  const hits = known.filter((k) => ratEq(k.value, node.v));
  const units = new Set(hits.map((h) => h.unit));
  return units.size === 1 ? ([...units][0] ?? null) : null;
}

function verbFor(op: Operator): string {
  return op === '+' ? 'additionnes' : op === '-' ? 'soustrais' : op === '*' ? 'multiplies' : 'divises';
}

function issueFor(op: Operator, a: string, b: string): UnitIssue {
  const da = dimensionOf(a);
  const db = dimensionOf(b);
  if (da && db && da === db) {
    return {
      kind: 'meme-grandeur',
      op,
      a,
      b,
      message: `Tu ${verbFor(op)} des ${a} et des ${b}. Convertis d’abord pour avoir la même unité.`,
    };
  }
  return {
    kind: 'grandeurs-differentes',
    op,
    a,
    b,
    message:
      op === '+' || op === '-'
        ? `On ne peut pas ${op === '+' ? 'additionner' : 'soustraire'} des ${a} et des ${b}. Regarde les unités de tes nombres.`
        : `Tu ${verbFor(op)} des ${a} et des ${b}. Vérifie que c’est bien ce que tu veux.`,
  };
}

function analyze(node: Node, known: KnownQuantity[]): UnitOutcome {
  switch (node.t) {
    case 'num':
      return { unit: matchKnown(node, known), issues: [] };
    case 'paren':
      return analyze(node.e, known);
    case 'neg':
      return analyze(node.e, known);
    case 'bin': {
      const left = analyze(node.l, known);
      const right = analyze(node.r, known);
      const issues = [...left.issues, ...right.issues];
      const a = left.unit;
      const b = right.unit;
      if (node.op === '+' || node.op === '-') {
        if (a && b && a !== b) {
          issues.push(issueFor(node.op, a, b));
          return { unit: a, issues };
        }
        return { unit: a ?? b, issues };
      }
      if (a && b) {
        const da = dimensionOf(a);
        const db = dimensionOf(b);
        // Des m multipliés par des cm : ce n'est presque jamais voulu. Des m multipliés par des kg, si.
        if (a !== b && da && da === db) issues.push(issueFor(node.op, a, b));
        if (node.op === '/' && a === b) return { unit: null, issues };
        return { unit: null, issues };
      }
      if (node.op === '/' && !a && b) return { unit: null, issues };
      return { unit: a ?? b, issues };
    }
  }
}

/**
 * Cherche seulement les incohérences d'unités : on ajoute ou on soustrait des m et des cm, on mélange des m et des kg.
 * Les nombres sans unité connue ne posent jamais de problème. Une unité écrite par l'enfant (« 146 m ») compte autant
 * que celle d'une donnée de l'énoncé.
 */
export function analyzeUnits(ast: Node, known: KnownQuantity[]): { issues: UnitIssue[]; unit: string | null } {
  return analyze(ast, known);
}

/** Pratique : lit une donnée « 3,5 » en fraction exacte, pour construire la liste des données connues. */
export function knownFrom(numberText: string, unit: string | null): KnownQuantity | null {
  const value = ratFromDecimal(numberText);
  return value ? { value, unit } : null;
}
