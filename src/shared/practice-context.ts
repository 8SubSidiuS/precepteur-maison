import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';

export const missingEvidence = 'Je n’ai pas assez d’informations pour vérifier ta réponse.';
export const evidenceHint = 'Retrouve la mesure, le passage ou le repère qui justifie ton idée. Montre-le à un adulte.';

export function needsDocument(prompt: string) {
  if (/^(?:comment (?:appelle-t-on|nomme-t-on)|quel nom donne-t-on (?:au|à ce)) (?:le )?passage (?:de |du |d[’']).+(?: à | au | en ).+\s*\?$/iu.test(prompt.trim()) &&
      !/\b(?:texte|document|extrait|lignes?|ci-dessous)\b/iu.test(prompt)) return false;
  // Le nom d’un type de document peut être la notion à définir.
  if (/^(?:qu[’']est-ce qu[’'](?:une?|un) |définis (?:une?|un) )\p{L}+(?: \p{L}+)?\s*[.?]?$/iu.test(prompt.trim())) return false;
  return /(?:\b(?:document|texte|tableau|carte|graphique|schéma|figure|illustration|photographie|extrait|légende|dessin|image|passage|ci-dessous|ci-contre|annexe|support)\b|d’après (?:le|la|les|ce|cette) |(?:ces|les) (?:données|mesures|résultats) (?:ci|du|de))/iu.test(prompt);
}

// Grammaire volontairement étroite. Uniquement un rectangle isolé, sans
// ouverture, arrondi, conversion demandée, objet supplémentaire ou sous-question.
const measure = /^(?:un|le|ce) rectangle (?:mesure |de )?([1-9]\d{0,3}) (mm|cm|m|km) (?:sur|×|par) ([1-9]\d{0,3}) \2[.]?$/iu;
const perimeter = /^(?:calcule(?:r)?|quel est) (?:son périmètre|le (?:périmètre|tour)(?: du (?:potager|rectangle|jardin)| de ce rectangle)?)(?: en (mètres?|m))?\s*[.?!]?$/iu;
const data = (s: string) => s.trim().replace(/\s+/gu, ' ').split(/(?<=\.) (?=calcule|quel est)/iu);

export function rectangleTask(statement: string, instruction: string) {
  const square = instruction.trim().match(/^(?:calcule|quel est) le périmètre (?:d[’']un|du) carré de côté ([1-9]\d{0,3}) (mm|cm|m|km)\s*[.?]?$/iu);
  if (square && statement.trim() === instruction.trim() && square[2] === square[2].toLowerCase())
    return { a:Number(square[1]), b:Number(square[1]), unit:square[2], instruction: instruction.trim(), square:true };
  const [sentence, goal, ...more] = data(statement);
  const [first, second, ...extra] = data(instruction);
  const dims = sentence.match(measure);
  if (!dims || more.length || extra.length || (goal && !perimeter.test(goal)) || !perimeter.test(second ?? first)) return;
  if (second && first.toLowerCase() !== sentence.toLowerCase()) return;
  const [, a, unit, b] = dims;
  if (unit !== unit.toLowerCase() || (unit !== 'm' && (perimeter.exec(goal ?? '')?.[1] || perimeter.exec(second ?? first)?.[1]))) return;
  return { a: Number(a), b: Number(b), unit, instruction: second ? instruction.trim() :
    'Un rectangle mesure ' + a + ' ' + unit + ' sur ' + b + ' ' + unit + '. ' + instruction.trim() };
}

export function conflictingDimensions(statement: string, instruction: string) {
  const given = data(statement)[0].match(measure);
  const restated = data(instruction)[0].match(measure);
  if (!given || !restated) return false;
  return given[2] !== restated[2] || [given[1], given[3]].sort().join() !== [restated[1], restated[3]].sort().join();
}

// La consigne est le seul texte scolaire autorisé avec la réponse. Ne pas
// joindre silencieusement l'énoncé général, qui peut contenir d'autres exercices.
export function dependentPrompt(statement: string, instruction: string, maths: boolean) {
  const prompt = instruction.trim();
  if (prompt.length > 381) return true;
  if (/[«“"].+[»”"]|…|_{2,}/u.test(prompt)) return false;
  if (/^(?:relève|identifie|souligne|trouve|recopie) (?:le|la|les|l[’']|un|une|deux) ?(?:deux |trois )?(?:adjectifs?|sujet|verbes?|noms?|compléments?|adverbes?|pronom|déterminants?)\s*[.!?]?$|^à quel temps (?:le|ce) verbe|^complète (?:avec|par) (?:le |la |un |une )?(?:bon(?:ne)? )?(?:possessif|article|pronom|déterminant)|^quel (?:article|mot|pronom) faut-il écrire/iu.test(prompt)) return true;
  const source = statement.trim();
  if (!source || prompt.includes(source)) return false;
  if (maths && /\d/u.test(source) && /^(?:combien|quel(?:le)? est (?:le prix|le total|la somme)|calcule le prix)/iu.test(prompt) &&
      !/^combien (?:font|fait|reste-t-il si (?:on|l’on|l'on) enlève \d+ à \d+)/iu.test(prompt)) return true;
  return /^(?:pourquoi (?:le |la |l[’']|ce |cet |cette )|quel(?:le)? .{0,55}(?:cette expérience|exerce-t-(?:il|elle)|montre-t-|ce phénomène)|comment (?:appelle|nomme)-t-on ce(?:tte)? )/iu.test(prompt) &&
    !/\b(?:car|quand|lorsque|si|sachant que|parce que)\b|(?:au |en |dans le )[A-ZÀ-Ö]\p{L}{2,}/u.test(prompt);
}

export function reviewContext(statement: string, instruction: string, maths: boolean, support: boolean) {
  const prompt = instruction.trim();
  const rectangle = maths && !support ? rectangleTask(statement, prompt) : undefined;
  if (rectangle) return { instruction: rectangle.instruction, rectangle, mode: 'rectangle' as const };
  // Une phrase intégralement citée se traduit même si une illustration accompagne l'étape.
  const quotedTranslation = /^traduis(?: en (?:anglais|français))?\s*[: ]?\s*«[^«»\n]+»[.!?]?$/iu.test(prompt);
  const independent = /^explique(?: avec tes mots)? comment (?:les stupas de glace|les glaciers artificiels) aident les agriculteurs (?:du|au) Ladakh\s*[.?]?$/iu.test(prompt);
  const missing = dependentPrompt(statement, prompt, maths) || (!quotedTranslation && !independent && (needsDocument(prompt) || support)) ||
    (maths && (/(?:périmètre|\ble tour\b|l[’']aire|la longueur|la distance)/iu.test(prompt) ||
      (/^calcule/iu.test(prompt) && !/\d/u.test(prompt)))) ||
    (/\d/u.test(statement) && !/\d/u.test(prompt) && /(?:calcule|combien|détermine|convertis|mesure)/iu.test(prompt));
  return { instruction: prompt, mode: missing ? 'missing' as const : 'prompt' as const };
}

// Une pièce jointe peut illustrer une question autonome. Les renvois, les
// questions locales ambiguës et les exercices d'observation restent sur place.
export function standaloneRecall(question: string) {
  const q = question.trim().replaceAll("'", '’');
  if (needsDocument(q) || !q.endsWith('?') || /\b(?:ces|ici|cet|cette|celui|leurs?|indiqués?|ci|eux)\b/iu.test(q)) return false;
  return /^(?:comment (?:appelle-t-on|nomme-t-on) (?:le|la|une?|les) |quel mot (?:désigne|veut dire|signifie) |quel symbole représente |qu’est-ce qu[’e]|que (?:désigne|signifie) )/iu.test(q) ||
    /^(?:(?:[Pp]ourquoi|[Qq]uels?|[Qq]uelles?|[Qq]u’est-ce qui) .*(?:au |du |en |à |dans le )[A-ZÀ-Ö]\p{L}{2,}|[Pp]ourquoi .*glace.*cultures|[Uu]ne métropole concentre)/u.test(q);
}

export function standaloneClaim(claim: string) {
  // L'affirmation doit se suffire à elle-même, y compris sans le document de l'activité.
  return !needsDocument(claim) && /^(?:une contrainte naturelle (?:ne )?peut |au Ladakh, les (?:stupas de glace|glaciers artificiels) |au Groenland, le réchauffement climatique )/iu.test(claim.trim()) &&
    !/\b(?:cette|ces|ici|ceux|ils|elles|ci-dessous|leur|cité|représenté)\b/iu.test(claim);
}

export function stepContext(m: SlicedHomeworkMission, s: MonoconsigneStep) {
  return reviewContext(m.rawStatementText ?? '', s.planAHighEnergy.instructionLine,
    m.subjectBridgeColor === 'ROUGE_MATHS', !!(s.support || s.visual || s.requiredSupports?.length));
}

export function perimeterFeedback(rect: NonNullable<ReturnType<typeof rectangleTask>>, answer: string) {
  const result = answer.trim().match(/^(\d{1,8}(?:[.,]\d{1,6})?)\s*(mm|cm|m|km)?\.?$/u);
  if (!result) return;
  const [, raw, unit] = result;
  const { a, b, unit: expected } = rect;
  const scale = (u: string) => ({ mm: 1, cm: 10, m: 1000, km: 1000000 })[u]!;
  // Comparaison exacte jusqu'à six décimales, sans arrondi flottant.
  const [whole, fraction = ''] = raw.split(/[.,]/u);
  const n = BigInt(whole + fraction) * BigInt(scale(unit ?? expected));
  const half = BigInt((a + b) * scale(expected)) * 10n ** BigInt(fraction.length);
  const example = [a, b, a, b].join(' + ') + ' = ' + 2 * (a + b) + ' ' + expected + '.';
  const hint = rect.square ? 'Compte les côtés du carré. Combien de fois ajoutes-tu la même longueur ?' : 'Suis le contour avec ton doigt. Combien de fois passes-tu sur une longueur et sur une largeur ?';
  if (n !== 2n * half) return { source: 'calcul', status: 'erreur', hint, example,
    explanation: n === half ? 'Ton nombre correspond à deux côtés. Il en reste encore deux.' :
      'Le périmètre est la longueur du contour entier. Vérifie ton calcul.' } as const;
  if (!unit) return { source: 'calcul', status: 'incomplet', explanation: 'Il manque l’unité de longueur.',
    hint: 'Dans quelle unité as-tu mesuré le tour ?' } as const;
  return { source: 'calcul', status: 'solide', explanation: 'Tu as trouvé la longueur des quatre côtés réunis.', hint: '' } as const;
}
