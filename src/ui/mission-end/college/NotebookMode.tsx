'use client';

/**
 * Sortie « cahier » : l'enfant recopie quelques lignes à la main, 3 mots à la fois.
 * Barre Espace = groupe suivant, Retour arrière ou ← = groupe précédent, Entrée = « C'est recopié » une fois
 * tout recopié. Les raccourcis ne sont écoutés que dans ce mode et jamais pendant une saisie ou une fenêtre ouverte.
 */

import { SubmissionPanel } from './SubmissionPanel';
import { missingWork } from '@/ui/mission/submission';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { isHomeworkAnswer } from '@/shared/homeworkAnswer';
import { ArrowLeft, Check, Headphones, Lightbulb, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { buildMinimalCopyNotebookGuide, presetNotebookSpeech } from '@/engines/hardware-ergonomics/college-output-engine';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { awaitingReview } from '@/stores/missionContinuity';
import { hasLocalVoice } from '@/ui/lib/voicePlayer';
import { whenAudioManifestReady } from '@/ui/lib/audioClips';
import { useByAge } from '@/ui/age';
import { useEnterKey, useFocusOnMount } from '@/ui/bienvenue/keys';
import { Button, Card, Chip, Eyebrow, Meter, Stamp } from '@/ui/kit';
import { canSpeak, speak, stopSpeaking } from '@/ui/lib/speech';
import { isModalOpen, isTypingTarget, releaseFocusAfterPointer } from '../shared';
import { plural, spellingHintOf } from '../text';
import { HandsDiagram } from './HandsDiagram';
import { useNotebookPlace } from './useNotebookPlace';
import { SeyesPage } from './SeyesPage';

export function NotebookMode({
  mission,
  onDone,
  onChangeMode,
}: {
  mission: SlicedHomeworkMission;
  onDone: () => void;
  onChangeMode: () => void;
}) {
  const byAge = useByAge();
  const spanWords = byAge({ explorateur: 3, aventurier: 3, pilote: 4 });
  const completedSteps = usePrecepteurStore((s) => s.completedStepsMap[mission.missionId]);
  const rawCursor = usePrecepteurStore((s) => s.visualSpanCursorIndex);
  const advance = usePrecepteurStore((s) => s.advanceVisualSpanCursor);
  const retreat = usePrecepteurStore((s) => s.retreatVisualSpanCursor);
  const reset = usePrecepteurStore((s) => s.resetVisualSpanCursor);
  const setCursor = usePrecepteurStore((s) => s.setVisualSpanCursorIndex);

  const missing = useToolDraftStore(s=>missingWork(mission,s.drafts));
  const reviews = usePrecepteurStore(s=>s.answerReviews);
  const pending = awaitingReview(reviews,mission.missionId);
  const guide = useMemo(() => {
    const steps = mission.steps.filter(s=> {
      const review = reviews[mission.missionId]?.[s.stepNumber];
      return !review || !!review.checkedLine;
    });
    return buildMinimalCopyNotebookGuide({...mission,steps},completedSteps,spanWords);
  },[mission,completedSteps,spanWords,reviews]);
  const changedAt = useNotebookPlace(mission.missionId, guide);
  const total = guide.allFlatChunks.length;
  const cursor = Number.isFinite(rawCursor) ? Math.max(0, Math.min(total, Math.round(rawCursor))) : 0;
  const active = guide.allFlatChunks[cursor] ?? null;
  const allCopied = cursor >= total;
  const answerCount = mission.steps.filter(s=>isHomeworkAnswer(s) && !pending.some(([n])=>Number(n) === s.stepNumber)).length;
  const hint = active ? spellingHintOf(active.wordsText, active.ttsPhoneticHint) : null;

  const [dictating, setDictating] = useState(false);
  const [manifestChecked,setManifestChecked] = useState(false);
  const [unavailable,setUnavailable] = useState<number>();
  const [speechAvailable, setSpeechAvailable] = useState(false);
  useEffect(() => {
    let alive = true;
    setSpeechAvailable(canSpeak());
    void whenAudioManifestReady().then(()=>{if(alive) setManifestChecked(true)});
    return () => { alive=false; stopSpeaking(); };
  }, []);

  // Dictée auto-rythmée : à chaque groupe éclairé, on lit les mots (et l'indice d'orthographe).
  const activeIndex = active?.chunkIndex;
  const presetSpeech = useMemo(
    () => presetNotebookSpeech(mission.missionId, spanWords),
    [mission.missionId, spanWords]
  );
  // Seules les séquences du catalogue intégré sont dictées, jamais une réponse libre.
  const preset = active && presetSpeech.get(active.ttsPhoneticHint);
  const activeHint = preset && hasLocalVoice(preset,'fr-FR') ? preset : null;
  useEffect(() => {
    if (!dictating || !activeHint) {
      stopSpeaking();
      if (dictating) setDictating(false);
      return;
    }
    const fail = () => { setDictating(false); setUnavailable(activeIndex); };
    if (!speak(activeHint, { rate: 0.88, localOnly:true, onError:fail })) fail();
  }, [dictating, activeIndex, activeHint]);

  // Le focus arrive sur le titre : Espace et Entrée marchent tout de suite, sans cliquer. Il ne va PAS sur « C'est
  // recopié » : la barre Espace, tenue pour avancer, finirait alors la recopie à la place d'un groupe de mots.
  const titleRef = useFocusOnMount<HTMLHeadingElement>();
  // Espace avance déjà ; quand il n'y a plus de groupe, Entrée prend le relais et termine.
  useEnterKey(onDone, allCopied && !pending.length);

  // Clavier : écouteur global, seulement dans ce mode.
  const advanceNow = useCallback(() => advance(total), [advance, total]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target) || isModalOpen()) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('a, button, summary, [role="button"], [role="switch"]')) return;
      if (event.code === 'Space' || event.code === 'ArrowRight') {
        event.preventDefault();
        advanceNow();
      } else if (event.code === 'ArrowLeft' || event.code === 'Backspace') {
        event.preventDefault();
        retreat();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [advanceNow, retreat]);

  if (pending.length && !answerCount) return <Card tone="plain" className="space-y-3">
    <h2 tabIndex={-1} ref={titleRef}>Ta copie attend la relecture</h2>
    <p>Tu retrouveras ici les lignes à recopier après les avoir relues avec un adulte.</p>
    <Button variant="secondary" onClick={onChangeMode}>Revenir au devoir</Button>
  </Card>;
  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <Eyebrow>Recopier sur mon cahier</Eyebrow>
        <h2 ref={titleRef} tabIndex={-1} className="text-[1.7rem] text-ink outline-none sm:text-[1.9rem]">
          {plural(answerCount, 'réponse')} à recopier, à ton rythme
        </h2>
        <p className="text-ink-soft">
          {byAge({
            explorateur: 'Tu recopies 3 mots, tu appuies sur Espace.',
            aventurier: `Tu recopies ${spanWords} mots, puis tu appuies sur Espace pour passer aux suivants.`,
            pilote: `Recopie par groupes de ${spanWords} mots. Espace = groupe suivant.`,
          })}
        </p>
      </header>

      <SubmissionPanel mission={mission} />
      {pending.length > 0 && <p className="rounded-btn bg-cap-soft p-3">À recopier plus tard, après relecture · {pending.map(([n])=>'étape '+n).join(', ')}</p>}
      {changedAt !== null && <div role="status" className="rounded-card bg-kelp-soft p-3">
        Ta réponse a changé. Vérifie le groupe {changedAt + 1} avant de continuer.
        {cursor !== changedAt && <Button variant="ghost" size="sm" onClick={() => setCursor(changedAt)}>Voir la modification</Button>}
      </div>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_15rem]">
        <Card tone="wax" className="space-y-4 p-5">
          {active ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Chip tone="plain">
                  Groupe {cursor + 1} sur {total}
                </Chip>
                <Meter value={cursor} max={total} tone="kelp" label="Avancement du recopiage" className="max-w-40" />
              </div>
              {cursor > 0 && guide.allFlatChunks[cursor - 1]?.lineIndex !== active.lineIndex &&
                  <span className="block font-sans text-sm font-medium text-ink-soft">{active.lineIndex - guide.allFlatChunks[cursor - 1].lineIndex > 1 ? 'Saute une ligne' : 'À la ligne'}</span>}
              <p aria-live="polite" className="font-display text-[2.15rem] leading-tight text-ink">
                {active.wordsText}
              </p>
              {hint ? (
                <p className="flex items-start gap-2 rounded-btn bg-raised px-3 py-2 text-[0.95rem] text-ink">
                  <Lightbulb className="mt-0.5 size-4 shrink-0 text-hint" aria-hidden="true" />
                  <span>
                    <strong className="font-semibold">Pour bien l’écrire :</strong> {hint}
                  </span>
                </p>
              ) : null}
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              <Stamp label="Recopié" sublabel={pending.length ? "lignes prêtes" : "chaque ligne"} tone="kelp" />
              <p className="reading text-[1.1rem] text-ink">{pending.length ? 'Tu as recopié les lignes prêtes. Les autres attendent la relecture.' : 'Tout est recopié. Relis ta page, puis dis-le-moi.'}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="secondary"
              size="lg"
              hint="Espace"
              disabled={allCopied}
              onClick={(event) => {
                advanceNow();
                releaseFocusAfterPointer(event);
              }}
            >
              Groupe suivant
            </Button>
            <Button
              variant="ghost"
              icon={<ArrowLeft />}
              disabled={cursor === 0}
              onClick={(event) => {
                retreat();
                releaseFocusAfterPointer(event);
              }}
            >
              Reculer
            </Button>
            {speechAvailable && activeHint ? (
              <Button
                variant={dictating ? 'soft' : 'ghost'}
                icon={<Headphones />}
                onClick={(event) => {
                  setUnavailable(undefined);
                  setDictating((on) => !on);
                  releaseFocusAfterPointer(event);
                }}
              >
                {dictating ? 'Arrêter la dictée' : `Dicte-moi mes ${spanWords} mots`}
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              icon={<RotateCcw />}
              onClick={(event) => {
                reset();
                releaseFocusAfterPointer(event);
              }}
            >
              Revenir au début
            </Button>
          </div>
          {active && (!preset || (manifestChecked && !activeHint) || unavailable === activeIndex) &&
            <p className="text-sm text-ink-soft" role="status">{!preset && active.lineIndex > 0
              ? 'Je ne lis pas tes propres mots à voix haute : ils restent privés. Recopie les mots surlignés.'
              : 'Je ne peux pas lire ces mots à voix haute. Recopie les mots surlignés.'}</p>}
        </Card>

        <HandsDiagram />
      </div>

      <SeyesPage guide={guide} cursor={cursor} onPick={setCursor} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={onChangeMode}>
          Choisir une autre façon
        </Button>
        {pending.length ? <Button variant="soft" onClick={onChangeMode}>Retour à la relecture</Button> : <Button
          variant={allCopied ? 'primary' : 'soft'}
          size="xl"
          icon={<Check />}
          sound="step"
          hint={allCopied ? 'Entrée' : undefined}
          onClick={onDone}
          className="max-sm:px-5"
        >
          {missing ? 'Texte recopié · dessin à joindre' : 'C’est recopié'}
        </Button>}
      </div>
    </div>
  );
}
