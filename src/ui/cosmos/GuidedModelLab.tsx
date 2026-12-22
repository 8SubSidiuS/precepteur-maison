'use client';

import Link from 'next/link';
import { DiscoveryCompare } from './DiscoveryCompare';
import { FirstDiscovery, type DiscoveryGraphic } from './FirstDiscovery';
import { earlierOrbitDiscovery, firstDiscoveries } from './firstDiscoveries';
import { filmEnd } from './SkyPlayback';
import { LessonSketch } from './LessonSketch';
import type { ObservatoryLab } from './ObservatoryNavigation';
import { useId, useRef, useState, type ComponentType } from 'react';
import { Button, Card } from '@/ui/kit';
import { useAgeUi } from '@/ui/age';
import { useToolDraft, useToolDraftStore } from '@/ui/outils/useToolDraft';

type Question = { prompt: string; choices: [string, string, string] };
export interface ModelGuide {
  intro: string;
  predict: Question;
  test: string;
  observation: string;
  compare: Question;
  correct: number;
  hint: string;
  conclusion: string;
  retryHints: Partial<Record<number, string>>;
  caseDraftKeys?: { practice: string; comparison: string };
}

interface Progress {
  discovery?: boolean;
  orbitLesson?: 'attraction';
  after?: boolean;
  andromedaFrame?: number;
  step: 'predict' | 'test' | 'compare' | 'done';
  prediction: number | null;
  changed: boolean;
  answer: number | null;
}
const START: Progress = { step: 'predict', prediction: null, changed: false, answer: null };
function isChoice(value: unknown) {
  return value === null || value === 0 || value === 1 || value === 2;
}
function isProgress(raw: unknown): raw is Progress {
  if (!raw || typeof raw !== 'object') return false;
  const data = raw as Partial<Progress>;
  return ['predict', 'test', 'compare', 'done'].includes(String(data.step)) &&
    (data.andromedaFrame === undefined || (Number.isFinite(data.andromedaFrame) && data.andromedaFrame >= 0 && data.andromedaFrame <= filmEnd)) &&
    typeof data.changed === 'boolean' && isChoice(data.prediction) && isChoice(data.answer);
}

export function modelProgressLabel(raw: unknown) {
  if (!isProgress(raw)) return undefined;
  if (raw.step === 'done') return 'Terminé';
  if (raw.step !== 'predict' || raw.prediction !== null) return 'À reprendre';
}

