import { useState } from 'react';
import type { Draft } from '@/server/agent/storage';
import { feedbackLabels, feedbackTarget, type FeedbackReason } from '@/shared/agent/draft-feedback';
import { Button } from '@/ui/kit';
import { CopyValue } from './ClaudeConnectionGuide';

type Decision = { action: 'request'; reason: FeedbackReason; section?: number } | { action: 'cancel' };

export function FeedbackPanel({ draft, disabled, submit, missingSource }: {
  draft: Draft;
  disabled: boolean;
  missingSource: boolean;
  submit: (decision: Decision, trigger: HTMLElement) => void;
}) {
  const { payload, feedback } = draft;
  const simulation = 'observatory' in payload;
  const [reason, setReason] = useState<FeedbackReason>(simulation ? 'simulation' : feedback?.reason ?? 'clarify');
  const [section, setSection] = useState(feedback?.section ?? 0);
  const rows = 'steps' in payload ? payload.steps : payload.stopovers;
  const select = 'mt-1 block w-full min-w-0 rounded-xl border border-line bg-paper p-3 text-base';
  return <section className="space-y-3 rounded-xl bg-raised p-4">
    {feedback && <>
      <h3 className="font-semibold">{feedbackTarget(draft.kind, feedback.section)} · {feedbackLabels[feedback.reason]}</h3>
      {feedback.state === 'requested' ? <>
        <p>L’envoi est suspendu. Pour lancer la correction, collez cette demande dans Claude. Revenez ensuite ici et actualisez le brouillon.</p>
        {missingSource && <p>Le texte lu sur la photo n’est plus gardé. Il faudra redonner le document scolaire à Claude.</p>}
        <CopyValue label="Demande à coller dans Claude" value={`Dans Précepteur, retrouve la fiche ${draft.id}. Si la version ${draft.version} ou la demande a changé, attends mon avis. Sinon, ${missingSource ? 'redemande-moi le document scolaire, puis ' : ''}corrige ce passage, sans envoyer la fiche ni en créer une deuxième. Résume le changement et donne-moi le lien de relecture.`} />
      </> : <>
        <p>Vérifiez les changements liés à votre demande depuis la version {feedback.based_on_version} avant d’envoyer la fiche.</p>
        <ul className="list-disc ps-5">{feedback.changed_fields?.map(field => <li key={field}>{field}</li>)}</ul>
      </>}
      <details>
        <summary className="cursor-pointer">Annuler la demande</summary>
        <p className="my-2">Les changements déjà faits resteront. Si vous avez autorisé l’envoi sans relecture, Claude pourra de nouveau envoyer cette fiche.</p>
        <Button variant="secondary" disabled={disabled} onClick={e => submit({ action: 'cancel' }, e.currentTarget)}>Confirmer l’annulation</Button>
      </details>
    </>}
    {feedback?.state !== 'requested' && <details>
      <summary className="cursor-pointer font-semibold">{feedback ? 'Demander une autre modification' : 'Demander une modification'}</summary>
      <div className="mt-3 space-y-3">
        {simulation ? <p>{feedbackLabels.simulation}</p> : <>
          <label className="block">Passage à revoir
            <select className={select} disabled={disabled} value={section} onChange={e => setSection(Number(e.target.value))}>
              <option value={0}>{feedbackTarget(draft.kind)}</option>
              {rows.map((row, i) => <option key={i} value={i + 1}>
                {feedbackTarget(draft.kind, i + 1)} · {('title' in row ? row.title : row.instruction_short || row.instruction).slice(0, 60)}
              </option>)}
            </select>
          </label>
          <label className="block">Modification souhaitée
            <select className={select} disabled={disabled} value={reason} onChange={e => setReason(e.target.value as FeedbackReason)}>
              {Object.entries(feedbackLabels).filter(([key]) => key !== 'simulation').map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        </>}
        <p>Vos choix seront visibles par les assistants connectés. Vous devrez ensuite demander la correction dans Claude. Seul un parent pourra envoyer cette fiche.</p>
        <Button variant="secondary" aria-disabled={disabled || undefined} className="aria-disabled:opacity-60" onClick={e => !disabled && submit({ action: 'request', reason, ...(section && { section }) }, e.currentTarget)}>Enregistrer la demande</Button>
      </div>
    </details>}
  </section>;
}
