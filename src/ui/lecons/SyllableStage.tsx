'use client';

/**
 * Temps 3 — le vocabulaire, sans stylo. L’enfant regarde le mot à son rythme ou choisit une photo de trois secondes.
 * Il peut revoir le mot pendant qu’il le reconstruit avec des
 * morceaux en Clic-Clic : un clic pour prendre, un clic pour poser.
 */

import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Eye, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeEnglishAudioWord } from '@/shared/agent/english-pronunciation';
import type { EnglishSyllablePuzzleItem } from '@/engines/scaffolding-6e/spatial-lesson-map';
import { useFocusOnMount } from '@/ui/bienvenue/keys';
import { cn } from '@/ui/cn';
import { useMotionTokens, useUiSound } from '@/ui/hooks';
import { Button, Card, CompanionSays, Eyebrow, ReadAloudButton, Stamp } from '@/ui/kit';
import { checkBoard, clickSlot, emptyBoard, startOrder, takeBrick, type PlayableLesson, type PuzzleBoard } from './data';
import { Feedback, StageHeading, WRAPPING_SPEECH } from './parts';
import { PronunciationButton, stopPronunciation } from './PronunciationButton';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';
import { puzzleResumePoint, puzzleRevision } from './resumePoint';
import type { PuzzleBookmark } from './useLessonProgress';

/** Durée de la photo mentale (ms). Aucun compte à rebours n'est affiché. */
export const PHOTO_MS = 3000;

const BRICK_TONES = ['bg-wax-soft', 'bg-cap-soft', 'bg-lilac-soft', 'bg-kelp-soft'];

type View = 'ready' | 'photo' | 'photo-chrono' | 'build' | 'solved';
const CONSIGNE_PHOTO = 'Observe bien les morceaux colorés du mot à ton rythme. Tu le reconstruiras juste après dans le bon ordre.';

function cleanHint(hint: string): string {
  return hint.replace(/\s*:\s*$/u, '.');
}

function WordPhoto({ puzzle }: { puzzle: EnglishSyllablePuzzleItem }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3" role="img" aria-label={`${puzzle.syllableBricks.join(' ')}, ${puzzle.fullWord}`}>
      {puzzle.syllableBricks.map((brick, index) => (
        <span
          key={`${brick}-${index}`}
          className={cn(
            'inline-flex min-w-0 max-w-full flex-col items-center gap-1 break-words rounded-card px-4 py-3 text-ink shadow-soft sm:px-6',
            BRICK_TONES[index % BRICK_TONES.length]
          )}
        >
          <span aria-hidden="true" className="text-[0.76rem] font-bold tracking-wider text-ink-soft">
            {index + 1}
          </span>
          <span className="font-display text-[2.4rem] leading-none tracking-wide sm:text-[3.4rem]">{brick}</span>
        </span>
      ))}
    </div>
  );
}

