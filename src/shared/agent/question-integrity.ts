import { checkCalculation } from '@/engines/numbers/calculation-check';
import { sameMeasure, sameNumber } from '@/engines/numbers/verified-quantity';
import type { SpatialLessonStopover as Stop, TrueOrTrapFlashStatement as Claim } from '@/engines/scaffolding-6e/spatial-lesson-map';
import { contradictsCalculation } from './answer-policy';
import type { Transfer } from './practice';

function normalize(s:string) {
  const text = s.normalize('NFC').trim().replace(/\s+/gu,' ');
  // La ponctuation finale ne change pas un verdict. La factorielle de 5, n ou (n+1), si.
  const stem = text.replace(/[.!?]+$/u,'');
  const factorial = /(?:[\p{N})\]}]|(?:^|[^\p{L}])\p{L})$/u.test(stem)
    ? text.slice(stem.length).match(/^!+/u)?.[0] ?? '' : '';
  return stem.trimEnd() + factorial;
}
const form = /irréductible|simplifi|rédui[ts]|dénominateur|numérateur|notation|écriture|en (?:mm|cm|m|km|kg|g|litres?|fraction|décimal)\b|chiffre|arrondi|format|date|heure|calendrier|orthographe/iu;
function equivalent(a:string,b:string) {
  const unit=a.match(/([\p{L}²³]+)\.?$/u)?.[1];
  return sameNumber(a,b) || (!!unit && sameMeasure(a,b,unit));
}

// Un contrôle mécanique peut suspendre une question, jamais remplacer son corrigé.
export function choiceIssue(question:string, answers:string[], wrong:string[]) {
  if (contradictsCalculation('',question,answers) || wrong.some(d=>checkCalculation(question,d)?.status==='solide'))
    return 'Le calcul contredit le corrigé. Vérifier la réponse et les autres choix.';
  if (!form.test(question) && answers.some(a=>wrong.some(b=>equivalent(a,b))))
    return 'Deux choix représentent la même valeur. Préciser la forme demandée ou remplacer le distracteur.';
}

export function challengeIssue(q:Transfer) {
  return choiceIssue(q.question,[q.answer],q.distractors.map(d=>d.answer));
}

type Lesson = { stopovers: Stop[]; fogDistractors?:Record<string,string[]>; trueOrTrapStatements:Claim[] };
const words=(s:string):string[]=>s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
export function fogIssue(lesson:Lesson, stop:Stop) {
  const wrong=lesson.fogDistractors?.[String(stop.stopoverNumber)] ?? [];
  const answers=stop.expectedFogAnswers ?? [stop.expectedFogAnswer];
  const issue=choiceIssue(stop.fogQuestionPrompt,answers,wrong);
  if (issue) return issue;
  if (answers.length!==1 || !stop.keyPoint || stop.fogHiddenKeywords.length!==1 ||
      /\b(?:pas|sauf|jamais|aucun|aucune|faux|fausse|intrus)\b/iu.test(stop.fogQuestionPrompt)) return;
  const anchor=stop.fogHiddenKeywords[0].toLowerCase();
  const answer=words(answers[0]);
  const key=words(stop.keyPoint), summary=words(stop.visibleSummary);
  if (/^\p{L}{3,}$/u.test(anchor) && answer.length===1 && !key.includes(answer[0]) && !summary.includes(answer[0]) &&
      wrong.some(w=>w.toLowerCase()===anchor) && key.includes(anchor) && summary.includes(anchor))
    return 'Le mot masqué figure dans le résumé et dans « À retenir », mais il est classé faux et la réponse est absente. Vérifier le passage qui justifie la réponse.';
}

export function trapIssue(lesson:Lesson, claim:Claim) {
  const text=normalize(claim.statement);
  if (lesson.trueOrTrapStatements.some(c=>c.verdict!==claim.verdict && normalize(c.statement)===text))
    return 'Une même affirmation ne peut pas avoir deux verdicts opposés.';
  if (claim.verdict==='PIEGE' && lesson.stopovers.some(s=>s.keyPoint && normalize(s.keyPoint)===text))
    return 'Cette affirmation reproduit « À retenir ». Vérifier le verdict.';
  const [lhs,rhs,extra]=text.split(/\s*=\s*/u);
  if (!rhs || extra!==undefined) return;
  const calculated=checkCalculation(lhs,rhs);
  const equal=calculated ? calculated.status==='solide' : equivalent(lhs,rhs) ? true :
    sameNumber(lhs,lhs) && sameNumber(rhs,rhs) ? false : undefined;
  if (equal!==undefined && equal!==(claim.verdict==='VRAI')) return 'Cette égalité contredit le verdict.';
}

export function lessonIssues(lesson:Lesson) {
  const issues:{field:string;message:string}[]=[];
  lesson.stopovers.forEach((s,i)=>{
    const message=fogIssue(lesson,s);
    if (message) issues.push({field:'stopovers['+i+'].fog_answer',message});
    s.revisits?.forEach((q,j)=>{
      for (const [path,card] of [['',q],['.retry',q.retry]] as const) {
        const error=card && challengeIssue(card);
        if (error) issues.push({field:'stopovers['+i+'].revisits['+j+']'+path,message:error});
      }
    });
  });
  lesson.trueOrTrapStatements.forEach((s,i)=>{
    const message=trapIssue(lesson,s);
    if (message) issues.push({field:'true_or_trap['+i+']',message});
  });
  return issues;
}
