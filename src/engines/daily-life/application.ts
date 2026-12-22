import { isArithmetic, isCalculationSeries } from '@/shared/agent/calculation-variants';
import type { Revisits } from '@/shared/agent/discovery';
import { questionIdentity } from './questionIdentity';
import { subjectSeries } from '@/shared/agent/subject-practice';
import { mathsApplications } from '@/shared/agent/engine-variant';

// Identités des questions et solutions relues dans les modèles du MCP. Le test
// de correspondance force une nouvelle relecture si un modèle change de notion.
// Une série libre peut fournir de bons exemples sans prouver un transfert.
const templates = new Map<string,string[]>([
  ['Périmètre du rectangle',['2d-q3e3n1ayxb','2f-1wtl4gim0i1','40-ctjainbmug','3q-1509x4gf0zp']],
  ['Nutrition des plantes vertes',['2a-ppzsgq4qyl','48-1a3x80xewsw','4h-2g5wlxzl5v2']],
  ['Fréquence en anglais',['1r-28tm47c79d3','2z-6wbhwvrgjv','3b-2d0hcmc4f4e','32-1rjrx3k6zkd']],
  ['Lieux d’Athènes',['1t-yu83l5n3ew','2m-21z3cb9o8s1','3a-11knuntpu4e']],
  ['L’adjectif qualificatif',['1x-p88cmi00ho','2s-kngh9f9f8y','3i-1vny80byx9e']],
]);
function identity(q:{question:string;answer:string}) {
  return questionIdentity(q.question,[q.answer]);
}

export function sameRuleApplication(notion:string|undefined, cards:Revisits, shown:string) {
  if (!notion) return false;
  const last = cards[2];
  const current = last.question===shown ? last : last.retry?.question===shown ? last.retry : undefined;
  if (!current) return false;
  if (isArithmetic(notion)) return isCalculationSeries(notion,cards);
  const approved = templates.get(notion);
  if (approved && cards.every((c,i)=>identity(c)===approved[i]))
    return identity(current)===approved[current===last ? 2 : 3];
  const model = mathsApplications(notion) ?? (notion==='Les possessifs his et her' || notion==='La médiatrice et les distances'
    ? subjectSeries(notion)[1][2] : undefined);
  return !!model && (identity(model)===identity(current) || !!model.retry && identity(model.retry)===identity(current));
}

// Les anciennes séries « our » étaient comptées à tort sous « his / her ».
const oldOur = new Set([
  questionIdentity('Deux enfants présentent leur mère ensemble. Comment dire « notre mère » ?',['Our mother']),
  questionIdentity('Deux sœurs parlent de leur père ensemble. Comment disent-elles « notre père » ?',['Our father']),
]);
export function obsoletePossessive(notion:string, key?:string) {
  return notion==='Les possessifs his et her' && !!key && oldOur.has(key);
}
