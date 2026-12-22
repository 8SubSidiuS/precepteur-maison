'use client';

import type { JourneyDraft, JourneyFeedbackDecisionInput, JourneyFeedbackInput } from '@/stores/projects';
import { Button } from '@/ui/kit';
import { CONTROL } from '@/ui/programming/BlockEditor';
import { ExpressionField } from '@/ui/programming/ExpressionField';

type Props = {
  journey: JourneyDraft;
  onPatch: (patch: Partial<JourneyDraft>) => void;
  onRecordFeedback: (input: JourneyFeedbackInput) => void;
  onDecide: (feedbackId: string, input: JourneyFeedbackDecisionInput) => void;
  onGoMake: () => void;
  onGoRehearsal?: () => void;
};
const CHOICES = { accepted: 'Suivre', adapted: 'Suivre en partie', declined: 'Ne pas suivre' } as const;
const DECISIONS = { accepted: 'Avis suivi', adapted: 'Avis suivi en partie', declined: 'Avis non suivi' } as const;

export function JourneyFeedback({ journey, onPatch, onRecordFeedback, onDecide, onGoMake, onGoRehearsal }: Props) {
  const feedback = journey.pendingFeedback ?? { observation: '', difficulty: '', suggestion: '' };
  const pending = journey.pendingDecision;
  const setFeedback = (patch: Partial<JourneyFeedbackInput>) => onPatch({ pendingFeedback: { ...feedback, ...patch } });
  const setDecision = (patch: Partial<JourneyFeedbackDecisionInput>) => {
    if (pending) onPatch({ pendingDecision: { ...pending, ...patch } });
  };
  const startDecision = (feedbackId: string, choice: JourneyFeedbackDecisionInput['choice']) => {
    onPatch({ pendingDecision: { feedbackId, choice, reason: '', change: '' } });
  };
  const incompleteFeedback = !feedback.observation.trim() || !feedback.difficulty.trim() || !feedback.suggestion.trim();

  return <section className="space-y-5" aria-label="Les avis d’un proche">
    <div className="space-y-3 rounded-card border border-line bg-raised p-5">
      <h2 className="font-display text-2xl">Faire essayer à un proche</h2>
      <p>Montre ton projet à quelqu’un. Demande-lui ce qu’il remarque, ce qui le gêne et ce qu’il propose. C’est toi qui décides de la suite.</p>
      <p className="text-sm text-ink-soft">Quelques mots suffisent. N’écris pas son nom. S’il n’y a rien à dire, écris « rien ne gêne » ou « pas d’idée pour le moment ».</p>
      <ExpressionField label="Ce que mon proche a remarqué" value={feedback.observation} onChange={observation => setFeedback({ observation })} />
      <ExpressionField label="Ce qui gêne mon proche" value={feedback.difficulty} onChange={difficulty => setFeedback({ difficulty })} />
      <ExpressionField label="L’idée que mon proche propose" value={feedback.suggestion} onChange={suggestion => setFeedback({ suggestion })} />
      <Button disabled={incompleteFeedback} onClick={() => onRecordFeedback(structuredClone(feedback))}>Garder cet avis</Button>
      <p className="text-sm">Cet avis reste dans ton carnet. Il n’est pas ajouté à ta présentation.</p>
    </div>

    <div className="space-y-3"><h3 className="font-display text-xl">Les avis et mes décisions</h3>
      {!journey.feedback.length && <p>Aucun avis pour le moment. Tu peux aussi continuer ton projet sans avis.</p>}
      {pending && <p className="rounded-xl bg-hint-soft p-3 text-sm">Tu as commencé une réponse. Tu peux aller changer ton projet, puis revenir. Tes mots restent ici.</p>}
      <ul className="space-y-4">{journey.feedback.map((item, index) => {
        const editing = pending?.feedbackId === item.id ? pending : null;
        const needsChange = editing?.choice !== 'declined';
        const canDecide = editing && editing.reason.trim() && (!needsChange || editing.change.trim());
        return <li key={item.id} className="space-y-3 rounded-card border border-line bg-surface p-5">
          <h4 className="font-semibold">Avis {index + 1}{item.provenance === 'external-history' ? ' · vient d’un fichier' : ' · un proche'}</h4>
          <p className="whitespace-pre-wrap break-words"><strong>Remarqué :</strong> {item.observation}</p>
          <p className="whitespace-pre-wrap break-words"><strong>Ce qui gêne :</strong> {item.difficulty}</p>
          <p className="whitespace-pre-wrap break-words"><strong>Idée proposée :</strong> {item.suggestion}</p>
          {item.decision ? <div className="space-y-2 rounded-xl border border-kelp p-3">
            <p className="font-semibold">{DECISIONS[item.decision.choice]}</p>
            <p className="whitespace-pre-wrap break-words">Ma raison : {item.decision.reason}</p>
            {item.decision.choice !== 'declined' && <><p className="whitespace-pre-wrap break-words">Ce que j’ai changé : {item.decision.change}</p><p className="text-sm">Ce changement est gardé dans une version de ton projet.</p></>}
          </div> : editing ? <div className="space-y-3 rounded-xl border-2 border-cap p-4">
            <label className="block font-medium">Ma décision pour l’avis {index + 1}<select className={CONTROL} value={editing.choice} onChange={event => setDecision({ choice: event.target.value as JourneyFeedbackDecisionInput['choice'] })}>{Object.entries(CHOICES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <ExpressionField label={`Pourquoi je fais ce choix pour l’avis ${index + 1}`} value={editing.reason} onChange={reason => setDecision({ reason })} />
            {needsChange ? <>
              <p className="text-sm">Pour suivre cet avis, change d’abord {journey.rehearsal ? 'ta scène du spectacle, ton texte ou ton dessin' : 'le texte ou le dessin de ta réalisation'}. Reviens ensuite raconter ce que tu as changé. Précepteur gardera une nouvelle version.</p>
              {journey.rehearsal && onGoRehearsal && <Button size="sm" onClick={onGoRehearsal}>Changer ma scène</Button>}
              <Button size="sm" onClick={onGoMake}>Changer ma réalisation</Button>
              <ExpressionField label={`Ce que j’ai changé après l’avis ${index + 1}`} value={editing.change} onChange={change => setDecision({ change })} />
            </> : <p className="text-sm">Tu as le droit de ne pas suivre cet avis. Explique pourquoi. Tu n’as rien à changer dans ton projet.</p>}
            <Button disabled={!canDecide} onClick={() => onDecide(item.id, { choice: editing.choice, reason: editing.reason, change: editing.choice === 'declined' ? '' : editing.change })}>Garder ma décision pour l’avis {index + 1}</Button>
            <Button size="sm" variant="ghost" onClick={() => onPatch({ pendingDecision: undefined })}>Effacer ma réponse commencée</Button>
            <p className="text-sm text-ink-soft">Ce bouton efface seulement ta réponse. L’avis de ton proche et ton projet ne changent pas.</p>
          </div> : <div className="space-y-2"><div className="flex flex-wrap gap-2">{Object.entries(CHOICES).map(([choice, label]) => <Button size="sm" key={choice} disabled={Boolean(pending)} onClick={() => startDecision(item.id, choice as JourneyFeedbackDecisionInput['choice'])}>{label} l’avis {index + 1}</Button>)}</div>{pending && <p className="text-sm text-ink-soft">Termine d’abord la réponse que tu as commencée.</p>}</div>}
        </li>;
      })}</ul>
    </div>
  </section>;
}
