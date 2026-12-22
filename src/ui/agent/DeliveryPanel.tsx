import { useId, useState } from 'react';
import { Button } from '@/ui/kit';
import type { DeliveryReport } from '@/server/agent/delivery-report';
import type { Draft } from '@/server/agent/storage';
import { errorMessage } from '@/shared/errorMessage';

const headings: Record<string, string> = {
  scheduled: 'Pas encore visible par l’enfant',
  unavailable: 'Fiche indisponible',
  received: 'Réception confirmée sur au moins un appareil',
  unconfirmed: 'Réception non confirmée',
  withdrawal_pending: 'Retrait en attente de confirmation',
  withdrawal_confirmed: 'Retrait confirmé sur au moins un appareil',
  kept_started: 'Gardé sur un appareil, car déjà commencé',
};
const voices = { reading: 'Lecture', dialogue: 'Dialogue', pronunciation: 'Prononciation' };
const languages = new Intl.DisplayNames(['fr'], { type: 'language' });

/** The parent expressly opens this check. Listing cards never scans the voice cache. */
export function DeliveryPanel({ draft, disabled, transport }: {
  draft: Pick<Draft, 'child' | 'id' | 'version' | 'status'>;
  disabled: boolean;
  transport: (path: string) => Promise<unknown>;
}) {
  const panel = useId();
  const [report, setReport] = useState<DeliveryReport>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function check() {
    if (busy || disabled) return;
    setBusy(true);
    setError('');
    setReport(undefined);
    try {
      const query = new URLSearchParams({ child: draft.child, draft_id: draft.id, version: String(draft.version) });
      const result = await transport('delivery-report?' + query) as DeliveryReport;
      if (result.child !== draft.child || result.draft_id !== draft.id || result.version !== draft.version ||
          (draft.status === 'retracted') !== ['kept_started', 'withdrawal_pending', 'withdrawal_confirmed'].includes(result.status)) {
        throw new Error('Cette fiche a changé. Actualisez la page avant de continuer.');
      }
      setReport(result);
    } catch (e) {
      setError(errorMessage(e, 'La vérification n’a pas marché. Vérifiez votre connexion à Internet, puis réessayez.'));
    } finally { setBusy(false); }
  }
  return <section className="space-y-3">
    <Button variant="secondary" disabled={disabled || busy} aria-controls={panel} onClick={() => void check()}>
      {busy ? 'Vérification…' : report ? 'Vérifier à nouveau' : draft.status === 'retracted' ? 'Vérifier le retrait' : 'Vérifier la réception et les voix'}
    </Button>
    <div id={panel} aria-live="polite">
      {error && <p role="alert">{error}</p>}
      {report && <div className="space-y-3 rounded-xl bg-raised p-4">
        <h3 className="font-semibold">{headings[report.status]}</h3>
        {report.latest_receipt_at && <p className="text-sm text-ink-soft">Dernière réponse d’un appareil le {new Date(report.latest_receipt_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}.</p>}
        <p>{report.in_app?.instruction ?? report.next_action}</p>
        {report.status === 'unconfirmed' && <p className="text-sm text-ink-soft">L’enfant a peut-être déjà la fiche : s’il se connecte avec son compte, aucun appareil ne confirme la réception. Regardez dans sa liste en ligne avant de renvoyer la fiche.</p>}
        {report.status === 'received' && report.notice && <p className="text-sm text-ink-soft">{report.notice}</p>}
        {'shared_state_available' in report && report.shared_state_available === false && <p className="text-sm text-ink-soft">À confirmer : l’appareil de l’enfant n’a pas encore envoyé sa liste de leçons.</p>}
        {report.audio && <div className="space-y-2 border-t border-line pt-3">
          <h4 className="font-semibold">Lecture à voix haute</h4>
          <p>{report.audio.summary}</p>
          {!!report.audio.groups.length && <details>
            <summary className="cursor-pointer font-semibold">Détail par langue</summary>
            <ul className="mt-2 space-y-1">
              {report.audio.groups.map(row => <li key={row.kind + row.language}>
                {voices[row.kind]} · {languages.of(row.language.split('-')[0])} · {row.ready} sur {row.total}
              </li>)}
            </ul>
          </details>}
          {report.audio.next_action && <p>{report.audio.next_action}</p>}
        </div>}
        <p className="text-sm text-ink-soft">Vérifié le {new Date(report.as_of).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · version {report.version}</p>
      </div>}
    </div>
  </section>;
}
