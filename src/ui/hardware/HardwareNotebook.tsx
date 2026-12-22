'use client';
import { simulateHardware } from '@/engines/hardware';
import type { HardwareDraft, HardwareTransferInput } from '@/stores/projects';
import { Button } from '@/ui/kit';
import { CONTROL } from '@/ui/programming/BlockEditor';
import { LedMatrix } from './LedMatrix';

export const TRANSFER_DETAILS: { value: HardwareTransferInput['detail']; label: string; outcome: HardwareTransferInput['outcome'] }[] = [
  { value: 'other', label: 'Je ne sais pas encore', outcome: 'reported-unknown' },
  { value: 'absent', label: 'Aucune carte trouvée', outcome: 'reported-failure' },
  { value: 'permission-requested', label: 'Le navigateur demande une autorisation', outcome: 'reported-unknown' },
  { value: 'permission-denied', label: 'Autorisation refusée ou choix annulé', outcome: 'reported-failure' },
  { value: 'recognized', label: 'MakeCode reconnaît la carte', outcome: 'reported-unknown' },
  { value: 'transferring', label: 'MakeCode envoie le programme', outcome: 'reported-unknown' },
  { value: 'disconnected', label: 'Câble débranché ou connexion perdue', outcome: 'reported-failure' },
  { value: 'unsupported-firmware', label: 'MakeCode demande de mettre la carte à jour', outcome: 'reported-failure' },
  { value: 'unknown-board', label: 'Carte inconnue ou autre modèle', outcome: 'reported-failure' },
  { value: 'transferred', label: 'MakeCode dit que l’envoi est terminé', outcome: 'reported-success' },
  { value: 'observed', label: 'J’ai observé le programme sur la carte', outcome: 'reported-success' },
];
const allumees = (pattern: string) => {
  const nombre = [...pattern].filter(b => b === '1').length;
  return `${nombre || 'aucune'} lumière${nombre > 1 ? 's' : ''} allumée${nombre > 1 ? 's' : ''}`;
};
export const emptyTransfer = (): HardwareTransferInput => ({ outcome: 'reported-unknown', detail: 'other', note: '', config: { os: '', browser: '', firmware: '', makecodeVersion: '' }, author: 'child' });

