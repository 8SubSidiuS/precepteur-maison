'use client';

import { FamilyHelp } from '@/ui/rappels/Help';

/**
 * Leçon active « zéro stylo » en 3 temps, en mode Bulle : la navigation disparaît,
 * il reste l'étape en cours et, au temps 1, la télécommande (voir `showRemote`).
 *  Temps 1 : la carte d'escales · Temps 2 : l'ancrage actif · Temps 3 : le vocabulaire (si la leçon en a un).
 *
 * Tome 14 (K1, B-03) : il n'y a plus de route d'univers dans une leçon. La route compacte du haut (paroi, fusée, vallons…) empilait un
 * second monde sur la carte d'escales, marine, et disait « arrivé au relais » avant la fin ; la carte d'escales est la SEULE progression
 * de l'écran (le temps en cours s'écrit au-dessus de chaque étape : « Temps 1 sur 3 · La carte »).
 */

import type { WorkReturn } from '@/ui/famille/homework-navigation';
import { subjectNameOf } from '@/ui/kit/Subject';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useStorageHealth } from '@/stores/useStorageHealth';
import { activeChildStorageKey, retryStorageWrites } from '@/stores/childStorage';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useFocusRescue } from '@/ui/bienvenue/keys';
import { useLessonJournal } from '@/ui/journal/recording';
import { Button, Sheet } from '@/ui/kit';
import { FocusShell } from '@/ui/shell/FocusShell';
import { REMOTE_KEYS_AFTER_F1 } from '@/ui/shell/RemoteDock';
import { AncrageStage, type AncrageStats } from './AncrageStage';
import { lessonHasEnglish, type PlayableLesson } from './data';
import { EscaleMap } from './EscaleMap';
import { PronunciationButton, stopPronunciation } from './PronunciationButton';
import { LessonEnd } from './LessonEnd';
import { SyllableStage } from './SyllableStage';
import { lessonHeading } from './text';
import { partLabel } from './lessonParts';
import { useLessonProgress, type PuzzleBookmark, type ResumePhase } from './useLessonProgress';
import { lessonResumePoint, roleRevision } from './resumePoint';
import { ReadingSettingsButton } from '@/ui/reading/ReadingSettingsButton';

type Phase = ResumePhase | 'fin';

// Pendant la confirmation, une autre page peut avancer dans cette même leçon.
// Les autres leçons ne doivent pas invalider ce choix.
function restartPoint(id: string) {
  const { resume, resumeExamIds, maps, puzzles, roles, practice } = useLessonProgress.getState();
  return [resume[id], resumeExamIds[id], maps[id], puzzles[id], roles[id], practice[id]] as const;
}

function LessonWords({ lesson }: { lesson: PlayableLesson }) {
  const [open, setOpen] = useState(false);
  const words = lesson.pronunciation;
  if (lesson.subjectBridgeColor !== 'VIOLET_ANGLAIS' || !words?.length) return null;
  const list = (
    <ul className="flex flex-wrap gap-2">
      {words.map(({ word, clipId }) => (
        <li key={word} className="min-w-0 max-w-full">
          <PronunciationButton lessonId={lesson.lessonId} clipId={clipId} word={word} />
        </li>
      ))}
    </ul>
  );
  // Les extraits de l’escale restent près du texte. Une longue liste de mots
  // pour toute la leçon ne doit pas repousser ce texte sous l’écran.
  if (words.length > 3) return (
    <div className="mb-2">
      <Button variant="secondary" size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Écouter les mots anglais ({words.length})
      </Button>
      <Sheet open={open} size="sm" title="Les mots de la leçon" onClose={() => {
        stopPronunciation();
        setOpen(false);
      }}>
        {list}
      </Sheet>
    </div>
  );
  return (
    <section aria-label="Prononciation anglaise" className="mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-card border border-line bg-surface px-3 py-1.5">
      <h2 className="font-display text-sm text-ink sm:text-base">Prononciation anglaise</h2>
      {list}
    </section>
  );
}

function samePuzzleBookmark(a?: PuzzleBookmark, b?: PuzzleBookmark): boolean {
  if (a === b) return true;
  return Boolean(a && b && a.revision === b.revision && a.index === b.index && a.mode === b.mode &&
    JSON.stringify(a.practice) === JSON.stringify(b.practice) && a.board.held === b.board.held && a.board.slots.length === b.board.slots.length &&
    a.board.slots.every((brick, index) => brick === b.board.slots[index]));
}

