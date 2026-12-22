import { useState } from 'react';
import { answerConflicts, answerPolicy, policyLabels } from '@/shared/agent/answer-policy';
import type { MissionDraft } from '@/shared/agent/schema';
import { evaluateMonoconsigneStepAttempt, hasChoiceHole } from '@/engines/scaffolding-6e/monoconsigne-slicer';

export function AnswerTrial({mission,step}:{mission:MissionDraft;step:MissionDraft['steps'][number]}) {
  const [text,setText] = useState('');
  const forms = step.answer_forms.map(f=>[f.value,f.unit].filter(Boolean).join(' '));
  const unit = step.answer_forms[0]?.unit ?? '';
  const rule = answerPolicy(step.answer_policy, step.instruction + ' ' + mission.statement_for_child, unit, forms[0] ?? '');
  const plan = {instructionLine:step.instruction, expectedUserCompletion:forms[0], acceptableSynonyms:[...forms,...step.answer_synonyms], preFilledStarter:step.starter};
  const conflicts = answerConflicts(mission,step);
  const correct = text.trim() && !hasChoiceHole(text) && evaluateMonoconsigneStepAttempt({
    activePlan:plan, candidateRaw:text, strictVerifiedKey:true, strictMathNotation:mission.subject === 'maths',
    strictScientificNotation:['svt','physique_chimie'].includes(mission.subject),
    step:{verifiedResults:step.multiple_results ? forms : undefined,answerPolicy:rule,answerUnit:unit,planAHighEnergy:plan,completedLineForNotebook:step.notebook_line_model},
  }).isCorrect;
  return <div className="my-3 space-y-2 rounded-btn bg-bg p-3 text-sm">
    <strong>{policyLabels[rule]}</strong>
    {!!conflicts.length && <div role="alert" className="space-y-1">
      {conflicts.map(message => <p key={message}>{message}</p>)}
      <strong>La correction automatique n’est pas possible ici. Faites corriger la réponse attendue, ou relisez en famille.</strong>
    </div>}
    <label className="block">Essayer une réponse fictive
      <input value={text} autoComplete="off" maxLength={240} onChange={e=>setText(e.target.value)}
        className="tap mt-1 block w-full rounded-btn border border-line bg-surface px-3 text-base"/>
    </label>
    <p aria-live="polite">{conflicts.length ? 'Corrigez la réponse attendue avant de valider un essai.' : !text.trim() ? 'Cet essai reste ici et ne sera pas enregistré.' :
      correct ? 'Réponse acceptée : elle serait comptée juste.' : 'Réponse non reconnue. Si elle est juste, faites ajouter cette façon de l’écrire avant de confirmer.'}</p>
  </div>;
}
