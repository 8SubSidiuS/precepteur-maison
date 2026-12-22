'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PRESENTATION_SECTIONS, renderJourneyPresentation, type JourneyPresentationSelection, type PresentationManifest, type PresentationSection } from '@/engines/presentation';
import type { JourneyDraft, ProjectRecord } from '@/stores/projects';
import { Button } from '@/ui/kit';
import { ExpressionField } from '@/ui/programming/ExpressionField';
import { errorMessage } from '@/shared/errorMessage';

type Props = {
  record: ProjectRecord;
  journey: JourneyDraft;
  onPatch: (patch: Partial<JourneyDraft>) => void;
  onExport: (selection: JourneyPresentationSelection) => void;
};
const EMPTY_SELECTION: JourneyPresentationSelection = { sections: [], versionIds: [], testIds: [], observationIds: [], contributionIds: [] };
type Preview = { ownerId: string; projectId: string; html: string; manifest: PresentationManifest };

export function JourneyPresentation({ record, journey, onPatch, onExport }: Props) {
  const shortcut = useRef<HTMLButtonElement>(null), closePreview = useRef<HTMLButtonElement>(null);
  const openedFromShortcut = useRef(false);
  const previewButton = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const selection = journey.presentationSelection ?? EMPTY_SELECTION;
  const visiblePreview = useMemo(() => {
    if (!preview || preview.ownerId !== record.ownerId || preview.projectId !== record.id) return null;
    try {
      const output = renderJourneyPresentation({ ...record, draft: { ...record.draft, journey } }, selection);
      return output.html === preview.html ? preview : null;
    } catch { return null; }
  }, [preview, record, journey, selection]);
  const patch = (value: Partial<JourneyDraft>) => { setPreview(null); setError(''); onPatch(value); };
  const toggle = <K extends Exclude<keyof JourneyPresentationSelection, 'includeCurrentRehearsal'>>(key: K, value: NonNullable<JourneyPresentationSelection[K]>[number]) => {
    const values: string[] = selection[key] ?? [];
    patch({ presentationSelection: { ...selection, [key]: values.includes(value) ? values.filter(item => item !== value) : [...values, value] } });
  };
  const selectSection = (id: PresentationSection) => toggle('sections', id);
  const selectedCount = Object.values(selection).reduce<number>((count, value) => count + (Array.isArray(value) ? value.length : Number(value)), 0);
  useLayoutEffect(() => {
    if (visiblePreview && openedFromShortcut.current) closePreview.current?.focus();
  }, [visiblePreview]);
  const showPreview = (chosen = selection) => {
    setError('');
    try {
      // Sections may still be an editable draft; selected versions remain immutable snapshots.
      const output = renderJourneyPresentation({ ...record, draft: { ...record.draft, journey } }, chosen);
      setPreview({ ownerId: record.ownerId, projectId: record.id, ...output });
    } catch (reason) {
      setPreview(null);
      setError(errorMessage(reason, 'Cette présentation n’est pas encore disponible.'));
    }
  };
  return <section className="space-y-5" aria-label="Préparer ma présentation">
    <div className="space-y-2"><h2 className="font-display text-2xl">Ce que je veux montrer</h2><p>Remplis les rubriques que tu veux. Tu peux aussi montrer un dessin et parler en même temps. Le fichier ne garde pas ta voix.</p></div>
    {journey.rehearsal && <Button ref={shortcut} onClick={() => {
      const chosen = { ...selection, includeCurrentRehearsal: true };
      openedFromShortcut.current = true;
      patch({ presentationSelection: chosen }); showPreview(chosen);
    }}>Montrer ma scène</Button>}
    <div className="grid gap-5 lg:grid-cols-2">{PRESENTATION_SECTIONS.map(section => <div key={section.id} className="space-y-3 rounded-card border border-line bg-surface p-4">
      <ExpressionField label={section.label} value={journey.presentation[section.id]} onChange={text => patch({ presentation: { ...journey.presentation, [section.id]: text } })} />
      <label className="tap flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-cap" checked={selection.sections.includes(section.id)} onChange={() => selectSection(section.id)} />Montrer « {section.label} »</label>
    </div>)}</div>

    <div className="space-y-4 rounded-card border-2 border-cap bg-raised p-5">
      <h3 className="font-display text-xl">Choisir ce que le fichier montre</h3>
      <p className="break-words">Le titre est toujours montré : <strong>{record.title}</strong>. Pour le reste, coche ce que tu veux montrer.</p>
      <p className="text-sm">Relis tes textes avant de donner le fichier à quelqu’un. Vérifie qu’il n’y a ni nom, ni adresse, ni autre information personnelle.</p>

      {(journey.rehearsal || record.versions.some(version => version.draft.journey?.rehearsal)) && <fieldset className="space-y-2 rounded-xl border border-line p-4">
        <legend className="font-semibold">Ma scène du spectacle</legend>
        <p>C’est la scène de « La régie du spectacle », dans l’onglet « Ma curiosité ». Le fichier montrera les moments joués, la flûte et les silences.</p>
        {journey.rehearsal && <label className="tap flex min-h-11 items-center gap-3"><input type="checkbox" checked={selection.includeCurrentRehearsal ?? false} onChange={e => patch({ presentationSelection: { ...selection, includeCurrentRehearsal: e.target.checked } })} />Montrer ma scène actuelle</label>}
        {record.versions.map((version, i) => version.draft.journey?.rehearsal && <label className="tap flex min-h-11 items-center gap-3" key={version.id}><input type="checkbox" checked={selection.rehearsalVersionIds?.includes(version.id) ?? false} onChange={() => toggle('rehearsalVersionIds', version.id)} />Montrer la scène de la version {i + 1}</label>)}
      </fieldset>}

      <details className="rounded-xl border border-line p-4"><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Mes versions ({selection.versionIds.length} choisie{selection.versionIds.length > 1 ? 's' : ''})</summary><div className="mt-3 space-y-3">
        <p className="text-sm">Le fichier montre seulement le texte et le dessin de ces versions. Ta curiosité, ton plan, tes notes et les avis de tes proches restent dans le carnet.</p>
        {record.versions.map((version, index) => <label key={version.id} className="tap flex min-h-11 items-start gap-3 break-words"><input className="mt-1.5 size-5 shrink-0 accent-cap" type="checkbox" checked={selection.versionIds.includes(version.id)} onChange={() => toggle('versionIds', version.id)} /><span>Montrer la version {index + 1}<span className="block text-sm text-ink-soft">{version.reason}</span></span></label>)}
      </div></details>

      <details className="rounded-xl border border-line p-4"><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Mes essais ({selection.testIds.length} choisi{selection.testIds.length > 1 ? 's' : ''})</summary><div className="mt-3 space-y-3">
        <p className="text-sm">Le fichier montre ce que tu avais prévu, ce que tu as observé et ton explication. Il précise que c’est toi qui racontes cet essai.</p>
        {!journey.tests.length && <p>Aucun essai gardé pour le moment.</p>}
        {journey.tests.map((test, index) => <label key={test.id} className="tap flex min-h-11 items-start gap-3 break-words"><input className="mt-1.5 size-5 shrink-0 accent-cap" type="checkbox" checked={selection.testIds.includes(test.id)} onChange={() => toggle('testIds', test.id)} /><span>Montrer l’essai {index + 1}<span className="block text-sm text-ink-soft">{test.observed}</span></span></label>)}
      </div></details>

      <details className="rounded-xl border border-line p-4"><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Mes explications ({selection.observationIds.length} choisie{selection.observationIds.length > 1 ? 's' : ''})</summary><div className="mt-3 space-y-3">
        <p className="text-sm">Le fichier montre ton explication et précise que ce n’est pas une note.</p>
        {!record.observations.length && <p>Aucune explication gardée pour le moment.</p>}
        {record.observations.map((observation, index) => <label key={observation.id} className="tap flex min-h-11 items-start gap-3 break-words"><input className="mt-1.5 size-5 shrink-0 accent-cap" type="checkbox" checked={selection.observationIds.includes(observation.id)} onChange={() => toggle('observationIds', observation.id)} /><span>Montrer l’explication {index + 1}<span className="block text-sm text-ink-soft">{observation.result.replace(/^Compréhension non évaluée\. /u, '')}</span></span></label>)}
      </div></details>

      <details className="rounded-xl border border-line p-4"><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Qui m’a aidé ({selection.contributionIds.length} choisie{selection.contributionIds.length > 1 ? 's' : ''})</summary><div className="mt-3 space-y-3">
        <p className="text-sm">Le fichier montre qui a aidé et ce que cette aide a apporté. On a le droit de recevoir de l’aide pour créer.</p>
        {!record.contributions.length && <p>Aucune aide notée pour le moment.</p>}
        {record.contributions.map((contribution, index) => <label key={contribution.id} className="tap flex min-h-11 items-start gap-3 break-words"><input className="mt-1.5 size-5 shrink-0 accent-cap" type="checkbox" checked={selection.contributionIds.includes(contribution.id)} onChange={() => toggle('contributionIds', contribution.id)} /><span>Montrer l’aide {index + 1}<span className="block text-sm text-ink-soft">{contribution.kind === 'child' ? 'Mon travail' : contribution.kind === 'adult' ? 'Un proche' : 'Une IA'} · {contribution.part} · {contribution.description}</span></span></label>)}
      </div></details>

      <p role="status">{selectedCount ? `${selectedCount} élément${selectedCount > 1 ? 's' : ''} choisi${selectedCount > 1 ? 's' : ''}, en plus du titre.` : 'Rien n’est coché : le fichier montrera seulement le titre.'}</p>
      <div className="flex flex-wrap gap-3"><Button ref={previewButton} onClick={() => { openedFromShortcut.current = false; showPreview(); }}>Voir ma présentation</Button><Button variant="primary" onClick={() => onExport(structuredClone(selection))}>Télécharger ma présentation</Button></div>
      {error && <p role="alert">{error}</p>}
      <p className="text-sm">Ta présentation s’ouvre sans compte et sans Internet. Pour reprendre ton travail sur un autre appareil, télécharge plutôt tout le carnet.</p>
      <p className="text-sm">Rien n’est publié sur Internet. Mais une fois le fichier donné à quelqu’un, tu ne peux plus le reprendre.</p>
    </div>

    {visiblePreview && <div className="space-y-3 rounded-card border border-line p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-display text-xl">Aperçu de ma présentation</h3>{openedFromShortcut.current && <Button onClick={() => onExport(structuredClone(selection))}>Télécharger cet aperçu</Button>}<Button ref={closePreview} size="sm" variant="ghost" onClick={() => { setPreview(null); (openedFromShortcut.current ? shortcut : previewButton).current?.focus(); }}>Fermer l’aperçu</Button></div>
      <p>Le titre et {visiblePreview.manifest.labels.length} élément{visiblePreview.manifest.labels.length > 1 ? 's' : ''} choisi{visiblePreview.manifest.labels.length > 1 ? 's' : ''} :</p>
      {visiblePreview.manifest.labels.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm">{visiblePreview.manifest.labels.map((label, index) => <li key={index}>{label}</li>)}</ul>}
      <iframe title="Aperçu de ma présentation" tabIndex={0} sandbox="" referrerPolicy="no-referrer" srcDoc={visiblePreview.html} className="h-[680px] w-full rounded-xl border border-line bg-white" />
    </div>}
  </section>;
}
