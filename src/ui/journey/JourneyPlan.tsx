'use client';
import { useEffect, useRef, useState, type Ref } from 'react';
import { newProjectIdentifier, type JourneyDraft, type JourneyPlanInput } from '@/stores/projects';
import { FIRST_IDEA_ACTION } from './JourneyHub';
import { Button } from '@/ui/kit';
import { CONTROL } from '@/ui/programming/BlockEditor';
import { ExpressionField } from '@/ui/programming/ExpressionField';

export function JourneyPlan({ journey, nextAction, onPatch, onSave, saveButtonRef }: { journey: JourneyDraft; nextAction: string; onPatch: (patch: Partial<JourneyDraft>) => void; onSave: (plan: JourneyPlanInput) => void; saveButtonRef?: Ref<HTMLButtonElement> }) {
  const ids = useRef([newProjectIdentifier(), newProjectIdentifier()]);
  const fields = useRef(new Map<string, HTMLInputElement>()), focusMilestone = useRef<string | null>(null);
  const nextInput = useRef<HTMLInputElement>(null);
  const [check, setCheck] = useState(false);
  const section = useRef<HTMLElement>(null);
  const firstPlan = journey.stage === 'curiosity' && nextAction === FIRST_IDEA_ACTION;
  const form = journey.pendingPlan ?? { outcome: journey.outcome, milestones: journey.milestones.length ? journey.milestones : ids.current.map(id => ({ id, title: '', done: false })), nextAction: firstPlan ? '' : nextAction };
  const missingStep = form.milestones.findIndex(step => !step.title.trim());
  const firstTodo = form.milestones.find(step => !step.done)?.title.trim();
  const missing = !form.outcome.trim() ? 'Indique ce que tu veux montrer.'
    : missingStep >= 0 ? `Écris ce que tu veux faire à l’étape ${missingStep + 1}.`
      : !form.nextAction.trim() ? 'Choisis ce que tu vas faire en premier.' : '';
  const save = () => {
    if (!missing) { setCheck(false); onSave(form); return; }
    setCheck(true);
    const field = !form.outcome.trim() ? section.current?.querySelector('textarea')
      : missingStep >= 0 ? fields.current.get(form.milestones[missingStep].id)
        : nextInput.current;
    field?.focus();
  };
  const change = (patch: Partial<JourneyPlanInput>) => onPatch({ pendingPlan: { ...form, ...patch } });
  useEffect(() => {
    if (focusMilestone.current === null) return;
    const field = fields.current.get(focusMilestone.current);
    focusMilestone.current = null;
    field?.focus();
  }, [form.milestones]);
  return <section ref={section} className="space-y-4 rounded-card border border-line bg-raised p-5">
    <h2 className="font-display text-2xl">Mon projet</h2>
    <p>Imagine le résultat. Par exemple, un bateau en papier qui flotte.</p>
    <ExpressionField label="Ce que je veux pouvoir montrer" value={form.outcome} onChange={outcome => change({ outcome })} />
    <p>Prévois 2 à 5 étapes. Coche chaque étape quand tu l’as finie.</p>
    <ol className="space-y-3">{form.milestones.map((milestone, index) => <li key={milestone.id} className="space-y-2 rounded-xl border border-line p-3">
      <label className="block">Étape {index + 1}<input placeholder={['Plier le papier', 'Essayer le bateau dans une bassine'][index]} ref={field => { if (field) fields.current.set(milestone.id, field); else fields.current.delete(milestone.id); }} className={CONTROL} maxLength={500} value={milestone.title} onChange={e => change({ milestones: form.milestones.map(m => m.id === milestone.id ? { ...m, title: e.target.value } : m) })} /></label>
      <label className="tap flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-cap" checked={milestone.done} onChange={e => change({ milestones: form.milestones.map(m => m.id === milestone.id ? { ...m, done: e.target.checked } : m) })} />J’ai terminé l’étape {index + 1}</label>
      <div className="flex flex-wrap gap-2">
        {([-1, 1] as const).map(direction => index + direction >= 0 && index + direction < form.milestones.length &&
          <Button key={direction} size="sm" variant="ghost" onClick={() => {
            const milestones = [...form.milestones];
            [milestones[index], milestones[index + direction]] = [milestones[index + direction], milestones[index]];
            focusMilestone.current = milestone.id;
            change({ milestones });
          }}>{direction === -1 ? 'Monter' : 'Descendre'} l’étape {index + 1}</Button>)}
        {form.milestones.length > 2 && <Button size="sm" variant="ghost" onClick={() => {
          const milestones = form.milestones.filter(m => m.id !== milestone.id);
          focusMilestone.current = milestones[Math.min(index, milestones.length - 1)].id;
          change({ milestones });
        }}>Retirer l’étape {index + 1}</Button>}
      </div>
    </li>)}</ol>
    <Button size="sm" disabled={form.milestones.length >= 5} onClick={() => { const milestone = { id: newProjectIdentifier(), title: '', done: false }; focusMilestone.current = milestone.id; change({ milestones: [...form.milestones, milestone] }); }}>Ajouter une étape</Button>
    {!firstPlan && nextAction && journey.pendingPlan && form.nextAction !== nextAction && <div className="space-y-2"><p>Tu avais prévu « {nextAction} ». Enregistrer ce plan changera cette action.</p><Button size="sm" onClick={() => change({ nextAction })}>Reprendre l’action du carnet</Button></div>}
    {!form.nextAction.trim() && firstTodo && <Button size="sm" onClick={() => {
      change({ nextAction: firstTodo });
      nextInput.current?.focus();
    }}>Reprendre la première étape à faire</Button>}
    <label className="block">La prochaine petite action<input ref={nextInput} className={CONTROL} maxLength={500} value={form.nextAction} onChange={e => change({ nextAction: e.target.value })} /></label>
    <Button ref={saveButtonRef} variant="primary" onClick={save}>{journey.stage === 'curiosity' ? 'Transformer cette curiosité en projet' : 'Garder ce plan modifié'}</Button>
    {check && missing && <p role="alert">{missing}</p>}
  </section>;
}
