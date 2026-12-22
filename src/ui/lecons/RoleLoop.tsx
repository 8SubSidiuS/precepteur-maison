'use client';

import { LessonFeedback, PendingReview, RetryHint } from './LessonFeedback';
import { PaperExercise } from '@/ui/PaperExercise';
import { useLessonReview, type ReviewResult } from './useLessonReview';
import { MemoryPanel } from '@/ui/memory/MemoryPanel';
import { builtInRole } from '@/ui/memory/presets';

/**
 * Boucle 3 — « Inverser les rôles ». Le compagnon récite la leçon… avec une erreur voulue.
 * L'enfant devient le prof : il la repère et la corrige, à la voix ou au clavier.
 * Les indices montent doucement (jamais de blâme, jamais de rouge).
 */

import { motion } from 'framer-motion';
import { ArrowRight, Lightbulb, Send } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { evaluateSpatialLessonLoopAttempt } from '@/engines/scaffolding-6e/spatial-lesson-map';
import { useProfileStore } from '@/stores/useProfileStore';
import { useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useMotionTokens, useUiSound } from '@/ui/hooks';
import { Button, CompanionSays, ReadAloudButton } from '@/ui/kit';
import { useUnivers } from '@/ui/univers';
import { roleHint, type PlayableLesson } from './data';
import { focusRetry, revealPracticeResult, usePracticeResult } from './practiceFocus';
import { Feedback, WRAPPING_SPEECH } from './parts';
import { quoted, stripDecor } from './text';
import { VoiceButton } from './VoiceButton';
import { StudyDocument } from './StudyDocument';
import { matchesReviewedCorrection } from '@/shared/agent/notation';
import { findStudySupport } from '@/shared/agent/study-support';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';
import { ReadingText } from '@/ui/reading/ReadingText';
import { emptyRoleAnswer, type RoleAnswer } from './useLessonProgress';

function RoleDocuments({ lesson }: { lesson: PlayableLesson }) {
  const [choice, setChoice] = useState('');
  const linked = findStudySupport(lesson.stopovers, lesson.roleReversalChallenge.supportRef);
  if (linked) return <StudyDocument support={linked} />;
  if (!lesson.lessonId.startsWith('lecon-agent-') || !lesson.stopovers.some(stop => stop.support)) return null;
  const selected = choice === '' ? undefined : lesson.stopovers[Number(choice)]?.support;
  return <div className="min-w-0 space-y-3">
    <label className="block space-y-1">
      <span className="block font-medium">Revoir un document de la leçon</span>
      <select className="tap block w-full rounded-btn border border-line bg-raised px-3 text-ink"
        value={choice} onChange={event => setChoice(event.target.value)}>
        <option value="">Choisir un document…</option>
        {lesson.stopovers.map((stop, index) => stop.support && <option key={index} value={index}>
          Escale {index + 1} · {stop.support.title}
        </option>)}
      </select>
    </label>
    {selected && <StudyDocument key={choice} support={selected} />}
  </div>;
}

