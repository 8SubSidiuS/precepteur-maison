import { calculationTask, checkCalculation } from '../../engines/numbers/calculation-check';
import { geometryLength, compareLength } from './geometry-data';
import { rectangleTask } from '../practice-context';
import { numberToFrench } from '../../engines/numbers/fractions';
import { canonicalUnit } from '../../engines/numbers/statement';
import { quantity, sameMeasure, statedNumber, rational, sameNumber, fractionFormConflict, invalidFraction, wrongOperation } from '../../engines/numbers/verified-quantity';
import type { MissionDraft } from './schema';
import { systemOfUnit } from '../../engines/numbers/units';
import { z } from 'zod';

export const answerPolicySchema = z.enum(['spelling', 'meaning', 'required_unit', 'equivalent_units', 'exact']);
export type AnswerPolicy = z.infer<typeof answerPolicySchema>;
export const policyLabels: Record<AnswerPolicy,string> = {
  spelling: 'Orthographe · les accents comptent',
  meaning: 'Compréhension · les accents sont facultatifs',
  required_unit: 'Mesure · unité demandée obligatoire',
  equivalent_units: 'Mesure · une autre unité est acceptée (1 m = 100 cm)',
  exact: 'Écriture exacte · respecter les majuscules, les accents et les signes',
};

// Les anciennes missions ne portent pas forcément de règle explicite.
export function answerPolicy(policy: AnswerPolicy | undefined, instruction: string, unit: string, expected: string) {
  if (policy) return policy;
  if (unit) return !systemOfUnit(unit) || /(?:\ben\s+(?:(?:da|[khdcm])?[mgl][²³]?|[\p{L}]*(?:mètres?|litres?|grammes?)|tonnes?|t|q)(?![\p{L}\d])|combien de (?:[\p{L}]*(?:mètres?|litres?|grammes?)|tonnes?)\b|converti|unité (?:demandée|imposée)|exprime|recopie|exactement|arrondi|virgule|notation|décimales?)/iu.test(instruction)
    ? 'required_unit' : 'equivalent_units';
  if (/orthograph|homophon|accent|dictée|conjugu|accorde|écris sans faute/iu.test(instruction) ||
      /^(?:ou|où|a|à|la|là|sur|sûr|du|dû|des|dès|mur|mûr|tache|tâche|peche|pêche|péché)$/iu.test(expected.trim().normalize('NFC'))) return 'spelling';
  return 'meaning';
}

export function withoutAccents(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu,'');
}

/** Une variante explicite ne peut pas retirer une contrainte du corrigé. */
export function violatesRule(policy: AnswerPolicy, key: string, unit: string, value: string) {
  if (policy === 'spelling') return sameSpelling(withoutAccents(key), withoutAccents(value)) && !sameSpelling(key, value);
  if (policy !== 'required_unit' || !unit) return false;
  const text = value.trim().replace(/[.?]+$/u,'').trim();
  if (text.endsWith(unit) && !/\p{L}$/u.test(text.slice(0,-unit.length))) return false;
  const words = text.match(/[\p{L}²³]+(?:\s+[\p{L}]+)?$/u)?.[0] ?? '';
  return ![words,words.split(/\s+/u).at(-1)!].some(w => w.length >= 4 && canonicalUnit(w) === unit);
}

// Une opération entière et, éventuellement, son résultat explicite. Aucune
// expression libre n’est exécutée. Une égalité fausse reste toujours en conflit.
function simpleCalculation(value: string) {
  const match = /^([+-]?\d{1,20})\s*([+\-×*])\s*([+-]?\d{1,20})(?:\s*=\s*([+-]?\d{1,40}))?\.?$/u.exec(value.replaceAll('−','-'));
  if (!match) return value;
  const a = BigInt(match[1]), b = BigInt(match[3]);
  const result = match[2] === '+' ? a+b : match[2] === '-' ? a-b : a*b;
  return match[4] && BigInt(match[4]) !== result ? value : String(result);
}

function writtenNumber(value: string, number: string, unit: string) {
  if (!/^-?\d{1,6}\.$/u.test(number)) return false;
  const normalized = value.toLowerCase().replace(/[-\s]+/gu,' ').replace(/\.$/u,'').trim();
  const digits = Number(number);
  const words = (digits < 0 ? 'moins ' : '') + numberToFrench(Math.abs(digits)).replaceAll('-',' ');
  if (!unit) return words === normalized.replace(/^(?:quai|numéro) /u,'');
  if (!normalized.startsWith(words+' ')) return false;
  const suffix = normalized.slice(words.length+1);
  return suffix === unit || (suffix.length >= 4 && canonicalUnit(suffix) === unit);
}

/** Même garde dans la préparation et la lecture des anciennes missions.
 * Seuls les résultats déclarés ont le droit d'ajouter un nombre distinct. */
