/** Only facts the child can actually read. No measurements from the answer
 * key, the worked example or the coordinates of the sketch. */
export type Route = [string, string, string];
export type RouteFigure = {
  points: Route;
  axis?: string;
  direct?: true;
  givenLeg: 0 | 1;
  length: string;
  otherLength?: string;
};

export function namedRoute(instruction: string): Route | undefined {
  const sum = instruction.match(/\b(?:[Cc]alcule|[Dd]étermine|[Aa]dditionne)\s+\[?([A-Z]{2})\]?\s*\+\s*\[?([A-Z]{2})\]?(?=\s*(?:[.?!]|$))/u);
  if (sum) {
    const [, first, second] = sum;
    const middle = [...first].find(c=>second.includes(c));
    if (middle && new Set(first + second).size === 3)
      return [first.replace(middle,''), middle, second.replace(middle,'')];
  }
  if (!/trajet|parcours|chemin|ligne brisée|longueur|distance/iu.test(instruction)) return;
  const route = instruction.replace(/(?<=[A-Z])\s*(?:,\s*(?:puis\s+)?|\/|\bpuis\b)\s*(?=[A-Z]\b)/gu, '→');
  const match = route.match(/\b([A-Z])\s*(?:→|->|[-–])\s*([A-Z])\s*(?:→|->|[-–])\s*([A-Z])\b/u)
    ?? instruction.match(/(?:trajet|parcours|chemin|ligne brisée|longueur)\s+([A-Z])\s*([A-Z])\s*([A-Z])\b/u);
  if (!match || new Set(match.slice(1)).size !== 3) return;
  return [match[1], match[2], match[3]];
}

// A drawing on a screen has no fixed physical size. A length given in the
// statement ("EK mesure 3 cm") is not a request to measure the drawing.
export function needsScale(prompt: string) {
  const task = prompt.replace(/(?:non|pas) à l’échelle|sans mesurer|(?:sans|ne pas) utiliser (?:la|ta|une) règle/giu, '');
  return /à l’échelle|(?:avec|à l’aide de|en utilisant|à) (?:la|ta|une) règle\b|à l’aide d’une règle\b/iu.test(task)
    || /\bmesure(?:r|z)? (?:avec|sur|à|la|le|les|ce|cette|chaque|directement)\b/iu.test(task)
    || /\b[Mm]esure(?:r|z)? \[?[A-Z]{2}\b/u.test(task);
}

const millimetres: Record<string, number> = { mm: 1, cm: 10, dm: 100, m: 1000, km: 1_000_000 };

export function reviewBisector(points: Route, facts: string): { figure?: RouteFigure; issue?: string } {
  // All point names originate in namedRoute and are single ASCII capitals.
  if (points.some(name => !/^[A-Z]$/u.test(name)) || new Set(points).size !== 3) return {};
  const [a, k, b] = points;
  const text = facts.normalize('NFC').replace(/\s+/gu, ' ');
  const segment = String.raw`(?:du segment|de)\s*\[?(?:${a}${b}|${b}${a})\b\]?`;
  const bisector = String.raw`la médiatrice ${segment}`;
  const on = String.raw`\b${k} (?:est |se trouve |appartient )(?:placé |situé )?(?:sur|à) `;
  const line = new RegExp(String.raw`\(([a-z])\) est ${bisector}`, 'u').exec(text);
  const axis = line && new RegExp(on + String.raw`(?:la droite )?\(${line[1]}\)`, 'u').test(text)
    ? '(' + line[1] + ')' : undefined;
  const direct = !axis && !new RegExp(on + bisector, 'u').test(text);
  // Deux longueurs suffisent sans médiatrice. Ne pas en dessiner une par déduction.
  const sides = new Map<number, {length:string; microns:number}>();

  const leg = String.raw`(${a}${k}|${k}${a}|${k}${b}|${b}${k})`;
  const measure = new RegExp(String.raw`\b${leg}\b\]? *(?:=|mesure|vaut|est de|a pour longueur) *(\d{1,5}(?:[.,]\d{1,3})?) *(mm|cm|dm|km|m)\b(?! *[²³/^])`, 'gu');
  let first: { leg: 0 | 1; length: string; microns: number } | undefined;
  let otherLength: string | undefined;
  for (const match of text.matchAll(measure)) {
    // Do not turn a sum, fraction or other expression into a given length.
    const before = text.slice(Math.max(0, match.index - 80), match.index);
    const after = match.index + match[0].length;
    if (/[+−×÷=/-] *\[?$/u.test(before) || /^ *[+−×÷=-]/u.test(text.slice(after, after + 3))) continue;
    if (/(?:moitié|tiers|quart|double|triple|somme|différence) (?:de |du )(?:la longueur (?:de |du ))?(?:segment )?\[?$/iu.test(before)) continue;
    if (match[0].includes('est de') && !/longueur (?:(?:de |du )?(?:segment )?)?\[?$/iu.test(before)) continue;
    const [, side, value, unit] = match;
    // At most three decimal places. Compare in integer micrometres (35 mm = 3,5 cm).
    const microns = Math.round(Number(value.replace(',', '.')) * 1000) * millimetres[unit];
    const length = value.replace('.', ',') + ' ' + unit;
    const index = side.includes(a) ? 0 : 1;
    const label = index ? k + b : a + k;
    if (!microns) return { issue: 'La longueur de ' + label + ' doit être positive. Vérifier la mesure dans l’énoncé.' };
    const previous=sides.get(index);
    if (previous && previous.microns!==microns)
      return {issue: label + ' (' + previous.length + ') et ' + label + ' (' + length + ') sont incompatibles pour le même segment. Vérifier les mesures et leurs unités dans l’énoncé.'};
    sides.set(index,{length,microns});
    if (direct) continue;
    if (!first) first = { leg: index, length, microns };
    else if (microns !== first.microns) {
      const firstLabel = first.leg ? k + b : a + k;
      const reason = first.leg === index ? 'pour le même segment' : 'pour un point sur la médiatrice de [' + a + b + ']';
      return { issue: firstLabel + ' (' + first.length + ') et ' + label + ' (' + length + ') sont incompatibles ' + reason + '. Vérifier les mesures et leurs unités dans l’énoncé.' };
    } else if (first.leg !== index) otherLength ??= length;
  }
  if (direct) {
    const left=sides.get(0), right=sides.get(1);
    return left && right ? {figure:{points,direct:true,givenLeg:0,length:left.length,otherLength:right.length}} : {};
  }
  if (!first) return {};
  return { figure: { points, axis, givenLeg: first.leg, length: first.length, ...(otherLength && { otherLength }) } };
}
