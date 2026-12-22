'use client';

/**
 * Sortie « version numérique » (aménagement PAP) : une bandelette imprimable de 16 cm
 * avec la marge du professeur, une trace du travail et un PDF conservé dans le cartable.
 */

import { ArrowRight, Check, Download, FolderCheck, Printer } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { buildPap16cmStripExport } from '@/engines/hardware-ergonomics/college-output-engine';
import { isHomeworkWithoutKnownSolution } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import { cartableRepository, CartableStorageError, type StoredPdfMetadata } from '@/stores/cartable';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useFocusOnMount } from '@/ui/bienvenue/keys';
import { Button, ButtonLink, Card, Eyebrow, Stamp, SubjectBadge, Toggle } from '@/ui/kit';
import { missionShortTitle } from '@/ui/missions';
import { cleanInstruction } from '@/ui/mission/text';
import { isHomeworkAnswer } from '@/shared/homeworkAnswer';
import { familyOnly } from '@/ui/mission/review';
import { answerVersion } from '@/ui/moi/CopyStatus';
import { downloadPdfBytes } from '@/ui/moi/pdf-files';
import { autonomyLevelLabel, localTodayIso } from '../text';
import { homeworkDocuments } from './homeworkDocuments';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { SubmissionPanel } from './SubmissionPanel';
import { PapStrip } from './PapStrip';

