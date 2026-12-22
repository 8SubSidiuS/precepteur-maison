'use client';

import { PARENT_ANSWER_UNITS, type ParentAnswerKey, type ParentAnswerRule } from '@/engines/parent-preparation/answer-key';
import type { ParentPreparationContent } from '@/engines/parent-preparation/contract';
import { SelectField, TextArea, TextField } from '../fields';

export function hasAutomaticAnswerRules(key: ParentAnswerKey | null): boolean {
  return key?.steps.some(rule => rule.kind !== 'self-check') ?? false;
}

/** Le corrigé est un choix explicite du parent, jamais une extraction des notes de Claude. */
export function PreparationAnswerKeyFields({ content, value, onChange }: {
  content: ParentPreparationContent;
  value: ParentAnswerKey | null;
  onChange: (key: ParentAnswerKey | null) => void;
}) {
  function change(index: number, rule: ParentAnswerRule) {
    onChange({ steps: content.steps.map((_, i) => i === index ? rule : value?.steps[i] ?? { kind: 'self-check' }) });
  }

  return <section className="space-y-4 rounded-card border border-line p-4" aria-labelledby="parent-answer-key-title">
    <h3 id="parent-answer-key-title" className="font-display text-lg">Corrigé du devoir</h3>
    <p>Écrivez ici les réponses que vous avez vérifiées. Pendant le devoir, Précepteur s’en sert pour corriger votre enfant, même sans Internet.</p>
    <p className="text-sm text-ink-soft">Une explication, un dessin ou un raisonnement se vérifient avec un adulte. Une bonne réponse courte ne prouve pas que la méthode est comprise.</p>
    {content.steps.map((step, index) => {
      const rule = value?.steps[index] ?? { kind: 'self-check' as const };
      return <fieldset key={index} className="space-y-3 rounded-card bg-bg p-4">
        <legend className="px-2 font-medium">Corrigé de l’étape {index + 1}</legend>
        <p className="whitespace-pre-wrap text-sm text-ink-soft">{step.instruction}</p>
        <SelectField label={`Correction de l’étape ${index + 1}`} value={rule.kind} onChange={event => {
          const kind = event.target.value;
          change(index, kind === 'number' ? { kind, expected: '', unit: '' } : kind === 'accepted-text' ? { kind, answers: [''] } : { kind: 'self-check' });
        }}>
          <option value="self-check">À vérifier avec un adulte</option>
          <option value="number">Nombre attendu</option>
          <option value="accepted-text">Réponses courtes acceptées</option>
        </SelectField>
        {rule.kind === 'number' && <>
          <TextField label={`Nombre attendu à l’étape ${index + 1}`} value={rule.expected} maxLength={80}
            hint="Le nombre sans unité : 12,5 ou 3/4 par exemple. Une réponse arrondie ne sera pas acceptée."
            onChange={event => change(index, { ...rule, expected: event.target.value })} />
          <SelectField label={`Unité attendue à l’étape ${index + 1}`} value={rule.unit} onChange={event => change(index, { ...rule, unit: event.target.value as typeof rule.unit })}>
            {PARENT_ANSWER_UNITS.map(unit => <option key={unit} value={unit}>{unit || 'Sans unité'}</option>)}
          </SelectField>
          <p className="text-sm text-ink-soft">Votre enfant devra répondre dans cette unité. Le même nombre écrit autrement est accepté (0,5 ou 1/2), mais pas une réponse dans une autre unité. Attention aux majuscules : mL et ML sont différents. Pour le litre, L et l sont acceptés.</p>
        </>}
        {rule.kind === 'accepted-text' && <TextArea label={`Réponses acceptées à l’étape ${index + 1}`} value={rule.answers.join('\n')} rows={3} maxLength={2409}
          hint="Une réponse courte par ligne, 10 au plus. Les majuscules et le point final ne comptent pas, mais les accents comptent : écrivez toutes les façons de répondre que vous acceptez. Une autre réponse ne sera pas comptée fausse : elle sera à vérifier ensemble."
          onChange={event => change(index, { ...rule, answers: event.target.value.split('\n') })} />}
      </fieldset>;
    })}
    <p className="text-sm text-ink-soft">Votre enfant ne voit pas ces réponses à l’écran. Elles sont quand même enregistrées dans le devoir : une personne qui sait fouiller les données de l’appareil pourrait les lire.</p>
  </section>;
}