type LessonPlayerProps = { lesson: PlayableLesson; targetExamId?: string; returnTo?: WorkReturn };

export function LessonPlayer(props: LessonPlayerProps) {
  const profileId = useFamilyStore(s => s.activeProfileId);
  return <LessonSession key={JSON.stringify([profileId, props.lesson.lessonId])} {...props} />;
}

function LessonSession({ lesson: latest, targetExamId, returnTo }: LessonPlayerProps) {
  const health = useStorageHealth();
  const key = activeChildStorageKey(CHILD_STORAGE_KEYS.lecons);
  const unsaved = !!key && health.keys.includes(key);
  const [retried, setRetried] = useState(false);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);
  const [openingLesson] = useState(latest);
  // Keep the exercise and its answers together until the child exits the player.
  const lesson = (latest.contentRevision ?? 0) !== (openingLesson.contentRevision ?? 0) ? openingLesson : latest;
  const hasEnglish = lessonHasEnglish(lesson);
  const phases: ResumePhase[] = hasEnglish ? ['carte', 'ancrage', 'anglais'] : ['carte', 'ancrage'];
  const selectedStop = useLessonProgress(s => s.maps[lesson.lessonId]?.selected ?? 0);
  const setResume = useLessonProgress((s) => s.setResume);

  // On reprend là où l'enfant s'était arrêté (sinon au début).
  const [openingBookmark, setOpeningBookmark] = useState(() => {
    const { resume, maps, puzzles, resumeExamIds } = useLessonProgress.getState();
    const id = lesson.lessonId;
    return { phase: resume[id], map: maps[id], puzzle: puzzles[id], examId: resumeExamIds[id], epoch: 0 };
  });
  const latestPuzzle = useRef<PuzzleBookmark | undefined>(openingBookmark.puzzle);
  const resumeEpoch = useRef(openingBookmark.epoch);
  const initialResume = lessonResumePoint(lesson, openingBookmark.phase, openingBookmark.map, openingBookmark.examId, openingBookmark.puzzle);
  const [restarted, setRestarted] = useState(false);
  const [restartFrom, setRestartFrom] = useState<ReturnType<typeof restartPoint> | null>(null);
  const resumed = restarted ? undefined : initialResume;
  const examId = targetExamId ?? initialResume?.examId;
  const [savedPhase, setPhase] = useState<Phase>(resumed?.phase ?? 'carte');
  const phase = savedPhase === 'anglais' && !hasEnglish ? 'ancrage' : savedPhase;
  if (phase !== savedPhase) setPhase(phase);
  const [ancrage, setAncrage] = useState<AncrageStats | null>(null);
  const previous = resumed?.puzzle?.practice;
  const practice = ancrage?.fog?.review ? { revision: roleRevision(lesson), fog: ancrage.fog } :
    previous && previous.revision === roleRevision(lesson) ? previous : undefined;
  const [words, setWords] = useState(0);
  // Only the currently engaged real excerpt source owns this exit fence.
  const selectedText = useRef<{ close: () => void } | null>(null);
  const engageSelectedText = useCallback((close: () => void) => {
    const token = { close }; selectedText.current = token;
    return () => { if (selectedText.current === token) selectedText.current = null; };
  }, []);
  const leaveSelectedText = useCallback(() => {
    selectedText.current?.close();
    stopPronunciation();
  }, []);

  const signetFermeAilleurs = openingBookmark.epoch > 0 && openingBookmark.phase === undefined && !restarted;
  useEffect(() => {
    // A return to the map after a remote completion does not start another attempt.
    if (phase === 'carte' && signetFermeAilleurs) return;
    setResume(lesson.lessonId, phase === 'fin' ? null : phase, examId);
  }, [lesson.lessonId, phase, restarted, examId, setResume, signetFermeAilleurs]);

  // Journal des séances (Espace Parents) : leçon terminée et minutes travaillées.
  useLessonJournal(lesson.subjectBridgeColor, phase === 'fin');

  // Quand le bouton qui a le focus disparaît (étape suivante, temps suivant), le focus revient ici plutôt que sur la page.
  const frameRef = useRef<HTMLDivElement>(null);
  useFocusRescue(frameRef);

  const tempsLabel = (id: ResumePhase) => `Étape ${phases.indexOf(id) + 1} sur ${phases.length}`;
  const { main } = lessonHeading(lesson);

  const followSavedPhase = useCallback(() => {
    const state = useLessonProgress.getState();
    const id = lesson.lessonId;
    setRestartFrom(null);
    resumeEpoch.current += 1;
    latestPuzzle.current = state.puzzles[id];
    setOpeningBookmark({
      phase: state.resume[id], map: state.maps[id], puzzle: state.puzzles[id],
      examId: state.resumeExamIds[id], epoch: resumeEpoch.current,
    });
    setRestarted(false);
    setPhase(state.resume[id] ?? 'carte');
  }, [lesson.lessonId]);

  useEffect(() => {
    if (phase !== 'ancrage' || !lesson.lessonId.startsWith('lecon-agent-')) return;
    return useLessonProgress.persist.onFinishHydration(state => {
      if (state.resume[lesson.lessonId] !== 'ancrage') followSavedPhase();
    });
  }, [phase, lesson.lessonId, followSavedPhase]);

  const restart = () => {
    if (!restartFrom) return;
    const id = lesson.lessonId;
    const current = restartPoint(id);
    if (current[0] !== phase || current.some((value, i) => value !== restartFrom[i])) {
      followSavedPhase();
      return;
    }
    leaveSelectedText();
    setRestartFrom(null);
    setResume(id, null);
    latestPuzzle.current = undefined;
    setRestarted(true);
    setPhase('carte');
  };

  const savePuzzle = (next: PuzzleBookmark | null): boolean => {
    if (openingBookmark.epoch !== resumeEpoch.current) return false;
    const state = useLessonProgress.getState();
    const id = lesson.lessonId;
    const current = state.puzzles[id];
    if (state.resume[id] !== 'anglais' || !samePuzzleBookmark(latestPuzzle.current, current)) {
      // Another tab or a restore may have replaced the checkpoint while this page was open.
      followSavedPhase();
      return false;
    }
    if (next && practice) next = { ...next, practice };
    latestPuzzle.current = next ?? undefined;
    if (next) state.savePuzzle(id, next);
    else state.setResume(id, null);
    return true;
  };

  const finish = (stats: AncrageStats | null, builtWords: number) => {
    setAncrage(stats);
    setWords(builtWords);
    setPhase('fin');
  };

  return (
    <FocusShell
      exitHref={returnTo?.href ?? `/lecons#fiche-lecon-${lesson.lessonId}`}
      exitLabel={returnTo?.label ?? (phase === 'fin' ? 'Mes leçons' : 'Pause')}
      onExitIntent={event => {
        if (unsaved && !window.confirm('Ta place n’est pas encore enregistrée. Si tu quittes la leçon, tu risques de la perdre. Veux-tu quand même partir ?')) {
          event.preventDefault();
          return;
        }
        leaveSelectedText();
      }}
      title={
        <>
          {subjectNameOf(lesson.subjectBridgeColor, lesson.subjectLabel, true)} · {main}{lesson.part ? ` · ${partLabel(lesson.part)}` : null}
        </>
      }
      // La télécommande ne sert qu'au temps 1 (« Trop de blabla » raccourcit les escales). Aux temps suivants et à la
      // fin, aucune touche ne change rien à l'écran : elle ne fait que passer devant les boutons de réponse et
      // devant le dernier bouton de la leçon.
      showRemote={phase === 'carte'}
      // Même à ce temps, seule F1 est lue (`EscaleMap`) : les autres touches sont grisées au lieu d'annoncer un schéma, une amorce ou un
      // mode focus que la carte ne montre pas.
      disabledRemoteKeys={REMOTE_KEYS_AFTER_F1}
      study={phase === 'carte'}
      className={phase === 'carte' || phase === 'ancrage' ? 'max-w-[84rem] pt-2' : 'max-w-5xl pt-2.5 sm:pt-3'}
    >
      <div ref={frameRef} tabIndex={-1} className="outline-none">
        {unsaved ? <aside className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-btn bg-cap-soft p-3">
          <p role="alert" className="min-w-0 flex-1 basis-60 text-sm">
            {retried ? 'Ta place n’est toujours pas enregistrée. ' : 'Ta place dans la leçon n’est pas encore enregistrée. '}
            Garde cette page ouverte pour ne pas la perdre.
          </p>
          <Button size="sm" variant="secondary" onClick={() => {
            if (activeChildStorageKey(CHILD_STORAGE_KEYS.lecons) !== key) return;
            retryStorageWrites();
            setRetried(true);
          }}>Réessayer de sauvegarder</Button>
        </aside> : retried && <p role="status" className="mb-2 text-sm text-kelp">Ta place est enregistrée.</p>}
        <h1 className="sr-only">
          Leçon : {subjectNameOf(lesson.subjectBridgeColor, lesson.subjectLabel, true)}, {main}{lesson.part ? `, ${partLabel(lesson.part)!.toLowerCase()}` : null}
        </h1>
        <div className="lesson-preferences mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            {lesson.provenance ? <p className="text-xs text-ink-soft sm:text-sm">{lesson.provenance === 'parent_reviewed_agent'
              ? 'Préparé avec l’aide d’une IA, relu par un parent.'
              : 'Préparé avec l’aide d’une IA. Si quelque chose te paraît faux, demande à un adulte.'}</p> : null}
            {resumed?.phase === 'anglais' && phase === 'anglais' && !resumed.puzzle && (
              <p className="text-sm text-ink-soft">On reprend au début du vocabulaire.</p>
            )}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-1">
            {resumed && phase === resumed.phase && (
              <Button variant="ghost" size="sm" aria-haspopup="dialog" aria-label="Recommencer la leçon"
                onClick={() => setRestartFrom(restartPoint(lesson.lessonId))}>
                Recommencer
              </Button>
            )}
            <FamilyHelp work={lesson.lessonId} title={lesson.chapterTitle}
              step={phase === 'carte' ? lesson.stopovers[selectedStop]?.stopoverNumber : undefined}
              line={phase === 'carte' ? lesson.stopovers[selectedStop]?.title : undefined}
              summary={phase === 'carte' ? lesson.stopovers[selectedStop]?.visibleSummary : undefined} />
            <ReadingSettingsButton />
          </div>
        </div>
        <Sheet open={restartFrom !== null} onClose={() => setRestartFrom(null)}
          title="Recommencer la leçon ?" size="sm"
          footer={<div className="flex flex-wrap justify-end gap-2">
            <Button onClick={() => setRestartFrom(null)}>Continuer ici</Button>
            <Button variant="secondary" onClick={restart}>Revenir au début</Button>
          </div>}>
          <p>Tu retourneras à la première escale. {phase === 'anglais'
            ? 'Tu devras refaire les défis et les mots commencés.'
            : phase === 'ancrage' ? 'Tu devras refaire les défis commencés.'
            : 'Il faudra revoir les escales déjà lues.'}</p>
        </Sheet>
        {openingBookmark.epoch > 0 && !restarted && (
          <p role="status" className="mb-2 text-sm text-ink-soft">
            {signetFermeAilleurs
              ? 'Tu as terminé ou recommencé cette leçon dans un autre onglet ou sur un autre appareil. Tu es de retour au début.'
              : 'Tu as avancé dans un autre onglet ou sur un autre appareil. Tu reprends à la dernière étape enregistrée.'}
          </p>
        )}

        {phase === 'carte' ? (
          <>
            <LessonWords lesson={lesson} />
            <EscaleMap key={resumed ? 'reprise-' + openingBookmark.epoch : 'début'} lesson={lesson} tempsLabel={tempsLabel('carte')}
              bookmark={resumed?.map} onVisit={bookmark => useLessonProgress.getState().saveMap(lesson.lessonId, bookmark)}
              onDone={() => setPhase('ancrage')} onTextEngage={engageSelectedText} />
          </>
        ) : null}

        {phase === 'ancrage' ? (
          <AncrageStage
            lesson={lesson}
            persistPractice={lesson.lessonId.startsWith('lecon-agent-')}
            tempsLabel={tempsLabel('ancrage')}
            onDone={(stats) => {
              setAncrage(stats);
              if (hasEnglish) setPhase('anglais');
              else finish(stats, 0);
            }}
          />
        ) : null}

        {phase === 'anglais' ? (
          <SyllableStage key={openingBookmark.epoch} lesson={lesson} tempsLabel={tempsLabel('anglais')} bookmark={resumed?.puzzle}
            onSave={savePuzzle}
            onDone={(count) => finish(ancrage, count)} />
        ) : null}

        {phase === 'fin' ? <LessonEnd returnTo={returnTo} lesson={lesson} result={{ ancrage, words, resumedReview: practice?.fog.review }} targetExamId={examId} /> : null}
      </div>
    </FocusShell>
  );
}
