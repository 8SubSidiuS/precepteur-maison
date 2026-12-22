'use client';

import { EchoExplanation } from './EchoExplanation';
import { eveningDayKey, frenchDayMonth } from '@/engines/daily-life/day-clock';
import { isUsableEcho, canReopenEcho } from '@/engines/daily-life/echo-scheduler';
import { consecutiveMisses, hintWasShown, previousExample, shownCard, shownStage } from '@/engines/daily-life/recall-series';
import { RecallHint, RecallQuestion, revealHint } from '@/ui/memory/RecallHint';
import { ApplyIdea } from '@/ui/memory/ApplyIdea';
import { CompareAttempts } from '@/ui/memory/CompareAttempts';
import { DemonstrationPanel } from '@/ui/memory/Demonstration';
import { MemoryPanel } from '@/ui/memory/MemoryPanel';
import type { Echo20sFlashChallenge } from '@/engines/daily-life/echo-scheduler';
import { examExampleFor } from '@/engines/daily-life/examExamples';
import { builtInLesson, examVisual } from '@/ui/memory/presets';

/**
 * Question éclair (« écho » à J+3, J+10, J+30) : une seule question, zéro écriture, un clic.
 * Elle fait ressurgir un truc vu il y a quelques jours pour l’ancrer durablement.
 * Le retour est doux : « C’est bien retenu » ou « Reprenons la question », jamais de sanction.
 */

import { motion } from 'framer-motion';
import { ArrowRight, BookOpen, Check, Lightbulb, Zap } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Echo20sResolutionResult } from '@/engines/daily-life/echo-scheduler';
import { firstDueEcho } from '@/engines/daily-life/practice-history';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useMotionTokens } from '@/ui/hooks';
import { Button, Card, Chip, Kbd, ReadAloudButton, Stamp, SubjectBadge, subjectFromLabel } from '@/ui/kit';
import { guillemets } from '@/ui/text';
import { EnglishAttempt, englishTask } from './EnglishAttempt';
import { NumberAttempt } from './NumberAttempt';
import { RetryGuidance } from './RetryGuidance';
import { isArithmetic } from '@/shared/agent/calculation-variants';
import { useChoiceHotkeys } from './shared';
import { cleanEchoQuestion, cleanOption, type CleanEcho } from './text';
import { legacyEchoStop } from './lesson-echoes';
import { StudyDocument } from '@/ui/lecons/StudyDocument';
import { useActiveLessonRecipient } from '@/ui/lecons/FamilyLessonProgress';
import { useFamilyCourses } from '@/ui/lecons/useFamilyLessons';