export function numericConflict(policy: AnswerPolicy, key: string, unit: string, value: string, results: string[] = []) {
  const primary = statedNumber(key, unit);
  if (!unit && invalidFraction(primary)) return true;
  if (!quantity(primary, unit) && (unit || !rational(primary))) return false;
  const stated = statedNumber(value, unit);
  const candidate = unit ? stated : simpleCalculation(stated);
  const scalar = quantity(candidate,unit);
  return ![primary,...results].some(result => {
    const other = statedNumber(result, unit);
    const expected = quantity(other,unit);
    return (!unit && sameNumber(other, candidate)) ||
      (scalar !== undefined && scalar === expected) ||
      (!!expected && writtenNumber(candidate, expected, unit)) ||
      (policy === 'equivalent_units' && sameMeasure(other,candidate,unit));
  });
}

// Comparer à l'énoncé, indépendamment de l'accord entre les deux corrigés.
// Ne pas interpréter une justification, un arrondi ou une mesure libre comme un scalaire.
export function contradictsCalculation(statement: string, instruction: string, answers: string[]) {
  const operation = calculationTask(instruction);
  if (operation) {
    const expected = operation.expected.value;
    return answers.some(answer => {
      const value = statedNumber(answer, '');
      if (value.includes('=')) return checkCalculation(instruction, value)?.status === 'erreur';
      const result = rational(value);
      return result !== undefined && result.n * expected.d !== expected.n * result.d;
    });
  }
  const length = geometryLength(statement,instruction);
  if (length) return answers.some(answer=>compareLength(length,answer)===false);
  const rectangle = rectangleTask(statement, instruction);
  if (!rectangle) return false;
  const {a,b,unit} = rectangle;
  const expected = 2 * (a + b) + ' ' + unit;
  return answers.some(answer => {
    const value = statedNumber(answer, unit);
    if (!/^[+−-]?\d+(?:[.,]\d+)?\s*(?:[cdk]?m|millimètres?|centimètres?|mètres?|kilomètres?)\.?$/iu.test(value)) return false;
    return !sameMeasure(expected, value, unit);
  });
}

export function answerConflicts(mission: MissionDraft, step: MissionDraft['steps'][number]) {
  if (step.kind !== 'answer' || !step.answer_forms.length) return [];
  const forms = step.answer_forms.map(f => [f.value, f.unit].filter(Boolean).join(' '));
  const unit = step.answer_forms[0].unit;
  const policy = answerPolicy(step.answer_policy, step.instruction + ' ' + mission.statement_for_child, unit, forms[0]);
  const reference = statedNumber(step.parent_key,unit);
  const comparable = (s:string) => unit ? !!quantity(s,unit) : !!rational(s);
  const primary = statedNumber(forms[0],unit);
  const conflicts:string[] = [];
  if (!unit && (invalidFraction(primary) || invalidFraction(reference))) {
    conflicts.push('Le dénominateur d’une fraction ne peut pas être nul.');
  }
  if (comparable(primary) && comparable(reference) &&
      numericConflict(policy, forms[0], unit, step.parent_key, step.multiple_results ? forms : [])) {
    conflicts.push('Le corrigé du parent et la réponse attendue sont différents. Vérifiez les deux.');
  }
  if (mission.subject === 'maths' && forms.concat(step.answer_synonyms).some(value=>wrongOperation(value,step.instruction))) {
    conflicts.push('Vérifiez le nom de l’opération dans les réponses proposées.');
  }
  if (!unit && mission.subject==='maths' && forms.concat(step.answer_synonyms).some(value=>
      fractionFormConflict(forms[0],value,step.instruction))) {
    conflicts.push('Vérifiez la forme de la fraction demandée dans la consigne et les variantes.');
  }
  const problems = conflicts.concat([...new Set([...forms.slice(1), ...step.answer_synonyms])].flatMap(value => {
    if (violatesRule(policy, forms[0], unit, value)) return [policy === 'spelling'
      ? '« ' + value + ' » change les accents de « ' + forms[0] + ' ». Retirez cette variante ou choisissez une règle de compréhension.'
      : '« ' + value + ' » ne respecte pas l’unité demandée (' + unit + ').'];
    if (numericConflict(policy, forms[0], unit, value, step.multiple_results ? forms : [])) {
      return ['Vérifiez « ' + value + ' » et « ' + forms[0] + ' ». Rien ne prouve que ces deux réponses reviennent au même. Corrigez la variante ou gardez la relecture en famille. Si la question attend plusieurs résultats, demandez à Claude de tous les déclarer (answer_forms et multiple_results).'];
    }
    return [];
  }));
  if (!problems.length && mission.subject === 'maths' && contradictsCalculation(mission.statement_for_child, step.instruction,
    [...forms, ...step.answer_synonyms, step.parent_key])) {
    problems.push('Le calcul de l’énoncé donne un autre résultat. Vérifiez la consigne, le corrigé et les variantes.');
  }
  return problems;
}

export function sameSpelling(a: string, b: string) {
  const clean = (s:string) => s.normalize('NFC').trim().toLowerCase().replace(/[‘’ʼ]/gu,"'").replace(/\s+/gu,' ').replace(/[.?]+$/u,'');
  return clean(a) === clean(b);
}