function PuzzleStep({
  puzzle,
  index,
  total,
  preserveText,
  pronunciation,
  english,
  bookmark,
  onSave,
  onSolved,
}: {
  puzzle: EnglishSyllablePuzzleItem;
  index: number;
  total: number;
  preserveText: boolean;
  pronunciation?: { lessonId: string; clipId: string };
  english: boolean;
  bookmark?: PuzzleBookmark;
  onSave: (mode: PuzzleBookmark['mode'], board: PuzzleBoard) => boolean;
  onSolved: () => void;
}) {
  const play = useUiSound();
  const motionTokens = useMotionTokens();
  const bricks = puzzle.syllableBricks;
  const order = useMemo(() => startOrder(puzzle), [puzzle]);
  const [board, setBoard] = useState<PuzzleBoard>(() => bookmark?.board ?? emptyBoard(puzzle));
  const [view, setView] = useState<View>(() => bookmark
    ? checkBoard(puzzle, bookmark.board, preserveText)?.solved ? 'solved' : bookmark.mode
    : 'ready');
  const { slots, held } = board;
  const [retours, setRetours] = useState<(number | null)[]>([]);
  const [attempted, setAttempted] = useState(false);
  const [message, setMessage] = useState('');
  const nextRef = useRef<HTMLButtonElement>(null);

  const photoVisible = view === 'photo' || view === 'photo-chrono';
  const passerRef = useFocusOnMount<HTMLButtonElement>(photoVisible);
  const consigneBriques = useRef<HTMLParagraphElement>(null);

  // Quand le bouton de la photo disparaît, poursuivre au clavier au niveau des briques.
  useEffect(() => {
    if (view === 'build' && document.activeElement === document.body) consigneBriques.current?.focus({ preventScroll: true });
  }, [view]);
  useEffect(() => {
    if (view !== 'photo-chrono') return undefined;
    const id = window.setTimeout(() => setView('build'), PHOTO_MS);
    return () => window.clearTimeout(id);
  }, [view]);

  useEffect(() => {
    if (view === 'solved') nextRef.current?.focus();
  }, [view]);

  const pool = order.filter((brick) => !slots.includes(brick));

  const updateBoard = (next: PuzzleBoard) => {
    if (!onSave('build', next)) return false;
    setBoard(next);
    return true;
  };

  const place = (next: PuzzleBoard) => {
    const check = checkBoard(puzzle, next, preserveText);
    if (!updateBoard(check?.board ?? next) || !check) return;
    if (check.solved) {
      play('success');
      setView('solved');
      return;
    }
    setRetours(next.slots.map((brick, i) => check.board.slots[i] === null ? brick : null));
    setAttempted(true);
    setMessage(
      check.good === 0
        ? 'Aucun morceau n’est à sa place cette fois. Touche « Revoir le mot », puis réessaie.'
        : `${check.good} ${check.good > 1 ? 'morceaux sont bien placés' : 'morceau est bien placé'}. Les autres sont revenus dans « Départ ».`
    );
  };

  const resetBricks = () => {
    play('soft');
    if (!updateBoard(emptyBoard(puzzle))) return;
    setRetours([]);
    setAttempted(false);
    setMessage('');
  };

  const pickBrick = (brick: number) => {
    play('pick');
    if (!updateBoard(takeBrick(board, brick))) return;
    setRetours([]);
  };

  const showPhoto = (next: 'photo' | 'photo-chrono') => {
    if (onSave('build', board)) setView(next);
  };

  const clickPosition = (position: number) => {
    if (held === null && slots[position] === null) return;
    play(held !== null ? 'tap' : 'pick');
    setMessage('');
    place(clickSlot(board, position));
  };

  return (
    <div className="space-y-6 break-words">
      <div className="flex items-center justify-between gap-3">
        <Eyebrow className={cn('min-w-0', preserveText && 'normal-case')}>
          Mot {index + 1} sur {total} · {puzzle.frenchMeaning}
        </Eyebrow>
      </div>

      {pronunciation ? <PronunciationButton {...pronunciation} /> : english && preserveText && normalizeEnglishAudioWord(puzzle.fullWord)
        ? <ReadAloudButton language="en" text={puzzle.fullWord} label="Écouter le mot" /> : null}

      {view === 'ready' ? (
        <Card tone="lilac" className="space-y-5">
          {/* L'icône passe au-dessus du texte sur un petit écran : à côté, il ne lui resterait plus la place d'un mot. */}
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:gap-4">
            <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-raised text-ink [&>svg]:size-7">
              <Eye />
            </span>
            <div className="min-w-0 space-y-1">
              <p className="reading text-[0.98rem] text-ink-soft">
                <ReadingPassage text={CONSIGNE_PHOTO} label="Consigne" />
              </p>
              <ReadAloudButton text={CONSIGNE_PHOTO} about="la consigne" compact />
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button variant="primary" size="xl" icon={<Eye />} onClick={() => showPhoto('photo')}>
              Voir le mot
            </Button>
            <Button variant="secondary" onClick={() => showPhoto('photo-chrono')}>Voir 3 secondes seulement</Button>
          </div>
        </Card>
      ) : null}

      {photoVisible || view === 'solved' ? (
        <motion.div
          initial={{ opacity: 0, scale: motionTokens.calm ? 1 : 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: motionTokens.base }}
        >
          <Card tone="raised" className="space-y-4 py-8 text-center">
            <WordPhoto puzzle={puzzle} />
            <p className="break-words font-display text-[1.5rem] text-ink" role="status">
              {photoVisible ? <span className="sr-only">Mot à retenir : </span> : null}
              {puzzle.fullWord} <span className="text-ink-faint">·</span> {puzzle.frenchMeaning}
            </p>
            <p className={cn('reading mx-auto text-[0.98rem] text-ink-soft', preserveText && 'whitespace-pre-wrap')}>{preserveText ? puzzle.phoneticHint : cleanHint(puzzle.phoneticHint)}</p>
            {photoVisible ? (
              <Button ref={passerRef} variant="primary" iconRight={<ArrowRight />} onClick={() => setView('build')}>
                Remettre en ordre
              </Button>
            ) : null}
          </Card>
        </motion.div>
      ) : null}

      {view === 'build' ? (
        <div className="space-y-5">
          <p ref={consigneBriques} tabIndex={-1} aria-live="polite" className="min-h-[1.75rem] text-[1.05rem] font-medium text-ink">
            {held !== null
              ? `Tu tiens « ${bricks[held]} ». Touche une case de la zone « Arrivée » pour le poser.`
              : 'Touche un morceau de la zone « Départ » pour le prendre.'}
          </p>

          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
            <div className="space-y-2.5 rounded-card border border-line/70 bg-surface p-4">
              <p aria-hidden="true" className="text-center text-[0.82rem] font-semibold uppercase tracking-wider text-ink-soft">
                ① Départ · Les morceaux mélangés
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3" role="group" aria-label="Les morceaux">
                {pool.length === 0 && held === null ? (
                  <p className="text-ink-soft">Tous les morceaux sont posés.</p>
                ) : null}
                {pool.map((brick) => (
                  <button
                    key={brick}
                    type="button"
                    onClick={() => pickBrick(brick)}
                    aria-label={held === brick ? `Reposer le morceau ${bricks[brick]}` : `Morceau ${bricks[brick]}`}
                    aria-pressed={held === brick}
                    data-retour={retours.includes(brick)}
                    className={cn(
                      'tap min-h-[4.5rem] min-w-0 max-w-full break-words cursor-pointer rounded-card border-[3px] border-line px-6 font-display text-[1.7rem] text-ink shadow-soft transition-transform hover:-translate-y-0.5',
                      'planche-brique', BRICK_TONES[brick % BRICK_TONES.length]
                    )}
                  >
                    {bricks[brick]}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 rounded-card border border-line/70 bg-surface p-4">
              <p aria-hidden="true" className="text-center text-[0.82rem] font-semibold uppercase tracking-wider text-ink-soft">
                ② Arrivée · Cases du mot (de gauche à droite)
              </p>
              <div className="flex flex-wrap items-stretch justify-center gap-3" role="group" aria-label="Les cases du mot">
                {slots.map((slot, position) => {
                  const filled = slot !== null;
                  const good = filled && attempted && (preserveText ? bricks[slot].normalize('NFC') === bricks[position].normalize('NFC') : bricks[slot].normalize('NFC').toUpperCase() === bricks[position].normalize('NFC').toUpperCase());
                  return (
                    <button
                      key={position}
                      type="button"
                      onClick={() => clickPosition(position)}
                      aria-label={`Case ${position + 1} sur ${bricks.length}, ${filled ? `contient ${bricks[slot]}` : 'vide'}`}
                      className={cn(
                        'tap flex min-h-[4.5rem] min-w-[5.5rem] max-w-full [overflow-wrap:anywhere] cursor-pointer flex-col items-center justify-center rounded-card border-[3px] px-4 font-display text-[1.7rem] leading-none transition-colors',
                        filled
                          ? cn('border-solid text-ink', good ? 'border-kelp bg-kelp-soft' : 'border-line bg-raised')
                          : cn('border-dashed border-ink-faint/60 bg-bg/60 text-ink-faint', held !== null && 'border-accent bg-accent-soft/50')
                      )}
                    >
                      {filled ? <span key={slot} className="planche-pose">{bricks[slot]}</span> : <span className="text-[1rem] font-semibold">{position + 1}{retours[position] != null && <small aria-hidden="true"> ↶</small>}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {message ? (
            <Feedback tone="hint" title="Pas encore !">
              {message}
            </Feedback>
          ) : null}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button variant="ghost" size="sm" icon={<Eye />} onClick={() => showPhoto('photo')}>
              Revoir le mot
            </Button>
            {slots.some((slot) => slot !== null) || held !== null ? (
              <Button variant="ghost" size="sm" icon={<RotateCcw />} onClick={resetBricks}>
                Recommencer ce mot
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {view === 'solved' ? (
        <div className="space-y-5">
          <div className="flex justify-center">
            <Stamp label="Mot réussi" sublabel={puzzle.fullWord} tone="lilac" className={cn('min-w-0 max-w-full [&>span]:max-w-full', preserveText && 'normal-case')} />
          </div>
          <Feedback tone="ok" title="Tu as reconstruit le mot !" className="break-words">
            {bricks.join(' • ')} = {puzzle.fullWord} ({puzzle.frenchMeaning}).
          </Feedback>
          <div className="flex justify-end">
            <Button ref={nextRef} variant="primary" size="xl" iconRight={<ArrowRight />} hint="Entrée" onClick={onSolved}>
              {index >= total - 1 ? 'Terminer la leçon' : 'Mot suivant'}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

type StageProps = {
  lesson: PlayableLesson;
  tempsLabel: string;
  onDone: (wordsBuilt: number) => void;
  bookmark?: PuzzleBookmark;
  onSave?: (bookmark: PuzzleBookmark | null) => boolean;
};

export function SyllableStage(props: StageProps) {
  const revision = puzzleRevision(props.lesson);
  return <SuiteDeMots key={revision} {...props} revision={revision} bookmark={puzzleResumePoint(props.lesson, props.bookmark)} />;
}

function SuiteDeMots({ lesson, tempsLabel, onDone, bookmark, onSave, revision }: StageProps & { revision: string }) {
  const motionTokens = useMotionTokens();
  const puzzles = lesson.syllablePuzzles ?? [];
  const [index, setIndex] = useState(bookmark?.index ?? 0);
  const currentIndex = useRef(index);
  const english = lesson.subjectBridgeColor === 'VIOLET_ANGLAIS';
  const intro = `Dernière étape : ${english ? 'l’anglais' : 'le vocabulaire'}, sans stylo. Tu vas reconstruire chaque mot avec ses morceaux.`;

  if (puzzles.length === 0) return null;
  const motAudio = english ? normalizeEnglishAudioWord(puzzles[index].fullWord) : null;
  const clip = motAudio === null ? undefined : lesson.pronunciation?.find(({ word }) => normalizeEnglishAudioWord(word) === motAudio);

  return (
    <div className="space-y-6">
      <StageHeading eyebrow={`${tempsLabel} · ${english ? 'Anglais' : 'Vocabulaire'}`} title="Reconstitue les mots" />
      {index === 0 ? (
        <CompanionSays autoRead mood="curieux" text={intro} className={WRAPPING_SPEECH}>
          <ReadingPassage text={intro} label="Consigne" />
        </CompanionSays>
      ) : null}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={puzzles[index].id}
          initial={{ opacity: 0, x: motionTokens.calm ? 0 : 16 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: motionTokens.base }}
        >
          <PuzzleStep
            puzzle={puzzles[index]}
            english={english}
            index={index}
            total={puzzles.length}
            preserveText={lesson.lessonId.startsWith('lecon-agent-')}
            pronunciation={clip ? { lessonId: lesson.lessonId, clipId: clip.clipId } : undefined}
            bookmark={index === bookmark?.index ? bookmark : undefined}
            onSave={(mode, board) => index === currentIndex.current && (onSave?.({ revision, index, mode, board }) ?? true)}
            onSolved={() => {
              if (index !== currentIndex.current) return;
              const next = index + 1;
              const bookmark: PuzzleBookmark | null = next < puzzles.length
                ? { revision, index: next, mode: 'ready', board: emptyBoard(puzzles[next]) }
                : null;
              if (onSave && !onSave(bookmark)) return;
              currentIndex.current = next;
              stopPronunciation();
              if (bookmark) setIndex(next);
              else onDone(puzzles.length);
            }}
          />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