export function EchoQuestion({ echoId, onDone, onSkipUnavailable }: { echoId?: string; onDone?: () => void; onSkipUnavailable?: () => void }) {
  const byAge = useByAge();
  const motionTokens = useMotionTokens();
  const rootRef = useRef<HTMLDivElement>(null);
  const catalog = usePrecepteurStore((s) => s.echo20sCatalog);
  const results = usePrecepteurStore((s) => s.echo20sResultsMap);
  const requestHint = usePrecepteurStore(s=>s.requestEchoHint);
  const viewSolution = usePrecepteurStore(s => s.viewEchoSolution);
  const submit = usePrecepteurStore((s) => s.submitEcho20sAnswer);

  // L'écho demandé, sinon le premier qui attend ce soir. On le fige à l'ouverture : une fois
  // répondu, le premier « dû » change et la question ne doit pas sauter sous les yeux de l'enfant.
  const [firstDueId] = useState<string | undefined>(() => {
    const state = usePrecepteurStore.getState();
    return firstDueEcho(state.echo20sCatalog, state.echo20sResultsMap)?.echoId;
  });
  const activeId = echoId ?? firstDueId;
  const echo = useMemo(() => catalog.find((e) => e.echoId === activeId), [catalog, activeId]);
  const imported = Boolean(echo?.sourceMissionId || echo?.sourceLessonId?.startsWith('lecon-agent-'));
  const legacyId = imported && !echo?.lessonReview ? echo?.sourceLessonId : undefined;
  const local = usePrecepteurStore(s => legacyId ? s.importedLessons.find(l => l.lessonId === legacyId) : undefined);
  const recipient = useActiveLessonRecipient();
  const localStop = echo && local ? legacyEchoStop(echo, local) : undefined;
  const query = legacyId && !localStop && recipient ? '?' + recipient.query + '&id=' + encodeURIComponent(legacyId) : null;
  const family = useFamilyCourses(query);
  const remote = family?.courses.find(course => course.id === legacyId)?.lesson;
  const oldStop = localStop ?? (echo && remote ? legacyEchoStop(echo, remote) : undefined);
  const missingSource = Boolean(legacyId && !oldStop);
  const example = echo && !imported && examExampleFor(echo.echoId,echo.question20sFr);
  const review: Echo20sFlashChallenge['lessonReview'] = example ? {summary:example[3]} : echo?.lessonReview ?? (oldStop && { summary: oldStop.visibleSummary, support: oldStop.support, memoryAid: oldStop.memoryAid });

  const promptKey = JSON.stringify([activeId,echo?.contentRevision,echo?.promotedOnIso,echo?.question20sFr]);
  const [picked, setPicked] = useState<{ key:string; optionId: string; result: Echo20sResolutionResult } | null>(null);
  const answer = picked?.key === promptKey ? picked : null;
  // La question vient de s'afficher : on démarre la mesure (jamais montrée à l'enfant).
  const [openedAt, setOpenedAt] = useState(() => performance.now());
  useEffect(() => {
    setOpenedAt(performance.now());
    setPicked(null);
  }, [promptKey]);

  const cleaned = useMemo<CleanEcho | null>(() => {
    if (!echo) return null;
    return imported ? { question: oldStop?.fogQuestionPrompt ?? echo.question20sFr } : cleanEchoQuestion(echo.question20sFr);
  }, [echo, imported, oldStop]);
  const options = useMemo(() => (echo?.options ?? []).map(option => {
    const label = imported ? { text: option.labelFr, note: undefined } : cleanOption(option.labelFr);
    return { id: option.id, isCorrect: option.isCorrect, feedback: option.feedback, ...label };
  }), [echo, imported]);
  const today = eveningDayKey(new Date());
  const reading = !!echo && !answer && canReopenEcho(echo, results[echo.echoId], today);
  const alreadyDone = !!echo && !answer && !reading && (!!results[echo.echoId] || !!echo.solutionOnIso);
  const quiet = usePrecepteurStore(s=>s.energyCheckin==='BIVOUAC_LOW' || s.lastRemoteTrigger?.uiMutationDirective==='COMPRESS_TEXT_1_LINE');
  const revealChoices = usePrecepteurStore(s=>s.revealEchoChoices);
  const card = echo && shownCard(echo);
  const [hiddenHint, hideHint] = useState<string>();
  const usedHint = !answer && echo && hintWasShown(echo);
  const hint = usedHint && !quiet && hiddenHint !== promptKey ? card : undefined;
  const englishCard=echo?.subject==='Anglais' && card &&
    ['Le présent simple à la troisième personne','Les possessifs his et her','Fréquence en anglais'].includes(echo.practice?.notion ?? '');
  const task=englishCard && englishTask(cleaned?.question ?? '',options);
  const showChoices=quiet || task==='choice';
  const recallFirst = !!echo?.series && !showChoices && !answer && !echo.choicesSeen;
  useEffect(()=>{
    if (showChoices && echo?.series && !echo.choicesSeen && !answer && !reading && !alreadyDone) revealChoices(echo);
  },[showChoices,echo,answer,reading,alreadyDone,revealChoices]);
  const pair = answer && echo && !quiet ? previousExample(echo) : undefined;
  const correction = useRef<HTMLParagraphElement>(null);
  const showCorrection = Boolean(answer && card);
  useEffect(() => {
    // Ouvrir la correction sur son titre, même si elle dépasse la hauteur du téléphone.
    if (showCorrection) correction.current?.focus();
  }, [showCorrection, promptKey]);
  const choices = useRef<HTMLDivElement>(null);
  const clue = useRef<HTMLDivElement>(null);
  const problem = useRef<HTMLDivElement>(null);
  const requested = useRef<'choices' | 'hint' | 'close' | null>(null);
  const hintButton = useRef<HTMLButtonElement>(null);
  // Une reprise ou une synchronisation n’a pas à déplacer le regard.
  useLayoutEffect(() => {
    const action = requested.current;
    requested.current = null;
    if (action === 'hint' && hint && problem.current && clue.current) {
      clue.current.focus({preventScroll:true});
      revealHint(problem.current, clue.current);
    } else if (action === 'choices') {
      choices.current?.querySelector('button')?.focus();
    } else if (action === 'close') {
      hintButton.current?.focus();
    }
  }, [hint, recallFirst, promptKey]);
  const blocked = echo?.completedStatus !== 'DUE_TONIGHT' || reading || answer !== null || alreadyDone || missingSource;
  const locked = blocked || recallFirst;
  const numeric=recallFirst && isArithmetic(echo?.practice?.notion) && card && /^\d+(?:[.,]\d+)?$/u.test(card.answer);
  const english=recallFirst && englishCard;
  const pick = (optionId: string, producedNumber=false, producedEnglish?:'written'|'spoken') => {
    if (!echo || blocked || (recallFirst && !producedNumber && !producedEnglish)) return;
    const elapsed = Math.max(400, Math.round(performance.now() - openedAt));
    const result = submit({ echoId: echo.echoId, selectedOptionId: optionId, responseTimeMs: elapsed, ...(producedNumber ? {producedNumber} : producedEnglish ? {producedEnglish} : {pickedChoice:true}) });
    if (result) setPicked({ key:promptKey, optionId, result });
  };

  useChoiceHotkeys(options.length, (index) => options[index] && pick(options[index].id), !locked, rootRef);

  if (echo && !isUsableEcho(echo)) return <Card>
    <p>Cette question doit être vérifiée. Tu peux passer.</p>
    {onDone && <Button onClick={onDone}>Continuer</Button>}
  </Card>;

  // Un ancien lien direct ne doit pas montrer la première situation avant sa date.
  if (echo?.series && !answer && !reading && !alreadyDone && echo.completedStatus !== 'DUE_TONIGHT') {
    return <Card className="space-y-3">
      <p role="status">Cette question sera proposée un autre jour.</p>
      {onDone && <Button onClick={onDone}>Fermer</Button>}
    </Card>;
  }

  // Rien à revoir (ou écho introuvable) : un mot gentil et on repart.
  if (!echo || !cleaned || alreadyDone) {
    return (
      <Card tone="kelp" className="space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <Stamp label="Fait" sublabel="question éclair" tone="kelp" />
          <p className="reading text-[1.05rem] text-ink">
            {echo ? 'Cette question éclair est déjà faite.' : 'Pas de question éclair pour ce soir.'}
          </p>
        </div>
        {onDone ? (
          <Button variant="primary" size="lg" onClick={onDone} autoFocus>
            D’accord
          </Button>
        ) : null}
      </Card>
    );
  }

  if (missingSource) return <Card className="space-y-3">
    <p role="status">{query && !family ? 'Je cherche la leçon de cette question…' : 'Je ne retrouve pas la leçon de cette question. Tu peux passer à la suite.'}</p>
    {onDone && <Button onClick={onSkipUnavailable ?? onDone}>Passer cette question</Button>}
  </Card>;

  const offerHint = card?.hint && !answer && !hint && !quiet && echo.completedStatus === 'DUE_TONIGHT' && echo.promotedOnIso
    ? <Button ref={hintButton} variant={recallFirst ? 'secondary' : 'ghost'} size={recallFirst ? 'md' : 'sm'}
        icon={<Lightbulb/>} onClick={()=>{
          requested.current = 'hint';
          hideHint(undefined);
          if (!usedHint) requestHint(echo.echoId);
        }}>Un indice</Button> : null;
  const correct = options.find((o) => o.isCorrect);
  const chosen = answer ? options.find((o) => o.id === answer.optionId) : undefined;
  const wasRight = Boolean(chosen?.isCorrect);
  const misses = !wasRight && answer ? consecutiveMisses(echo) : 0;
  const memory = example ? examVisual(echo.echoId,echo.question20sFr) : review?.memoryAid ?? (!imported && echo.sourceLessonId &&
    echo.echoId.startsWith('echo-' + echo.sourceLessonId + '-e')
    ? builtInLesson(echo.sourceLessonId, Number(echo.echoId.split('-e').at(-1))) : undefined);
  if (reading && correct) {
    return <EchoExplanation key={promptKey + today} echo={echo} question={cleaned.question} answer={correct.text}
      review={review} memory={memory} quiet={quiet} today={today} onDone={onDone} />;
  }

  const allowSolution = !answer && correct && (echo.sourceLessonId || echo.sourceMissionId)
    && echo.promotedOnIso === today && echo.completedStatus === 'DUE_TONIGHT'
    && (!recallFirst || usedHint || echo.series?.paired);

  return (
    <div ref={rootRef} className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="lilac" icon={<Zap />}>
          Question éclair
        </Chip>
        <SubjectBadge subject={subjectFromLabel(echo.subject)} ownLabel={echo.subjectLabel} short />
        {cleaned.seenAgo ? <Chip tone="plain">{cleaned.seenAgo[0].toUpperCase() + cleaned.seenAgo.slice(1)}</Chip> : null}
      </div>

      <div ref={problem} className="scroll-mt-2 space-y-2">
        <h3 className="reading whitespace-pre-wrap break-words text-[1.35rem] leading-snug text-ink">
          <RecallQuestion question={cleaned.question} clue={hint} />
        </h3>
        {!imported && /frise thermométrique/iu.test(cleaned.question) ? (
          <p className="rounded-btn border border-line bg-raised px-3 py-1.5 text-[0.88rem] text-ink-soft">
            Une frise thermométrique ressemble à un thermomètre : plus on monte, plus le nombre est grand.
          </p>
        ) : !imported && /figure de style\s*\/\s*ruse/iu.test(cleaned.question) ? (
          <p className="rounded-btn border border-line bg-raised px-3 py-1.5 text-[0.88rem] text-ink-soft">
            Indice : on cherche le nom de l’astuce quand un même mot a deux sens différents.
          </p>
        ) : null}
        <ReadAloudButton
          language={echo.questionLanguage}
          text={echo.series && !recallFirst && !answer ? [cleaned.question, ...options.map(o => o.text)] : cleaned.question}
          about={echo.series && !recallFirst && !answer ? "la question et les choix" : "la question"}
          autoRead={!answer && !alreadyDone && !missingSource && (!echo.series || recallFirst || quiet)}
        />
        {!recallFirst && offerHint ? offerHint : !numeric && !english && !hint && !(answer && echo.series) && <p className="text-[0.9rem] text-ink-soft">
          {recallFirst ? 'Essaie de trouver la réponse dans ta tête.' : echo.series ? 'Choisis ta réponse.' : review?.support ? 'Regarde le document, puis choisis ta réponse.' : byAge({
            explorateur: 'Revoir cette idée aide ta mémoire. Pas besoin d’écrire : touche la réponse.',
            aventurier: 'Revoir une idée après quelques jours t’aide à la retenir. Un clic suffit.',
            pilote: 'Revoir une idée aide à la retenir. Un clic suffit.',
          })}
        </p>}
        {hint && <div ref={clue} tabIndex={-1} role="status" className="rounded-btn bg-hint-soft p-3 text-ink">
          <RecallHint card={hint}>
            <Button size="sm" variant="ghost" onClick={() => {
              requested.current = 'close';
              hideHint(promptKey);
            }}>Cacher l’indice</Button>
          </RecallHint>
        </div>}
      </div>
      {review?.support && <StudyDocument support={review.support} />}
      {english && correct ? <div className="space-y-2">
        <EnglishAttempt key={promptKey} question={cleaned.question} options={options} disabled={blocked}
          onPick={(id,method)=>pick(id,false,method)}
          onChoices={()=>{requested.current='choices';revealChoices(echo);}}/>
        {offerHint}
      </div> : numeric && correct ? <div className="space-y-2">
        <NumberAttempt key={promptKey} answer={correct.text} disabled={blocked}
          onCheck={ok=>pick(ok ? correct.id : '__wrong_number__',true)}
          onChoices={()=>{requested.current='choices';revealChoices(echo);}}/>
        {offerHint}
      </div> : recallFirst ? <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={()=>{
          requested.current = 'choices';
          revealChoices(echo);
        }}>Voir les choix</Button>
        {offerHint}
      </div> : <div ref={choices} role="group" aria-label="Les réponses possibles" className="grid grid-cols-1 gap-3">
        {options.map((option, index) => {
          const isChosen = answer?.optionId === option.id;
          const showRight = answer !== null && option.isCorrect;
          return (
            <button
              key={option.id}
              type="button"
              disabled={locked}
              onClick={() => pick(option.id)}
              aria-pressed={isChosen}
              className={cn(
                'tap flex w-full cursor-pointer items-center gap-3 rounded-btn border-2 px-4 py-3.5 text-left text-[1.05rem] font-medium transition-colors',
                'disabled:cursor-default',
                showRight
                  ? 'border-kelp bg-kelp-soft text-ink'
                  : isChosen
                    ? 'border-hint/60 bg-hint-soft text-ink'
                    : answer
                      ? 'border-line bg-surface text-ink-soft opacity-70'
                      : 'border-line bg-raised text-ink shadow-soft hover:border-accent hover:bg-accent-soft/60'
              )}
            >
              {showRight ? (
                <Check className="size-5 shrink-0 text-kelp" strokeWidth={3} aria-hidden="true" />
              ) : answer ? null : (
                <Kbd className="hidden shrink-0 sm:inline-flex">{index + 1}</Kbd>
              )}
              <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{option.text}</span>
            </button>
          );
        })}
      </div>}

      {allowSolution && <Button variant="ghost" size="sm" icon={<BookOpen />} onClick={() => viewSolution(echo)}>
        Voir la solution sans répondre
      </Button>}

      {answer ? (
        <motion.div
          role="status"
          initial={motionTokens.calm ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: motionTokens.base }}
        >
          <Card tone={wasRight ? 'kelp' : 'wax'} className={cn('space-y-4', card && 'max-sm:px-2')}>
            <div className="flex flex-wrap items-center gap-4">
              {wasRight && !imported && !card ? <Stamp label="Retenu" sublabel="question éclair" tone="kelp" /> : null}
              <div className="min-w-0 space-y-1">
                <p ref={correction} tabIndex={card ? -1 : undefined}
                  className="flex scroll-mt-16 items-center gap-2 font-display text-[1.3rem] text-ink outline-none">
                  {wasRight ? null : <Lightbulb className="size-5 text-hint" aria-hidden="true" />}
                  {imported || card ? (wasRight ? 'Bonne réponse' : 'Reprenons la question') : wasRight ? 'C’est bien retenu' : 'Reprenons la question'}
                </p>
                {review ? <>
                  {!wasRight && chosen?.feedback && chosen.feedback!==review.summary && <p className="reading">{chosen.feedback}</p>}
                  {!wasRight && <p>La réponse est {guillemets(correct?.text ?? '')}.</p>}
                  <p className="reading whitespace-pre-wrap break-words">{review.summary}</p>
                  <ReadAloudButton partLanguages={!echo.series && echo.answerLanguage && correct ? [echo.answerLanguage] : undefined}
                    text={echo.series
                    ? [...(!wasRight && chosen?.feedback ? [chosen.feedback] : []), ...(correct ? [correct.text] : []), review.summary]
                    : echo.answerLanguage && correct ? [correct.text,review.summary] : review.summary} about="l’explication de la leçon" />
                </> : wasRight ? (
                  <p className="text-[0.98rem] text-ink-soft">
                    {answer.result?.farTransferValidated
                      ? 'Tu as reconnu l’idée dans un autre exemple. Bien vu.'
                      : 'Tu te souviens de ce que tu as vu l’autre jour.'}
                  </p>
                ) : (
                  <p className="reading text-[1.02rem] text-ink">
                    C’est {guillemets(correct?.text ?? '')}{correct?.note && /^car\b/iu.test(correct.note) ? `, ${correct.note}` : ''}.
                    Tu reverras bientôt cette question.
                  </p>
                )}
              </div>
            </div>
            {card && !quiet && <DemonstrationPanel key={promptKey} model={card.demonstration} />}
            {!quiet && misses>=2 && <RetryGuidance echo={echo} />}
            {pair && card && <CompareAttempts key={'compare-' + promptKey} current={card} {...pair} />}
            {card && !quiet && !(pair && card.demonstration) && <ApplyIdea key={'apply-' + promptKey} item={card} />}
            {card && (!wasRight || answer.result.hadEpistemicHesitation) && !quiet &&
              <p className="text-sm text-ink-soft">{misses >= 3 && echo.dueOnIso
                ? 'On fait une pause. Tu pourras réessayer à partir du '+frenchDayMonth(echo.dueOnIso)+'.'
                : shownStage(echo)?.retry
                ? 'Tu pourras réessayer avec un autre exemple dès demain.'
                : 'Tu pourras réessayer cette question dès demain.'}</p>}
            <MemoryPanel item={memory} />
            {onDone ? (
              <Button variant="primary" size="lg" iconRight={<ArrowRight />} onClick={onDone} hint={card ? undefined : 'Entrée'} autoFocus={!card}>
                {card ? 'Continuer' : wasRight ? 'Suite' : 'J’ai compris'}
              </Button>
            ) : null}
          </Card>
        </motion.div>
      ) : null}
    </div>
  );
}
