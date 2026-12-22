import { parseExpression } from './expression';
import { ratEq } from './rational';

export function normalizeCalculation(instruction:string) {
  const source = instruction.trim()
    .replace(/^(calcule|effectue)\s*[: ]?\s*[«“"]\s*([\d.,+*/()÷×−\s-]+?)\s*[»”"][.?]?$/iu,'$1 $2')
    .replace(/(?<=\d)\s*–\s*(?=\d)/gu, ' − ');
  const difference = source.match(/^calcule la différence entre (\d{1,3}) et (\d{1,3})\s*[.?]?$/iu);
  if (difference && Number(difference[1]) >= Number(difference[2])) return difference[1]+' - '+difference[2];
  const remaining = source.match(/^combien reste-t-il si (?:on|l’on|l'on) enlève (\d{1,3}) à (\d{1,3})\s*[.?]?$/iu);
  if (remaining) return remaining[2]+' - '+remaining[1];
  const operation = source.match(/^effectue (?:la soustraction|la différence)\s*:?\s*(\d{1,3}\s*[-−]\s*\d{1,3})\s*[.?]?$/iu);
  if (operation) return operation[1];
  return source.replace(/^effectue\s+(?=\d)/iu,'').replace(/^combien (?:font|fait)\s+/iu,'').replace(/\s+moins\s+/iu,' - ')
    .replace(/\s+plus\s+/iu,' + ').replace(/\s+fois\s+/iu,' × ').replace(/\s+divisé par\s+/iu,' ÷ ');
}

// Une consigne numérique autonome, sans unité, arrondi ni format imposé.
export function calculationTask(prompt: string) {
  const expression = normalizeCalculation(prompt).match(/^(?:calcule(?:r)?\s*:?\s*)?([\d.,+*/()÷×−\s-]+?)\s*=?\s*[.?]?$/iu)?.[1];
  if (!expression || !/[+*/÷×−-]/u.test(expression.slice(1)) || expression.length > 100) return;
  const expected = parseExpression(expression);
  if (!expected.ok || !expected.exact) return;
  const hint = expression.includes('(') ? 'Commence par le calcul entre parenthèses.'
    : /[×÷*/]/u.test(expression) && /[+−-]/u.test(expression) ? 'Fais les multiplications et les divisions avant les additions et les soustractions.'
    : 'Refais l’opération, puis vérifie avec l’opération inverse.';
  return { expected, hint };
}

const result = /^[−-]?\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?$/u;
export function checkCalculation(prompt: string, answer: string) {
  const task = calculationTask(prompt);
  if (!task || answer.length > 240) return;
  const { expected, hint } = task;
  const parts = answer.trim().replace(/\.$/u,'').split('=').map(s => s.trim());
  const final = parts[parts.length-1];
  if (parts.length > 8 || !result.test(final) || final.length > 60) return;
  const chain = parts.length > 1;
  const subtraction = expected.written.match(/^(\d{1,3})\s*[-−]\s*(\d{1,3})$/u);
  const inverse = subtraction && /^\d{1,4}$/u.test(final)
    ? 'Vérifie avec l’addition. Est-ce que '+final+' + '+subtraction[2]+' donne '+subtraction[1]+' ?' : undefined;
  for (const [i, part] of parts.entries()) {
    if (!/^[\d.,+*/()÷×−\sx-]+$/iu.test(part)) return;
    const value = parseExpression(part);
    if (!value.ok) return;
    // Un calcul différent, même s'il aboutit au même nombre, ne prouve pas
    // que l'opération demandée a été réalisée.
    if (chain && !i && value.written !== expected.written) return;
    if (!ratEq(expected.value,value.value)) return {
      source: 'calcul' as const, status:'erreur' as const, hint:i===parts.length-1 && inverse ? inverse : hint, example:expected.steps.join(' = '),
      explanation:chain ? 'Vérifie cette égalité. Les deux côtés doivent donner le même nombre.'
        : 'En calculant ' + expected.written + ', on obtient un autre résultat que ' + final + '.',
      ...(chain && {excerpt:parts[i-1]+' = '+part}),
    };
  }
  return { source:'calcul' as const, status:'solide' as const, hint,
    explanation:chain ? 'Ton calcul et ton résultat sont justes.' : 'Ton résultat est bien égal à ' + expected.written + '.',
    example:expected.steps.join(' = ') };
}
