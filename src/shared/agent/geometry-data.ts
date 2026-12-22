import { namedRoute, reviewBisector } from './route-figure';
import { calculationTask } from '../../engines/numbers/calculation-check';
import { sameMeasure, statedNumber } from '../../engines/numbers/verified-quantity';

// Raisonner sur les segments nommés, jamais sur la taille du dessin ni sur la clé.
const side = (name:string) => [...name].sort().join('');

function targetLength(instruction:string) {
  return instruction.match(/(?:[Mm]esure[rz]?|[Cc]alcule[rz]?|[Dd]étermine[rz]?|[Tt]rouve[rz]?|[Ll]ongueur|[Vv]aleur)\s+(?:(?:la longueur|la valeur|du segment|le segment|de)\s+)*\[?([A-Z]{2})\b(?!\]?\s*[+−×÷=/-])/u);
}

export function fixedLengthIssue(instruction:string, facts:string) {
  const match = targetLength(instruction);
  const construction = /(?:trace|construis|dessine)\b.*\btriangle\b/iu.test(instruction);
  if (!match && !construction) return;
  const target = match && side(match[1]);
  const text = facts.replace(/\s+/gu,' ');
  const known = new Set<string>();
  const check = triangleData(instruction, text);
  if (check?.issue) return check.issue;
  for (const m of text.matchAll(/\b([A-Z]{2})\b\]?\s*(?:=|mesure|vaut|est de|a pour longueur)\s*(\d{1,5}(?:[.,]\d{1,3})?)\s*(mm|cm|dm|km|m)\b(?![²³]|\s*[+−×÷=/-])/gu)) {
    if (/[+−×÷=/-]\s*\[?$/u.test(text.slice(0,m.index)) || Number(m[2].replace(',','.')) <= 0) continue;
    known.add(side(m[1]));
  }
  if (target && known.has(target)) return;
  for (const t of text.matchAll(/\b([A-Z]{3}) (?:est (?:un (?:triangle )?)?)?(rectangle|isocèle|équilatéral)(?: en ([A-Z])\b)?/gu)) {
    const [, vertices, kind, apex] = t;
    if (new Set(vertices).size !== 3 || !target || ![...target].every(c=>vertices.includes(c))) continue;
    const sides = [...vertices].map(v=>side(vertices.replace(v,'')));
    const given = sides.filter(s=>known.has(s));
    if (kind === 'équilatéral' && given.length) return;
    if (!apex || !vertices.includes(apex)) continue;
    if (kind === 'rectangle' && given.length === 2) return;
    if (kind === 'isocèle' && target.includes(apex) && given.some(s=>s.includes(apex))) return;
  }
  if (!construction && !/\btriangle\b|\b[A-Z]{3} (?:est |rectangle|isocèle|équilatéral)/u.test(text) &&
      !/\b[A-Z]{2}\s*(?:=|mesure|vaut)/u.test(text)) return;
  return 'Les données ne fixent pas la longueur ' + (match?.[1] ?? 'demandée') +
    '. Préciser les côtés et les propriétés du triangle ou demander une mesure libre sans résultat imposé.';
}

// Éviter les flottants lors des conversions et des comparaisons de carrés.
const factor: Record<string,bigint> = {mm:1000n,cm:10000n,dm:100000n,m:1000000n,km:1000000000n};
function measure(value: string) {
  const m = value.match(/^(\d{1,5})(?:[,.](\d{1,3}))?\s*(mm|cm|dm|m|km)$/u);
  if (m) return {size:BigInt(m[1]+(m[2]??'').padEnd(3,'0'))*factor[m[3]]/1000n,unit:m[3]};
}
type ExactLength = {unit:string;value:string;hint:string};
function exact(size: bigint, unit:string, hint:string): ExactLength {
  const scale=factor[unit];
  const decimals=(size%scale).toString().padStart(scale.toString().length-1,'0').replace(/0+$/u,'');
  return {value:String(size/scale)+(decimals ? ','+decimals : '')+' '+unit,unit,hint};
}

