/**
 * Tables de multiplication : tableau de Pythagore de 1 à 10, multiples d'un nombre, et choix des cases cachées du
 * mode « cache-cache ». Fonctions pures : le hasard est passé en paramètre pour que les tests se rejouent.
 */

export const TABLE_MIN = 1;
export const TABLE_MAX = 10;

export interface Multiple {
  factor: number;
  product: number;
}

/** « La table de 7 » : 7 × 1 … 7 × upTo. Marche aussi pour un diviseur à plusieurs chiffres (les multiples de 27). */
export function multiplesOf(n: number, upTo = TABLE_MAX): Multiple[] {
  return Array.from({ length: upTo }, (_, i) => ({ factor: i + 1, product: n * (i + 1) }));
}

/**
 * Identifiant d'une case. Dans le tableau entier, 7 × 8 et 8 × 7 sont la même case (on les cache ensemble) :
 * l'identifiant range donc les deux facteurs du plus petit au plus grand. Dans une table seule, c'est
 * simplement « table,facteur ».
 */
export function cellKey(a: number, b: number, ordered = false): string {
  return ordered || a <= b ? `${a},${b}` : `${b},${a}`;
}

export function parseKey(key: string): [number, number] | null {
  const m = /^(\d+),(\d+)$/.exec(key);
  if (!m) return null;
  return [Number(m[1]), Number(m[2])];
}

export type HideScope = 'tout' | 'une';

export interface HidePick {
  scope: HideScope;
  /** La table choisie quand `scope` vaut « une ». */
  table: number;
  /** Combien de cases à retrouver. */
  count: number;
  random: () => number;
  /** Des cases à revoir (trouvées avec de l'aide la fois d'avant) : elles reviennent en premier, sans tout occuper. */
  prefer?: string[];
  /** Cases à ne pas redonner tout de suite (celles qui viennent d'être trouvées). */
  avoid?: string[];
}

/** Toutes les cases possibles d'un mode. */
export function allKeys(scope: HideScope, table: number): string[] {
  if (scope === 'une') return Array.from({ length: TABLE_MAX }, (_, i) => cellKey(table, i + 1, true));
  const keys: string[] = [];
  for (let a = TABLE_MIN; a <= TABLE_MAX; a++) for (let b = a; b <= TABLE_MAX; b++) keys.push(cellKey(a, b));
  return keys;
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Choisit les cases à cacher : d'abord quelques cases à revoir, puis du hasard, sans doublon. */
export function pickHiddenCells({ scope, table, count, random, prefer = [], avoid = [] }: HidePick): string[] {
  const pool = allKeys(scope, table);
  const wanted = Math.min(Math.max(count, 1), pool.length);
  const chosen: string[] = [];
  const review = shuffled(prefer.filter((k) => pool.includes(k)), random).slice(0, Math.ceil(wanted / 2));
  chosen.push(...review);
  const fresh = shuffled(
    pool.filter((k) => !chosen.includes(k) && !avoid.includes(k)),
    random
  );
  const rest = shuffled(
    pool.filter((k) => !chosen.includes(k) && avoid.includes(k)),
    random
  );
  for (const key of [...fresh, ...rest]) {
    if (chosen.length >= wanted) break;
    chosen.push(key);
  }
  return chosen;
}

/** Le produit d'une case, ou null si l'identifiant est abîmé (un brouillon d'une autre version). */
export function productOfKey(key: string): number | null {
  const parsed = parseKey(key);
  return parsed ? parsed[0] * parsed[1] : null;
}

/** Un indice qui grandit à chaque essai, sans jamais donner le résultat. */
export function tableHint(a: number, b: number, attempt: number): string {
  if (attempt <= 1) {
    if (a === 1 || b === 1) return 'Quand tu multiplies par 1, le nombre ne change pas.';
    return `Compte de ${a} en ${a}, ${b} fois.`;
  }
  const [small, big] = a <= b ? [a, b] : [b, a];
  if (big > 1) return `Pense à ${small} × ${big - 1} = ${small * (big - 1)}, puis ajoute ${small}.`;
  return `${a} × ${b} : multiplier par 1 ne change rien.`;
}