export function HardwareNotebook({ hardware, prediction, explanation, onPatch, onExplanation, onSaveMeasurement, onSaveTransfer }: {
  hardware: HardwareDraft; prediction: string; explanation: string;
  onPatch: (patch: Partial<HardwareDraft>) => void; onExplanation: (text: string) => void;
  onSaveMeasurement: () => void; onSaveTransfer: (report: HardwareTransferInput) => void;
}) {
  const form = hardware.pendingMeasurement ?? { readingText: '', observedPattern: null };
  const button = hardware.program.mode === 'button' ? hardware.program.button : null;
  const observedButton = form.observedButton?.button === button ? form.observedButton : undefined;
  const transfer = hardware.pendingTransfer ?? emptyTransfer();
  return <div className="space-y-4">
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <section className="space-y-3 rounded-card border border-line p-4"><h2 className="font-display text-xl">Ma carte et MakeCode</h2>
        <p className="text-sm text-ink-soft">Regarde ce qu’indique MakeCode et note ici ce qui s’est passé.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-sm">Ce qui s’est passé<select className={CONTROL} value={transfer.detail} onChange={e => {
            const detail = TRANSFER_DETAILS.find(item => item.value === e.target.value)!;
            onPatch({ pendingTransfer: { ...transfer, detail: detail.value, outcome: detail.outcome } });
          }}>{TRANSFER_DETAILS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <label className="block text-sm">Qui l’a vu ?<select className={CONTROL} value={transfer.author} onChange={e => onPatch({ pendingTransfer: { ...transfer, author: e.target.value as 'child' | 'adult' } })}><option value="child">Moi</option><option value="adult">Un adulte avec moi</option></select></label>
        </div>
        <details className="rounded-lg border border-line/70 px-3 py-1 text-sm"><summary className="tap flex min-h-11 cursor-pointer items-center font-medium">Pour l’adulte : noter l’ordinateur et les versions</summary><div className="mt-2 grid grid-cols-1 gap-3 pb-2 md:grid-cols-2">{([{ key: 'os', label: 'Ordinateur (par exemple Windows 11)' }, { key: 'browser', label: 'Navigateur et version' }, { key: 'firmware', label: 'Version du logiciel de la carte (dans son fichier DETAILS.TXT)' }, { key: 'makecodeVersion', label: 'Version de MakeCode (menu « À propos »)' }] as const).map(({ key, label }) => <label key={key}>{label}<input className={CONTROL} maxLength={200} value={transfer.config[key]} onChange={e => onPatch({ pendingTransfer: { ...transfer, config: { ...transfer.config, [key]: e.target.value } } })} /></label>)}</div><p className="pb-2 text-xs text-ink-soft">Notez seulement les versions, sans numéro de série ni nom d’enfant. L’envoi direct depuis le navigateur marche avec une carte V2 dont le logiciel est en version 0255 ou plus récente.</p></details>
        <label className="block text-sm">Autre chose à noter sur la connexion<textarea className={CONTROL} rows={2} maxLength={1500} value={transfer.note} onChange={e => onPatch({ pendingTransfer: { ...transfer, note: e.target.value } })} /></label>
        <Button onClick={() => onSaveTransfer(transfer)}>Garder cette note</Button>
        <p className="text-xs text-ink-soft">« L’envoi est terminé » ne suffit pas. Regarde aussi si le dessin s’allume sur la carte.</p>
      </section>
      <section className="space-y-3 rounded-card border border-line bg-surface p-4"><h2 className="font-display text-xl">Mon observation sur la carte</h2>
        <p className="text-sm text-ink-soft">Fais le même essai sur ta vraie carte micro:bit, puis note ce qui s’allume vraiment.</p>
        <p className="text-xs font-medium text-ink">Ce que je pensais voir : {prediction || 'rien de noté'}</p>
        {hardware.program.mode === 'light-threshold' && <><label className="block text-sm">Lumière mesurée, de 0 à 255<input className={CONTROL} type="text" inputMode="decimal" maxLength={40} placeholder="Laisse vide si tu n’as pas de mesure" value={form.readingText} onChange={e => onPatch({ pendingMeasurement: { ...form, readingText: e.target.value } })} /></label><p className="text-xs text-ink-soft">Dans MakeCode, regarde le nombre à côté de « lumiere » (0 = nuit noire, 255 = plein soleil).</p></>}
        {button && <label className="block text-sm">Bouton {button} sur la carte pendant l’observation
          <select className={CONTROL} value={observedButton ? String(observedButton.pressed) : ''} onChange={e => onPatch({
            pendingMeasurement: { ...form, observedButton: e.target.value === '' ? undefined : { button, pressed: e.target.value === 'true' } },
          })}>
            <option value="">Je ne sais pas</option><option value="true">Appuyé</option><option value="false">Relâché</option>
          </select>
        </label>}
        {form.observedPattern === null ? <Button size="sm" onClick={() => onPatch({ pendingMeasurement: { ...form, observedPattern: '0'.repeat(25) } })}>Copier le dessin que je vois</Button> : <><LedMatrix label="Dessin observé sur la carte" pattern={form.observedPattern} onChange={observedPattern => onPatch({ pendingMeasurement: { ...form, observedPattern } })} /><Button variant="ghost" size="sm" onClick={() => onPatch({ pendingMeasurement: { ...form, observedPattern: null } })}>Finalement, je ne copie pas le dessin</Button></>}
        <label className="block text-sm">Ce qui est pareil, ce qui est différent, ou ce que je veux vérifier<textarea className={CONTROL} rows={2} maxLength={2000} value={explanation} onChange={e => onExplanation(e.target.value)} /></label>
        <Button onClick={onSaveMeasurement}>Garder mon observation</Button>
        {hardware.program.mode === 'light-threshold' && <p className="text-xs text-ink-soft">Si tu laisses la case vide, le carnet écrira « pas de mesure ».</p>}
      </section>
    </div>
    <section className="space-y-3"><h2 className="font-display text-xl">Mes essais gardés</h2>
      {!hardware.simulations.length && !hardware.measurements.length && !hardware.transferReports.length && <p>Tu n’as pas encore gardé d’essai.</p>}
      <ul className="space-y-2">{hardware.simulations.map((trial, index) => <li key={trial.id} className="rounded-xl border border-line p-3 text-sm"><p>Simulation {index + 1} {trial.provenance === 'external-history' && ' · vient d’un fichier'}</p><p>Ce que je pensais voir : {trial.prediction || 'rien de noté'}</p><p>Résultat : {allumees(trial.result.pattern)}{trial.result.condition === null ? '.' : ` ; c’est le ${trial.result.condition ? '1er' : '2e'} dessin.`}</p></li>)}</ul>
      <ul className="space-y-2">{hardware.transferReports.map(report => <li key={report.id} className="rounded-xl border border-line p-3 text-sm"><p>Carte et MakeCode{report.provenance === 'external-history' ? ' · vient d’un fichier' : ''} : {TRANSFER_DETAILS.find(item => item.value === report.detail)?.label}</p><p>Vu par {report.author === 'child' ? 'moi' : report.author === 'adult' ? 'un adulte' : 'l’auteur du fichier'}. {report.note}</p><p>Ordinateur et versions : {Object.values(report.config).filter(Boolean).join(' · ') || 'rien de noté'}</p></li>)}</ul>
      <ul className="space-y-2">{hardware.measurements.map((measurement, index) => {
        const { programSnapshot: program, observedButton } = measurement;
        const inputs = { ...measurement.inputsSnapshot };
        if (program.mode === 'button' && observedButton) inputs[program.button === 'A' ? 'buttonA' : 'buttonB'] = observedButton.pressed;
        if (program.mode === 'light-threshold') inputs.light = measurement.readingStatus === 'valid' ? measurement.reading : null;
        const simulated = program.mode === 'button' && !observedButton ? null : simulateHardware(program, inputs);
        const comparable = measurement.observedPattern !== null && simulated?.valid;
        return <li key={measurement.id} className="space-y-2 rounded-xl border border-line p-3 text-sm"><p>Observation {index + 1}{measurement.provenance === 'external-history' ? ' · vient d’un fichier' : ''}</p>
          <p>Programme de cet essai : {measurement.programSnapshot.mode === 'display' ? 'affichage fixe' : measurement.programSnapshot.mode === 'button' ? `bouton ${measurement.programSnapshot.button}${observedButton ? observedButton.pressed ? ' appuyé' : ' relâché' : ' (appuyé ou relâché : pas noté)'}` : `lumière dès ${measurement.programSnapshot.threshold}`}.</p>
          {measurement.programSnapshot.mode === 'light-threshold' && <p>Lumière mesurée : {measurement.readingStatus === 'missing' ? 'pas de mesure' : measurement.readingStatus === 'valid' ? `${measurement.reading} sur 255` : `${String(measurement.reading).replace('.', ',')}. À vérifier : il faut un nombre entier de 0 à 255`}.</p>}
          <p>{measurement.observedPattern === null ? 'Dessin non copié.' : `Sur la carte : ${allumees(measurement.observedPattern)}.`}</p>
          <p>{comparable ? measurement.observedPattern === simulated.value.pattern ? 'La carte et la simulation donnent le même dessin.' : 'La carte et la simulation donnent deux dessins différents.' : program.mode === 'button' && !observedButton ? 'Pour comparer les dessins, il faut dire si le bouton était appuyé ou relâché.' : 'Pour comparer avec la simulation, il faut aussi le dessin vu sur la carte et, si besoin, la mesure de lumière.'}</p>
          {(measurement.observedPattern !== null || simulated?.valid) && <details><summary className="tap flex min-h-11 cursor-pointer items-center font-medium">Voir les dessins de cet essai</summary><div className="mt-3 flex flex-wrap gap-4">{measurement.observedPattern !== null && <LedMatrix label="Dessin vu sur la carte" pattern={measurement.observedPattern} />}{simulated?.valid && <LedMatrix label="Dessin de la simulation" pattern={simulated.value.pattern} />}</div></details>}
          <p>Ce que je pensais voir : {measurement.prediction || 'rien de noté'}</p><p>{measurement.explanation}</p><p className="text-ink-soft">Cette comparaison n’est pas une note.</p></li>;
      })}</ul>
    </section>
  </div>;
}