function triangleData(instruction:string,facts:string):{issue?:string;length?:ExactLength}|undefined {
  const target=targetLength(instruction)?.[1];
  if (!target) return;
  const triangles=[...facts.matchAll(/\b([A-Z]{3}) (?:est (?:un (?:triangle )?)?)?(rectangle|isocèle|équilatéral)(?: en ([A-Z])\b)?/gu)]
    .filter(([,v])=>new Set(v).size===3 && [...target].every(c=>v.includes(c)));
  if (!triangles.length || triangles.some(t=>t[0]!==triangles[0][0])) return;
  const [,vertices,kind,apex]=triangles[0];
  const sides=[...vertices].map(v=>side(vertices.replace(v,'')));
  const given=new Map<string,NonNullable<ReturnType<typeof measure>>>();
  for (const m of facts.matchAll(/\b([A-Z]{2})\b\]?\s*(?:=|mesure|vaut|est de|a pour longueur)\s*(\d{1,5}(?:[.,]\d{1,3})?\s*(?:mm|cm|dm|km|m))\b(?![²³]|\s*[+−×÷=/-])/gu)) {
    const key=side(m[1]), length=measure(m[2]);
    if (!sides.includes(key) || !length || /[+−×÷=/-]\s*\[?$/u.test(facts.slice(0,m.index))) continue;
    if (length.size===0n || (given.has(key) && given.get(key)!.size!==length.size))
      return {issue:'Vérifier la mesure de '+key+'. Les longueurs doivent être positives et cohérentes.'};
    given.set(key,length);
  }
  const first=given.values().next().value;
  if (!first) return;
  const t=side(target);
  const impossible={issue:'Ces longueurs sont incompatibles avec les propriétés du triangle '+vertices+'. Vérifier les côtés et les unités.'};
  if (given.size===3) {
    const [a,b,c]=sides.map(k=>given.get(k)!.size);
    if (a+b<=c || a+c<=b || b+c<=a) return impossible;
  }
  if (kind==='équilatéral') {
    if ([...given.values()].some(v=>v.size!==first.size)) return impossible;
    return {length:exact(first.size,first.unit,'Dans un triangle équilatéral, les trois côtés sont de même longueur.')};
  }
  if (!apex || !vertices.includes(apex)) return;
  const base=sides.find(s=>!s.includes(apex))!;
  const legs=sides.filter(s=>s!==base);
  const h=given.get(base)?.size,a=given.get(legs[0])?.size,b=given.get(legs[1])?.size;
  if (kind==='isocèle') {
    const leg=given.get(legs[0])??given.get(legs[1]);
    if ((a && b && a!==b) || (leg && h && h>=2n*leg.size)) return impossible;
    if (leg && t.includes(apex)) return {length:exact(leg.size,leg.unit,'Compare les deux côtés qui partent du sommet '+apex+'.')};
    return;
  }
  if (h && ((a && a>=h) || (b && b>=h) || (a && b && a*a+b*b!==h*h))) return impossible;
  if (given.size!==2 || given.has(t)) return;
  const square=a && b ? a*a+b*b : h && (a || b) ? h*h-(a??b!)**2n : undefined;
  if (!square) return;
  const root=BigInt(Math.round(Math.sqrt(Number(square))));
  if (root*root===square) return {length:exact(root,first.unit,'Repère le côté opposé à l’angle droit. Son carré est la somme des carrés des deux autres longueurs.')};
}

export function geometryLength(statement:string,instruction:string) {
  const facts=(statement+' '+instruction).replace(/\s+/gu,' ');
  if (/arrondi|approch|justifie|explique|démontre|échelle|à la règle/iu.test(instruction)) return;
  const route=namedRoute(instruction);
  if (route && /^(?:calcule|additionne|détermine|quelle est la longueur)/iu.test(instruction.trim()) &&
      !/retour|fois|double|moitié|différence|encore|ajoute|puis calcule/iu.test(instruction)) {
    const figure=reviewBisector(route,facts).figure;
    if (!figure) return;
    const a=measure(figure.length), b=measure(figure.otherLength ?? figure.length);
    if (a && b) return exact(a.size+b.size,a.unit,figure.direct
      ? 'Additionne les deux segments du trajet après les avoir écrits dans la même unité.'
      : 'Le point sur la médiatrice est à la même distance des deux extrémités. Additionne ces deux longueurs.');
  }
  if (/^calcule le périmètre (?:du|de ce) carré[.?]?$/iu.test(instruction.trim())) {
    const square=statement.trim().match(/^(?:un|le|ce) carré (?:a un côté de|de côté|a pour côté) (\d{1,5}(?:[.,]\d{1,3})? (?:mm|cm|dm|km|m))[.]?$/iu);
    const length=square && measure(square[1]);
    if (length) return exact(4n*length.size,length.unit,'Le carré a quatre côtés de même longueur.');
  }
  if (/^(?:calcule|trouve|détermine|quelle est|mesure) (?:la (?:longueur|valeur) (?:de )?)?\[?[A-Z]{2}\]?\s*[.?]?$/u.test(instruction.replace(/^[A-Z]/u,c=>c.toLowerCase())))
    return triangleData(instruction,facts)?.length;
}

export function compareLength(key:ExactLength,answer:string) {
  const text=statedNumber(answer,key.unit).replace(/\.$/u,'').replace(/^\[?[A-Z]{2}\]?\s*=\s*/u,'');
  if (/^\d+(?:[.,]\d+)?\s*(?:mm|cm|dm|m|km|(?:milli|centi|déci|kilo)?mètres?)$/iu.test(text))
    return sameMeasure(key.value,text,key.unit);
}

export function differentCalculation(a:string,b:string) {
  const left=calculationTask(a), right=calculationTask(b);
  return !!left && !!right && left.expected.written!==right.expected.written;
}

export function safeShort(full:string,short:string) {
  if (calculationTask(full) && (!calculationTask(short) || differentCalculation(full,short))) return full;
  const path=namedRoute(full);
  if (path && namedRoute(short)?.join()!==path.join()) return full;
  const segment=targetLength(full)?.[1];
  if (segment && targetLength(short)?.[1]!==segment) return full;
  return short;
}