export function DigitalMode({
  mission,
  workedMinutes,
  onDone,
  onChangeMode,
}: {
  mission: SlicedHomeworkMission;
  /** Minutes passées sur cette mission pendant cette visite ; absent ou `null` : on ne les connaît pas. */
  workedMinutes?: number | null;
  onDone: () => void;
  onChangeMode: () => void;
}) {
  const childName = useProfileStore((s) => s.childName);
  const completedSteps = usePrecepteurStore((s) => s.completedStepsMap[mission.missionId]);
  const draftTraces = usePrecepteurStore((s) => s.childDraftTracesMap[mission.missionId]);
  const [consent, setConsent] = useState<string>();
  const tier = usePrecepteurStore((s) => s.activeAutonomyTier);
  const ownerId = useFamilyStore((s) => s.activeProfileId);

  // Un devoir saisi : le Précepteur n'en connaît pas la solution (pas de « réponse validée », pas d'amorce).
  const own = isHomeworkWithoutKnownSolution(mission) || mission.steps.some(s => s.stepKind === 'plan_question' && isHomeworkAnswer(s));
  const [filed, setFiled] = useState<{ entry: StoredPdfMetadata; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fallback, setFallback] = useState<{ bytes: Uint8Array; filename: string; key: string } | null>(null);
  const generation = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const unsubscribe = useFamilyStore.subscribe((next, previous) => {
      if (next.activeProfileId !== previous.activeProfileId) {
        generation.current++;
        setConsent(undefined); setBusy(false); setFiled(null); setError(null); setFallback(null);
      }
    });
    return () => { mounted.current = false; generation.current++; unsubscribe(); };
  }, []);
  const titleRef = useFocusOnMount<HTMLHeadingElement>();

  const strip = useMemo(
    () =>
      buildPap16cmStripExport({
        mission,
        learnerName: childName,
        // Durée inconnue : 0, et le certificat n'en parle pas (jamais une durée inventée sur la feuille du professeur).
        effectiveDurationMinutes: workedMinutes && workedMinutes > 0 ? workedMinutes : 0,
        assistanceLevelLabel: autonomyLevelLabel(tier, own),
        customStepLines: completedSteps,
        customChildDraftTraces: draftTraces,
        dateIso: localTodayIso(),
      }),
    [mission, childName, workedMinutes, tier, own, completedSteps, draftTraces]
  );

  const reviews = usePrecepteurStore(s=>s.answerReviews);
  const drafts = useToolDraftStore(s=>s.drafts);
  const version = answerVersion(mission,completedSteps,reviews,drafts);
  const manual = familyOnly(mission,reviews);
  const pending = version.startsWith('draft-');
  const documents = useMemo(() => homeworkDocuments(mission,drafts), [mission,drafts]);
  const attachments = documents.filter(doc => doc.separate);
  const statement = [mission.rawStatementText, ...mission.steps.filter(isHomeworkAnswer)
    .map(step => ({ stepNumber: step.stepNumber, question: cleanInstruction(step.planAHighEnergy.instructionLine) }))
    .filter(step => !mission.rawStatementText.toLowerCase().includes(step.question.toLowerCase()) &&
      !new RegExp('(?:^|\\s)' + step.stepNumber + '\\)\\s+\\S', 'u').test(mission.rawStatementText))
    .map(step => step.stepNumber + ') ' + step.question)].join('\n');
  const snapshotKey = JSON.stringify([ownerId, version, mission.missionId, statement, strip]);
  const includeDraft = consent === snapshotKey;
  const suffix = (pending ? '_brouillon' : '') + (attachments.length ? '_pieces_jointes' : '') + (includeDraft ? '_avec_traces' : '');
  const filename = strip.normalizedFileName.replace(/\.pdf$/i, suffix + '.pdf');
  const saved = filed?.key === snapshotKey ? filed.entry : null;
  const downloadable = fallback?.key === snapshotKey ? fallback : null;
  const savedWithTraces = saved && /_avec_traces\.pdf$/i.test(saved.filename);

  const file = async () => {
    if (!ownerId || busy) return;
    const request = ++generation.current;
    const current = () => mounted.current && request === generation.current && useFamilyStore.getState().activeProfileId === ownerId;
    setConsent(undefined);
    setBusy(true); setError(null); setFallback(null);
    try {
      // Chargement à la demande : aucun générateur PDF sur le chemin de résolution du devoir.
      const { generateHomeworkPdf } = await import('@/engines/hardware-ergonomics/college-pdf');
      const bytes = await generateHomeworkPdf(strip, includeDraft, undefined, {
        documents, title: missionShortTitle(mission), statement, verified: !own && !pending && !manual, pending,
      });
      if (!current()) return;
      setFallback({ bytes, filename, key: snapshotKey });
      const entry = await cartableRepository.savePdf({
        ownerId, missionId: mission.missionId, title: missionShortTitle(mission),
        filename, answerVersion: version, subjectBridgeColor: mission.subjectBridgeColor, bytes,
      });
      if (current()) { setFiled({ entry, key: snapshotKey }); setFallback(null); }
    } catch (failure) {
      if (current()) setError(failure instanceof CartableStorageError || (failure instanceof Error && failure.name === 'HomeworkPdfError')
        ? failure.message
        : 'Le PDF n’a pas pu être rangé dans le cartable. Tu peux réessayer, ou imprimer ta bandelette.');
    } finally {
      if (current()) setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <Eyebrow>Imprimer ou garder un PDF</Eyebrow>
        <h2 ref={titleRef} tabIndex={-1} className="text-[1.7rem] text-ink outline-none sm:text-[1.9rem]">
          {pending ? 'Ton brouillon, à relire avec un adulte' : attachments.length ? 'Ta copie a des pièces à joindre' : manual ? 'Copie relue en famille' : 'Ta bandelette est prête'}
        </h2>
        <p className="reading text-ink-soft">Le PDF contient l’énoncé et tes réponses. Tu peux le garder dans ton cartable ou imprimer la bandelette pour ton cahier.</p>
        <p className="text-sm text-ink-soft">Dans ton cartable, le PDF reste seulement sur cet appareil. Télécharge-le aussi pour en garder une autre copie.</p>
      </header>

      <Card tone="plain" className="space-y-3">
        <Toggle
          checked={includeDraft}
          onChange={() => { setFiled(null); setFallback(null); setConsent(includeDraft ? undefined : snapshotKey); }}
          disabled={busy}
          label="Ajouter mes essais au PDF"
          description="Pour ce fichier seulement. Ton professeur verra aussi tes essais et les vérifications."
        />
      </Card>

      <SubmissionPanel mission={mission} />
      {attachments.length > 0 && <aside className="rounded-card bg-cap-soft p-4">
        <p className="font-semibold">À joindre séparément au PDF</p>
        <ul>{attachments.map((doc, index) => <li key={index}>{doc.title}</li>)}</ul>
      </aside>}
      <PapStrip statement={statement} documents={documents} strip={strip} includeDraft={includeDraft} verified={!own && !pending && !manual} pending={pending} />

      {error ? <Card tone="plain" className="space-y-3"><p role="alert">{error}</p>{downloadable && /_avec_traces\.pdf$/i.test(downloadable.filename) && <p>Ce téléchargement contient aussi tes essais.</p>}{downloadable ? <Button variant="secondary" icon={<Download />} onClick={() => downloadPdfBytes(downloadable.bytes, downloadable.filename)}>Télécharger le PDF sans le ranger</Button> : null}</Card> : null}

      {saved ? (
        <Card tone="kelp" className="flex flex-wrap items-center gap-4" role="status">
          <Stamp label="PDF enregistré" sublabel="cartable" tone="kelp" />
          <div className="min-w-0 space-y-1">
            <p className="font-semibold text-ink">
              PDF conservé dans ton cartable, au rayon <SubjectBadge subject={mission.subjectBridgeColor} />
            </p>
            <p className="break-all font-mono text-[0.85rem] text-ink">{saved.filename}</p>
            {savedWithTraces && <p>Ce fichier contient tes essais. Tu peux aussi garder un PDF sans tes essais.</p>}
            <ButtonLink href={`/moi/cartable/${encodeURIComponent(saved.id)}`} variant="secondary">Ouvrir mon PDF</ButtonLink>
          </div>
        </Card>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" onClick={onChangeMode} disabled={busy}>
            Choisir une autre façon
          </Button>
          <Button variant="secondary" icon={<Printer />} onClick={() => { window.print(); setConsent(undefined); }}>
            {pending ? 'Imprimer le brouillon' : 'Imprimer la bandelette'}
          </Button>
        </div>
        {savedWithTraces && <Button variant="secondary" onClick={onDone}>Je continue</Button>}
        {saved && !savedWithTraces ? (
          <Button variant="primary" size="xl" icon={<Check />} sound="step" onClick={onDone} autoFocus className="max-sm:px-5">
            Je continue
          </Button>
        ) : (
          <Button variant="primary" size="xl" icon={<FolderCheck />} iconRight={<ArrowRight />} onClick={file} disabled={busy || !ownerId} className="max-sm:px-5">
            {busy ? 'Enregistrement du PDF…' : pending ? 'Garder le brouillon dans mon cartable' : 'Garder le PDF dans mon cartable'}
          </Button>
        )}
      </div>
    </div>
  );
}
