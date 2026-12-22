/**
 * Quels outils servent pour CETTE consigne ? On lit les mots de l'étape (« convertis », « 3/4 », « à l'imparfait »), dans la
 * matière du devoir. L'outil proposé ne dit rien de la réponse. Sans indice dans la consigne, on propose ceux de la matière.
 */

import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import type { ToolId } from '@/ui/dojo/curriculum';
import { TOOLS, toolFitsGrade, toolMeta, type ToolMeta } from './registry';

const NUMERIC: readonly SubjectBridgeColor[] = ['ROUGE_MATHS', 'ORANGE_PHYSIQUE_CHIMIE', 'VERT_SVT'];
const NUMBER = String.raw`\d+(?:[ .,]\d+)*`;

/** Du plus précis au plus général : le premier qui correspond s'ouvre en premier. */
const RULES: ReadonlyArray<{ tool: ToolId; subjects: readonly SubjectBridgeColor[]; test: RegExp }> = [
  { tool: 'droite', subjects: NUMERIC, test: /droite gradu|demi-droite|abscisse|\bencadre|ordre (?:de)?croissant|\brange(?:r|z)?\b/u },
  { tool: 'conversions', subjects: NUMERIC, test: /\bconver(?:t|s)|\bdurees?\b|tableau de conversion|\ben (?:km|hm|dam|dm|cm|mm|kg|mg|cl|ml|dl|hl|litres?|metres?|centimetres?|kilometres?|millimetres?|grammes?|kilogrammes?|minutes?|secondes?|heures?)\b/u },
  { tool: 'fractions', subjects: NUMERIC, test: /\bfractions?\b|numerateur|denominateur|\b\d+\s*\/\s*\d+\b|\b(?:trois quarts?|un quart|un tiers|deux tiers|la moitie|un demi)\b/u },
  { tool: 'geometrie', subjects: ['ROUGE_MATHS'], test: /\btrac(?:e|er|ez)\b|\bconstrui|\bsegments?\b|\bcercles?\b|\btriangles?\b|\brectangles?\b|\blosanges?\b|\bangles?\b|perpendiculaire|parallele|\brayon\b|symetri|\bcompas\b|\bequerre\b|rapporteur/u },
  { tool: 'operations', subjects: NUMERIC, test: new RegExp(String.raw`\bcalcul|\bpose(?:r|z)?\b|\bposee?s?\b|\beffectue|\badditionn|\bsoustra|\bmultipli|\bdivis|\bquotient|\bproduit de|\bsomme\b|\bdifference\b|\bcombien\b|${NUMBER}\s*[+×÷−*:]\s*${NUMBER}|${NUMBER}\s+[-x]\s+${NUMBER}`, 'u') },
  { tool: 'tables', subjects: NUMERIC, test: /\bmultipli|\bdivis|\btables?\b(?! de conversion)|\bfois\b|\bquotient|\d\s*[×x]\s*\d/u },
  { tool: 'conjugaison', subjects: ['BLEU_FRANCAIS'], test: /\bconjugu|\bconjugaison|\bverbes?\b|\binfinitif|\bimparfait|\bpasse (?:simple|compose)|\bau (?:present|futur|passe)\b|\bimperatif|\bconditionnel/u },
  { tool: 'globe', subjects: ['JAUNE_HISTOIRE_GEO', 'VERT_SVT'], test: /\bcontinents?\b|\boceans?\b|\bpays\b|\bplanisphere|\bglobe\b|latitude|longitude|\bequateur\b|\blocalise|\bsitue/u },
];

const FALLBACK: Partial<Record<SubjectBridgeColor, readonly ToolId[]>> = {
  ROUGE_MATHS: ['operations', 'tables'],
  ORANGE_PHYSIQUE_CHIMIE: ['conversions', 'operations'],
  BLEU_FRANCAIS: ['conjugaison'],
  JAUNE_HISTOIRE_GEO: ['globe'],
  VIOLET_ANGLAIS: ['anglais'],
};

/** Les petits outils inventés ne servent pas à faire un exercice : ils restent dans la boîte à outils. */
export const homeworkTools = (grade: string | null | undefined, age?: number | null): ToolMeta[] =>
  TOOLS.filter((tool) => tool.id !== 'micro' && toolFitsGrade(tool, grade, age));

export interface ToolSuggestion {
  tools: ToolMeta[];
  /** Un mot de la consigne a désigné le premier outil : on peut l'ouvrir sans faire choisir. */
  sure: boolean;
}

export function suggestTools(
  instruction: string,
  subject: SubjectBridgeColor,
  grade: string | null | undefined,
  age?: number | null,
  limit = 3
): ToolSuggestion {
  const text = instruction.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu, '').replace(/[’]/gu, "'");
  const found = RULES.filter((rule) => rule.subjects.includes(subject) && rule.test.test(text)).map((rule) => rule.tool);
  const ids = [...new Set(found.length ? found : FALLBACK[subject] ?? [])];
  const tools = ids.map(toolMeta).filter((tool): tool is ToolMeta => Boolean(tool && toolFitsGrade(tool, grade, age)));
  return { tools: tools.slice(0, limit), sure: found.length > 0 && tools[0]?.id === found[0] };
}