export function GuidedModelLab({ prefix, topic, guide: info, Lab, Graphic, indexHref }: {
  Graphic: DiscoveryGraphic;
  topic: ObservatoryLab;
  indexHref: string;
  prefix: string;
  guide: ModelGuide;
  Lab: ComponentType<{ guided?: boolean; exercise?: boolean; onManipulate?: () => void }>;
}) {
  const [progress, setProgress] = useToolDraft(prefix + 'progression', START, isProgress);
  const { band } = useAgeUi();
  const [firstCase, showFirstCase] = useState(false);
  const [replayClue, setReplayClue] = useState<string | null>(null);
  const [caseRun, setCaseRun] = useState(0);
  const stageTitle = useRef<HTMLHeadingElement>(null);
  const compare = progress.step === 'compare', predicting = progress.step === 'predict';
  const questionId = useId();
  const modelId = useId();
  const question = predicting ? info.predict : info.compare;
  function move(next: Progress) {
    showFirstCase(false);
    setReplayClue(null);
    setProgress(next);
    requestAnimationFrame(() => stageTitle.current?.focus());
  }
  function restart() {
    const store = useToolDraftStore.getState();
    Object.keys(store.drafts).filter((key) => key.startsWith(prefix)).forEach(store.clearDraft);
    if (info.caseDraftKeys) Object.values(info.caseDraftKeys).forEach(store.clearDraft);
    move(START);
  }

  function retryCase() {
    const comparing = progress.step === 'compare';
    const keys = info.caseDraftKeys ?? { practice: prefix + 'pratique', comparison: prefix + 'comparaison' };
    const key = comparing ? keys.comparison : keys.practice;
    const store = useToolDraftStore.getState();
    Object.keys(store.drafts).filter(id => id === key || id.startsWith(key + '/')).forEach(store.clearDraft);
    showFirstCase(false);
    setReplayClue(comparing && progress.answer !== null ? info.retryHints[progress.answer] ?? null : null);
    setCaseRun(n => n + 1);
    setProgress({ ...progress, answer: null, changed: comparing });
    requestAnimationFrame(() => document.getElementById(modelId)?.focus());
  }

  // Keep an existing workshop in the edition in which the prediction was made.
  const fresh = progress.step === 'predict' && progress.prediction === null;
  if (progress.discovery || (fresh && progress.discovery !== false)) {
    const earlierPassages = topic === 'orbites' && progress.discovery === true && progress.prediction !== null && !progress.orbitLesson;
    const lesson = earlierPassages ? earlierOrbitDiscovery : firstDiscoveries[topic];
    const done = progress.step === 'done';
    const after = progress.after ?? false;
    const snapshots = <DiscoveryCompare topic={topic} Graphic={Graphic} earlierPassages={earlierPassages} />;
    return <Card as="section" tone="raised" aria-label="Parcours guidé" className="space-y-2.5 p-3.5 sm:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 ref={stageTitle} tabIndex={-1} className="cosmos-anchor text-lg font-semibold sm:text-xl">
          {done ? 'Atelier terminé' : lesson.question}</h2>
        {!done && <p className="rounded-chip bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-ink">{predicting ? '1 sur 3 · Imagine' : compare && after ? '3 sur 3 · Explique ce que tu vois' : '2 sur 3 · Fais l’essai'}</p>}
      </div>
      {predicting && (
        <div className="guided-discovery-layout">
          <FirstDiscovery guided earlierPassages={earlierPassages} topic={topic} Graphic={Graphic} after={false} />
          <div className="grid content-start gap-2">
            <p className="text-sm leading-snug text-ink-soft">{lesson.context}</p>
            <fieldset className="guided-answers"><legend>{lesson.guess}</legend>
              {lesson.choices.map((choice, i) => <Button key={choice} size="sm" variant="soft"
                aria-pressed={progress.prediction === i} onClick={() => setProgress({ ...progress, discovery: true, orbitLesson: topic === 'orbites' && !earlierPassages ? 'attraction' : undefined, prediction: i })}>{choice}</Button>)}
            </fieldset>
            <p className="text-xs text-ink-soft">{progress.prediction === null
              ? 'Choisis ce que tu imagines. Tu pourras vérifier ton idée.'
              : 'Tu peux changer d’idée ou tester celle que tu as choisie.'}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button disabled={progress.prediction === null} onClick={() => move({ ...progress, step: 'test' })}>Tester ma prédiction</Button>
              {fresh && <button type="button" className="tap inline-flex min-h-11 items-center text-sm text-ink-soft underline" onClick={() => move({ ...START, discovery: false })}>Faire l’atelier avec les mesures</button>}
            </div>
          </div>
        </div>
      )}
      {!predicting && !done && <div className="guided-discovery-layout">
        {topic === 'm31' ? <Graphic key={caseRun} after={after} frame={progress.andromedaFrame} onFilmFrame={frame => {
          const reachedEnd = frame === filmEnd;
          setProgress(p => ({ ...p, andromedaFrame: frame, after: reachedEnd, changed: p.changed || reachedEnd, step: reachedEnd ? 'compare' : 'test' }));
        }} /> : <FirstDiscovery guided earlierPassages={earlierPassages} topic={topic} Graphic={Graphic} after={after} onChange={next => setProgress({
          ...progress, after: next, changed: progress.changed || next, step: next ? 'compare' : 'test',
        })} />}
        <div className="grid content-start gap-2.5">
          {progress.prediction !== null && <p className="text-sm text-ink-soft"><strong>Ton idée de départ</strong> · {lesson.choices[progress.prediction]}</p>}
          {after && compare && snapshots}
          {after && compare ? <fieldset className="guided-answers"><legend>{lesson.check}</legend>
            {lesson.answers.map((answer, i) => <Button size="sm" variant="soft" key={answer}
              aria-pressed={progress.answer === i} onClick={() => setProgress({ ...progress, answer: i })}>{answer}</Button>)}
            {progress.answer !== null && <div role="status" className="guided-clue">
              <p>{progress.answer === lesson.correct ? lesson.why : lesson.retryHints[progress.answer]}</p>
              {progress.answer !== lesson.correct && <p>Choisis une autre réponse ou rejoue les deux vues.</p>}
            </div>}
            {progress.answer !== null && progress.answer !== lesson.correct
              && <Button variant="secondary" onClick={() => {
                if (topic === 'm31') setCaseRun(n => n + 1);
                move({ ...progress, andromedaFrame: undefined, answer: null, after: false, step: 'test' });
              }}>Rejouer les deux vues</Button>}
            <Button disabled={progress.answer !== lesson.correct} onClick={() => move({ ...progress, step: 'done' })}>Terminer cet atelier</Button>
          </fieldset> : topic === 'm31' ? <p>Avance le film jusqu’à la fin, puis compte combien de centres il reste sur chaque carte.</p> : null}
        </div>
      </div>}
      {done && <><p>{lesson.why}</p>
        {snapshots}
        <details><summary className="tap inline-flex min-h-11 cursor-pointer items-center font-semibold">Retrouver ma prédiction</summary>
          <p>{lesson.guess}</p><p><strong>Ton choix</strong> · {lesson.choices[progress.prediction ?? 0]}</p>
          <FirstDiscovery guided earlierPassages={earlierPassages} topic={topic} Graphic={Graphic} after />
        </details>
        <div className="flex flex-wrap items-center gap-3"><Link className="tap inline-flex min-h-11 items-center font-semibold text-accent underline" href={indexHref}>Choisir un autre atelier</Link>
          <Button variant="soft" onClick={restart}>Recommencer cet atelier</Button></div>
      </>}
    </Card>;
  }

  const showModel = compare || progress.step === 'test';
  const comparison = progress.prediction !== null && <div className="space-y-2 border-l-2 border-accent pl-3">
    <p className="text-sm text-ink-soft">{info.predict.prompt}</p>
    <p><strong>Ton idée de départ</strong> · {info.predict.choices[progress.prediction]}</p>
    <p><strong>Ce que tu peux vérifier</strong> · {info.observation}</p>
  </div>;
  return <div className={showModel ? 'grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]' : 'space-y-3'}>
    <Card as="section" tone="raised" className={showModel ? 'space-y-2.5 p-3.5 lg:sticky lg:top-16' : 'space-y-3 p-3.5 sm:p-4'} aria-label="Parcours guidé">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={questionId} className="cosmos-anchor text-lg font-semibold sm:text-xl" ref={stageTitle} tabIndex={-1}>
          {{predict: 'Ta prédiction', test: 'À toi de manipuler', compare: 'Compare les deux essais', done: 'Atelier terminé'}[progress.step]}
        </h2>
        {progress.step !== 'done' && <p className="rounded-chip bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-ink">Étape {predicting ? 1 : compare ? 3 : 2} sur 3</p>}
      </div>
      {predicting && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <LessonSketch topic={topic} />
          <div className="space-y-2.5">
            <p className="text-sm text-ink-soft">{info.intro}</p>
            <p className="font-medium">{question.prompt}</p>
            <div role="group" aria-label="Idées pour la prédiction" className="flex flex-wrap gap-2">
              {question.choices.map((choice, index) => <Button key={choice} size="sm" variant="soft" className="aria-pressed:border-accent aria-pressed:underline"
                aria-pressed={progress.prediction === index}
                onClick={() => {
                  setReplayClue(null);
                  setProgress({ ...progress, prediction: index });
                }}>{choice}</Button>)}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button disabled={progress.prediction === null} onClick={() => move({ ...progress, step: 'test' })}>Tester ma prédiction</Button>
              {fresh && <button type="button" className="tap inline-flex min-h-11 items-center text-sm text-ink-soft underline" onClick={() => move({ ...START, discovery: true })}>Revenir à la première expérience</button>}
            </div>
            {band === 'explorateur' && <p className="text-xs text-ink-soft">Choisis ce que tu imagines. Tu pourras ensuite essayer.</p>}
          </div>
        </div>
      )}
      {compare && <>
        <p>{question.prompt}</p>
        <div role="group" aria-label="Réponses à la comparaison" className="flex flex-wrap gap-2">
          {question.choices.map((choice, index) => <Button key={choice} size="sm" variant="soft" className="aria-pressed:border-accent aria-pressed:underline"
            aria-pressed={progress.answer === index}
            onClick={() => {
              setReplayClue(null);
              setProgress({ ...progress, answer: index });
            }}>{choice}</Button>)}
        </div>
        <a className="tap inline-flex min-h-11 items-center text-sm font-semibold text-accent underline lg:sr-only" href={`#${modelId}`}>Revoir l’expérience</a>
        {progress.answer !== null && <div className="guided-clue" role="status">{progress.answer === info.correct
          ? <p>{info.conclusion}</p>
          : <><p>{info.retryHints[progress.answer] ?? info.hint}</p><p>Tu peux choisir une autre réponse ou refaire le second essai.</p></>}</div>}
        {progress.answer !== null && progress.answer !== info.correct && <Button variant="secondary" onClick={retryCase}>Refaire le second essai</Button>}
        <Button disabled={progress.answer !== info.correct} onClick={() => move({ ...progress, step: 'done' })}>Terminer cet atelier</Button>
      </>}
      {progress.step === 'test' && <>
        <p className="text-sm">Ta prédiction · <strong>{info.predict.choices[progress.prediction ?? 0]}</strong></p>
        <p className="text-sm text-ink-soft">{info.test}</p>
        <a className="tap inline-flex min-h-11 items-center text-sm font-semibold text-accent underline lg:sr-only" href={`#${modelId}`}>Aller à l’expérience</a>
        <Button disabled={!progress.changed} onClick={() => move({ ...progress, step: 'compare' })}>Faire le second essai</Button>
        {progress.changed && <details className="text-sm">
          <summary className="tap inline-flex min-h-11 cursor-pointer items-center font-semibold text-accent underline">Vérifier mon idée</summary>
          <p>{info.observation}</p>
        </details>}
      </>}
      {progress.step === 'done' && <>
        <p>{info.conclusion}</p>
        {comparison && <details><summary className="tap inline-flex min-h-11 cursor-pointer items-center font-semibold">Retrouver ma prédiction</summary>{comparison}</details>}
        <div className="flex flex-wrap items-center gap-3">
          <Link className="tap inline-flex min-h-11 items-center font-semibold text-accent underline" href={indexHref}>Choisir un autre atelier</Link>
          <Button variant="soft" onClick={restart}>Recommencer cet atelier</Button>
        </div>
      </>}
    </Card>
    {showModel && <div id={modelId} tabIndex={-1} aria-label={compare ? (firstCase ? 'Premier essai' : 'Second essai') : 'Expérience à manipuler'} role="region" className="cosmos-anchor min-w-0 space-y-3">
      {!compare && <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-soft">{progress.changed ? 'Tu peux maintenant faire le second essai.' : 'Essaie le réglage demandé.'}</p>
        <Button size="sm" variant="soft" onClick={retryCase}>Reprendre les réglages de départ</Button>
      </div>}
      {compare && <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">{firstCase ? 'Ton premier essai' : 'Le second essai'}</h3>
          <p className="text-sm text-ink-soft">{firstCase ? info.test : replayClue ?? info.hint}</p>
        </div>
        <Button size="sm" variant="soft" onClick={() => {
          showFirstCase(!firstCase);
          requestAnimationFrame(() => document.getElementById(modelId)?.focus());
        }}>{firstCase ? 'Revenir au second essai' : 'Revoir mon premier essai'}</Button>
      </div>}
      <Lab key={(compare && !firstCase ? 'comparison' : 'practice') + caseRun} guided exercise={compare && !firstCase}
        onManipulate={() => { if (!progress.changed && progress.step === 'test') setProgress({ ...progress, changed: true }); }} />
      {compare && (
        <div className="guided-next-action lg:sr-only">
          <a className="tap inline-flex min-h-11 items-center rounded-btn border border-line bg-surface px-3 font-semibold text-accent underline" href={`#${questionId}`}>Revenir à la question</a>
        </div>
      )}
    </div>}
  </div>;
}