export function RoleLoop({
  lesson,
  standing,
  onDone,
  bookmark,
  onSave,
}: {
  lesson: PlayableLesson;
  standing: boolean;
  onDone: (corrected: boolean, afterHint?: boolean) => void;
  bookmark?: RoleAnswer;
  onSave?: (answer: RoleAnswer) => void;
}) {
  const companionName = useProfileStore((s) => s.companion.name);
  const byAge = useByAge();
  const univers = useUnivers();
  const play = useUiSound();
  const motionTokens = useMotionTokens();
  const imported = lesson.lessonId.startsWith('lecon-agent-');
  const challenge = lesson.roleReversalChallenge;
  const memory = challenge.memoryAid ?? (!imported && !lesson.provenance ? builtInRole(lesson.lessonId) : undefined);
  // Les préfixes du catalogue ne s'appliquent pas au texte relu : ♀, ♂ ou © peuvent porter le sens de la leçon.
  const claim = imported
    ? challenge.precepteurHesitantClaim
    : quoted(challenge.precepteurHesitantClaim);
  const victory = imported ? challenge.victoryReplyFromPrecepteur : stripDecor(challenge.victoryReplyFromPrecepteur);

  const [localAnswer, setLocalAnswer] = useState(emptyRoleAnswer);
  const answer = bookmark ?? localAnswer;
  const { text, sawModel, hintLevel } = answer;
  const solved = answer.screen === 'solved';
  const compare = answer.screen === 'compare';
  const save = onSave ?? setLocalAnswer;
  const [review, setReview] = useState<ReviewResult>({});
  const retryHintId = useId();
  const [retryHint, setRetryHint] = useState<string>();
  const [tries, setTries] = useState(0);
  const [heard, setHeard] = useState('');
  // Un retour personnalisé doit être lu avant de terminer. Le focus est sur le
  // retour et non sur le bouton qui quitte les défis (y compris après dictée).
  const { resultRef, nextRef } = usePracticeResult(solved && !review.suggestion);

  const comparisonRef = useRef<HTMLHeadingElement>(null);
  const analysisRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const modelRef = useRef<HTMLSpanElement>(null);
  const previousHint = useRef(hintLevel);
  useEffect(() => {
    const justRevealed = hintLevel === 3 && previousHint.current < 3;
    previousHint.current = hintLevel;
    if (analysisRef.current) {
      revealPracticeResult(analysisRef.current);
      analysisRef.current.focus({ preventScroll: true });
    } else if (solved) return;
    else if (compare) comparisonRef.current?.focus();
    else if (justRevealed) modelRef.current?.focus();
    else if (sawModel && !retryHint) inputRef.current?.focus();
  }, [solved, compare, sawModel, hintLevel, review, retryHint]);

  const example = lesson.roleHints?.reveal ?? challenge.mistakeToCorrect;
  const focusWord = !imported && example.match(/\b(checks|Pnyx|eau)\b/u)?.[0];
  const helpText = hintLevel > 0 && !solved && !compare ? roleHint(lesson, hintLevel) : null;

  const localAttempt = (value: string, spoken: boolean) => {
    const clean = value.trim();
    if (!clean || solved) return;
    const result = evaluateSpatialLessonLoopAttempt({
      lesson,
      loopStage: 'LOOP_3_ROLE_REVERSAL_EXPLAIN',
      userInput: clean,
    });
    if (result.isSuccess) {
      play('step');
      save({ ...answer, text: clean, screen: 'solved' });
      return;
    }
    if (imported || clean.length > 1) {
      save({ ...answer, text: clean, screen: 'compare', sawModel: true });
      return;
    }
    setTries((n) => n + 1);
    save({ ...answer, text: spoken ? value : text, hintLevel: Math.max(hintLevel, Math.min(2, tries + 1)) });
    setHeard(spoken ? clean : '');
  };

  const analysis = useLessonReview({
    lessonId: lesson.lessonId, revision: lesson.contentRevision ?? 0, question: 'role',
  }, ({ answer: clean, spoken }, result) => {
    const feedback = result.suggestion;
    // Le corrigé du cours reste prioritaire si le modèle contredit une réponse déjà validée.
    if (feedback && (feedback.status === 'erreur' || feedback.status === 'incomplet') &&
        imported && matchesReviewedCorrection(clean, challenge, lesson.roleHints?.reveal)) {
      setReview({ notice: 'Ta réponse correspond au corrigé de la leçon.' });
      localAttempt(clean, spoken);
      return;
    }
    setReview(result);
    if (!feedback) {
      // Les réponses validées des cours importés sont vérifiables sans réseau.
      // Dans le catalogue, les mots-clés seuls ne lèvent pas une incertitude.
      if (analysis.available && result.notice && (!imported || result.retryable)) save({ ...answer, text: clean, screen: 'compare', sawModel: true });
      else localAttempt(clean, spoken);
      return;
    }
    const understood = feedback.status === 'solide' || feedback.status === 'formulation';
    if (understood) play('step');
    save({ ...answer, text: clean, screen: understood ? 'solved' : 'compare', ...(!understood && {hadFeedback:true}) });
  });

  const reviewed = useRef<string>(undefined);
  function attempt(value: string, spoken: boolean) {
    if (analysis.pending || solved || !value.trim()) return;
    setRetryHint(undefined);
    setReview({});
    // Conserver la transcription validée, y compris si l’enfant fait une pause pendant la relecture.
    const sent = analysis.submit(value, spoken, reviewed.current);
    if (sent) reviewed.current = value.trim();
    if (sent && spoken) save({ ...answer, text: value.trim() });
  }

  // Le modèle replié ne compte pas comme consulté. En reprenant la comparaison
  // sans l’avis transitoire, le corrigé local est effectivement affiché.
  const markModel = () => {
    if (!solved && !answer.sawModel) save({ ...answer, sawModel: true });
  };
  useEffect(() => {
    if (compare && !review.suggestion && !answer.sawModel) markModel();
  }, [compare, review.suggestion, answer.sawModel]);
  function finish() {
    if (!sawModel && hintLevel < 3 && (answer.hadFeedback || hintLevel > 0)) onDone(true,true);
    else onDone(!sawModel && hintLevel < 3);
  }

  function retry() {
    setRetryHint(review.suggestion?.hint);
    setReview({});
    save({ ...answer, screen: 'write' });
    requestAnimationFrame(() => focusRetry(inputRef.current));
  }

  const writing = !solved && !compare && !analysis.pending;
  return (
    <div className={writing || analysis.pending || (compare && review.suggestion) ? 'role-work grid min-w-0 items-start gap-4' : 'space-y-6'}>
      <div className="min-w-0 space-y-3 empty:hidden">
        {writing && (
          <p className={standing ? 'reading text-[1.4rem] text-ink' : 'reading text-[1.1rem] text-ink'}>
            <ReadingPassage label="Consigne" text={challenge.supportRef
              ? `Aide-toi du document pour corriger la phrase de ${companionName}.`
              : byAge({
                explorateur: `${companionName} se trompe. Que faut-il dire à la place ?`,
                aventurier: `Corrige la phrase de ${companionName} avec tes mots.`,
                pilote: `Corrige l’erreur de ${companionName}.`,
              })} />
          </p>
        )}

        {!solved && <CompanionSays
          mood="curieux"
          text={claim}
          readAbout="la phrase à corriger"
          autoRead={!analysis.pending && !compare && !text && !sawModel && !hintLevel}
          className={WRAPPING_SPEECH}
        >
          <span className={cn(standing && 'text-[1.35rem]', imported && 'whitespace-pre-wrap')}><ReadingPassage text={claim} label="Phrase à corriger">« <ReadingText text={claim} /> »</ReadingPassage></span>
        </CompanionSays>}
        {writing && (
          <p className="text-[0.9rem] text-ink-soft">
            {imported || analysis.available ? 'Explique aussi pourquoi la phrase est fausse.' : 'Tu peux commencer par un seul mot pour corriger l’erreur.'}
          </p>
        )}
        <RoleDocuments key={lesson.lessonId} lesson={lesson} />
      </div>

      {analysis.pending ? (
        <div className="space-y-3">
          <blockquote className="planche-correction whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</blockquote>
          <PendingReview skip={analysis.skip} />
        </div>
      ) : review.suggestion && (compare || solved) ? (
        <div ref={analysisRef} role="group" aria-label="Correction de Codex" tabIndex={-1} className="mx-auto w-full max-w-3xl scroll-my-3 space-y-3 outline-none">
          <LessonFeedback answer={text} suggestion={review.suggestion} onExample={markModel}
            target={{ lessonId: lesson.lessonId, revision: lesson.contentRevision ?? 0, question: 'role' }}
            onRevised={suggestion => {
              setReview({ suggestion });
              save({ ...answer, screen: 'solved' });
            }} />
          {review.suggestion.status !== 'solide' && (
            <details className="rounded-btn border border-line p-3" onToggle={event => { if (event.currentTarget.open) markModel(); }}>
              <summary className="cursor-pointer font-semibold">Revoir la correction de la leçon</summary>
              <p className="mt-2"><ReadingPassage text={example} label="Correction de la leçon" /></p>
              <MemoryPanel item={memory} />
            </details>
          )}
          <div className="flex flex-wrap gap-3">
            {review.suggestion.status !== 'solide' && <Button variant={solved ? 'secondary' : 'primary'} onClick={retry}>
              {solved ? 'Je reformule' : 'Je réessaie'}
            </Button>}
            {solved ? <Button variant="primary" iconRight={<ArrowRight />} onClick={finish}>
              Terminer les défis
            </Button> : <Button variant="secondary" onClick={() => onDone(false)}>J’ai relu, je termine</Button>}
          </div>
        </div>
      ) : compare ? (
        <div className="space-y-4">
          <h3 className="font-semibold" tabIndex={-1} ref={comparisonRef}>Compare les deux explications</h3>
          {review.notice && <p role="status" className="rounded-btn bg-cap-soft p-3">{review.notice}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <blockquote className="planche-correction"><b>Ta correction</b><p className="whitespace-pre-wrap">{text}</p></blockquote>
            <div className="planche-correction"><b>Une correction possible</b>
              <ReadingPassage text={example} label="Exemple de correction">
                {focusWord ? <>{example.slice(0, example.indexOf(focusWord))}<mark className="rounded bg-kelp-soft px-1 font-bold text-ink">{focusWord}</mark>{example.slice(example.indexOf(focusWord) + focusWord.length)}</> : <ReadingText text={example} />}
              </ReadingPassage>
              <ReadAloudButton text={lesson.roleHints?.reveal ?? challenge.mistakeToCorrect} about="la correction proposée" />
            </div>
          </div>
          <MemoryPanel item={memory} />
          <p>As-tu expliqué pourquoi la phrase était fausse ?</p>
          <div className="flex flex-wrap gap-3">
            {review.retryable && <Button onClick={() => attempt(text, false)}>Réessayer avec Codex</Button>}
            {!review.notice && analysis.available && !!text.trim() &&
              <Button onClick={() => attempt(text, false)}>Faire relire avec Codex</Button>}
            <Button onClick={retry}>Préciser ma correction</Button>
            <Button variant="secondary" onClick={() => onDone(false)}>J’ai relu, je termine</Button>
          </div>
        </div>
      ) : solved ? (
        <motion.div
          initial={{ opacity: 0, y: motionTokens.calm ? 0 : 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: motionTokens.base }}
          className="space-y-5"
        >
          <div ref={resultRef} tabIndex={-1} className="grid scroll-my-3 gap-3 sm:grid-cols-2">
            {review.notice && <p role="status" className="rounded-btn bg-cap-soft p-3 sm:col-span-2">{review.notice}</p>}
            <div className="planche-correction"><b>La phrase à corriger</b><p><ReadingPassage text={claim} label="Phrase à corriger" /></p>
              <ReadAloudButton text={claim} about="la phrase à corriger" />
            </div>
            <blockquote className="planche-correction"><b>Ta correction</b><p>{text}</p></blockquote>
          </div>
          <MemoryPanel item={memory} />
          <CompanionSays mood="joie" text={victory} readAbout="la réponse à ta correction" scene="moment" className={WRAPPING_SPEECH}>
            <span className={imported ? 'whitespace-pre-wrap' : undefined}><ReadingPassage text={victory} label="Explication" /></span>
          </CompanionSays>
          <div className="flex justify-end">
            <Button ref={nextRef} variant="primary" size="xl" iconRight={<ArrowRight />} hint="Entrée" onClick={finish}>
              Terminer les défis
            </Button>
          </div>
        </motion.div>
      ) : (
        <div className="min-w-0 space-y-3">
          {review.notice && <p role="status" className="text-sm text-ink-soft">{review.notice}</p>}
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <label className="font-display text-xl font-semibold" htmlFor="correction">Ta correction</label>
            <VoiceButton
              fallback="write"
              label="Dis ta correction à voix haute"
              size="md"
              onHeard={(spoken) => attempt(spoken, true)}
            />
          </div>
          {analysis.available && <p className="text-sm text-ink-soft">{imported ? 'Si un parent l’a autorisé, Codex lira ta correction quand tu la valideras.' : 'Codex peut lire ta correction quand tu la valides.'} Codex est une intelligence artificielle. N’écris pas ton nom, ton adresse ni d’autres informations personnelles.</p>}
          <form
            className="space-y-2"
            data-retry-area=""
            onSubmit={(event) => {
              event.preventDefault();
              attempt(text, false);
            }}
          >
            <RetryHint id={retryHintId} hint={retryHint} />
            <textarea
              ref={inputRef}
              id="correction"
              aria-describedby={retryHint ? retryHintId : undefined}
              rows={3}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing && !event.shiftKey) {
                  event.preventDefault();
                  event.stopPropagation();
                  if (!event.repeat) attempt(text, false);
                }
              }}
              value={text}
              onChange={(event) => save({ ...answer, text: event.target.value })}
              // Pas de soulignement rouge du navigateur sur « Ecclésia » ou « Pnyx » : ici on dit une idée, on ne dicte pas.
              spellCheck={false}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize={imported ? 'off' : undefined}
              placeholder="Écris ta correction ici…"
              className="tap block w-full min-w-0 resize-y rounded-btn border-2 border-line bg-raised px-4 py-3 leading-relaxed text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
            />
            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="lg" icon={<Send />} disabled={!text.trim()}>
                Valider ma correction
              </Button>
            </div>
          </form>
          {imported && <PaperExercise target={{ lessonId: lesson.lessonId, revision: lesson.contentRevision ?? 0, question: 'role' }}
            onFinish={() => onDone(false)} />}

          {helpText ? (
            <Feedback tone="hint" title={hintLevel === 3 ? 'Une correction possible' : tries > 0 ? 'Presque !' : 'Un indice'}>
              {heard ? `J’ai entendu « ${heard} ». ` : ''}
              <span ref={modelRef} tabIndex={hintLevel === 3 ? -1 : undefined} className={imported ? 'whitespace-pre-wrap' : undefined}>
                <ReadingPassage text={helpText} label={hintLevel === 3 ? 'Exemple de correction' : 'Indice'} />
              </span>
              <ReadAloudButton key={helpText} text={helpText} about={hintLevel === 3 ? 'la correction proposée' : 'l’indice'} />
            </Feedback>
          ) : null}
          {helpText && hintLevel === 3 && <MemoryPanel item={memory} />}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {hintLevel < 3 && <Button
              variant="ghost"
              size="sm"
              icon={<Lightbulb />}
              title={hintLevel === 0 ? univers.helpMeaning : undefined}
              onClick={() => {
                const next = hintLevel + 1;
                save({ ...answer, hintLevel: next, sawModel: sawModel || next === 3 });
              }}
            >
              {hintLevel === 2 ? 'Voir une correction possible' : hintLevel === 1 ? 'Demander un autre indice' : univers.helpLabel}
            </Button>}
            {hintLevel >= 3 ? (
              <Button variant="ghost" size="sm" onClick={() => onDone(false)}>
                Continuer sans corriger
              </Button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
