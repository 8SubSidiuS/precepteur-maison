'use client';

import type { ParentPreparationContent, ParentPreparationContext } from '@/engines/parent-preparation/contract';
import { CheckRow, SelectField, TextArea, TextField } from '../fields';

export const EMPTY_PREPARATION: ParentPreparationContext = { statement: '', subject: 'ROUGE_MATHS', level: '6e', schoolPolicy: 'unknown', aids: ['short-instructions', 'starter', 'progressive-hints'] };
export const PREPARATION_SUBJECTS: Record<ParentPreparationContext['subject'], string> = {
  ROUGE_MATHS: 'Mathématiques', BLEU_FRANCAIS: 'Français', JAUNE_HISTOIRE_GEO: 'Histoire-géographie',
  VERT_SVT: 'SVT', VIOLET_ANGLAIS: 'Anglais', ORANGE_PHYSIQUE_CHIMIE: 'Physique-chimie', GRIS_AUTRE: 'Autre matière',
};
const AIDS: Record<ParentPreparationContext['aids'][number], string> = {
  'short-instructions': 'Consignes courtes', starter: 'Débuts de réponse', 'progressive-hints': 'Indices, du plus léger au plus précis',
};

export function PreparationContextFields({ value, onChange }: { value: ParentPreparationContext; onChange: (v: ParentPreparationContext) => void }) {
  return <div className="space-y-4">
    <TextArea label="Énoncé à préparer" value={value.statement} rows={6} error={value.statement.length > 6000 ? `${value.statement.length} caractères : c’est trop long (6 000 au plus). Raccourcissez l’énoncé pour pouvoir l’envoyer.` : undefined}
      hint="Copiez seulement l’énoncé, sans nom et sans réponse de votre enfant. Il sera envoyé à Anthropic, la société qui fait Claude, après votre accord."
      onChange={e => onChange({ ...value, statement: e.target.value })} />
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <SelectField label="Matière" value={value.subject} onChange={e => onChange({ ...value, subject: e.target.value as ParentPreparationContext['subject'] })}>
        {Object.entries(PREPARATION_SUBJECTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </SelectField>
      <SelectField label="Niveau de l’activité" value={value.level} onChange={e => onChange({ ...value, level: e.target.value as ParentPreparationContext['level'] })}>
        {['6e', '5e', '4e', '3e', 'autre'].map(level => <option key={level} value={level}>{level === 'autre' ? 'Autre' : level}</option>)}
      </SelectField>
    </div>
    <SelectField label="Règle de l’enseignant pour cette aide" value={value.schoolPolicy} onChange={e => onChange({ ...value, schoolPolicy: e.target.value as ParentPreparationContext['schoolPolicy'] })}>
      <option value="unknown">Je ne sais pas encore</option><option value="allowed">L’aide est autorisée</option><option value="organization-only">L’IA est interdite pour faire l’exercice</option>
    </SelectField>
    {value.schoolPolicy !== 'allowed' && <p className="text-ink-soft">Claude ne peut pas préparer ce devoir tant que l’enseignant ne l’autorise pas. Vous pouvez toujours le préparer sans Claude, page « Devoirs à préparer ».</p>}
    <fieldset className="space-y-2"><legend className="mb-2 font-medium">Aides à préparer</legend>
      {Object.entries(AIDS).map(([key, label]) => <CheckRow key={key} label={label} checked={value.aids.includes(key as ParentPreparationContext['aids'][number])} onChange={checked => onChange({ ...value, aids: checked ? [...value.aids, key as ParentPreparationContext['aids'][number]] : value.aids.filter(aid => aid !== key) })} />)}
    </fieldset>
  </div>;
}

export function PreparationContentFields({ content, onChange }: { content: ParentPreparationContent; onChange: (c: ParentPreparationContent) => void }) {
  return <div className="space-y-4">
    <TextField label="Titre du devoir" value={content.title} maxLength={160} onChange={e => onChange({ ...content, title: e.target.value })} />
    {content.steps.map((step, index) => <fieldset key={index} className="space-y-3 rounded-card border border-line p-4">
      <legend className="px-2 font-medium">Étape {index + 1}</legend>
      <TextArea label={`Consigne ${index + 1}`} value={step.instruction} maxLength={1000} onChange={e => onChange({ ...content, steps: content.steps.map((s, i) => i === index ? { ...s, instruction: e.target.value } : s) })} />
      <TextField label={`Début de réponse ${index + 1}`} value={step.starter} maxLength={1000} onChange={e => onChange({ ...content, steps: content.steps.map((s, i) => i === index ? { ...s, starter: e.target.value } : s) })} />
      <TextArea label={`Indices ${index + 1}`} value={step.hints.join('\n')} maxLength={2102} hint="Un indice par ligne, trois au maximum. Évitez de donner la réponse."
        onChange={e => onChange({ ...content, steps: content.steps.map((s, i) => i === index ? { ...s, hints: e.target.value === '' ? [] : e.target.value.split('\n') } : s) })} />
    </fieldset>)}
    <TextArea label="Notes pour vous (votre enfant ne les voit pas)" value={content.parentNotes} maxLength={3000} onChange={e => onChange({ ...content, parentNotes: e.target.value })} />
    {content.limitations.length > 0 && <div className="rounded-card bg-bg p-4"><p className="font-medium">Limites signalées par Claude</p><ul className="mt-2 list-disc space-y-1 pl-5">{content.limitations.map((text, i) => <li key={i}>{text}</li>)}</ul></div>}
  </div>;
}

export function PreparationPreview({ context, content, automaticCorrection = false }: { context: ParentPreparationContext; content: ParentPreparationContent; automaticCorrection?: boolean }) {
  return <div className="space-y-4 rounded-card border-2 border-accent p-4" data-testid="preparation-child-preview">
    <p className="text-sm text-ink-soft">Au début du devoir, votre enfant lira : « Préparé avec Claude, relu par un parent. » {automaticCorrection ? 'Précepteur vérifiera les réponses qui ont un corrigé.' : 'Il vérifiera ses réponses avec son cours ou un adulte.'}</p>
    <h3 className="font-display text-xl">{content.title}</h3><p className="whitespace-pre-wrap">{context.statement}</p>
    <ol className="space-y-4">{content.steps.map((step, i) => <li key={i} className="rounded-card bg-bg p-4">
      <p className="font-medium">{i + 1}. {step.instruction}</p>
      {step.starter && <p className="mt-2 whitespace-pre-wrap">Début de réponse, s’il le demande : {step.starter}</p>}
      {step.hints.filter(Boolean).map((hint, index) => <p key={index} className="mt-2 whitespace-pre-wrap">Indice {index + 1} : {hint}</p>)}
    </li>)}</ol>
    <p className="text-sm text-ink-soft">{automaticCorrection ? 'Votre enfant répond, puis Précepteur compare avec votre corrigé. Les indices viennent un par un, et le corrigé reste caché. Une explication se relit avec un adulte.' : 'Votre enfant répond, puis vérifie avec un adulte. Précepteur ne corrige pas ce devoir.'} Les aides habituelles restent possibles : lecture à voix haute, dictée, étiquettes.</p>
  </div>;
}
