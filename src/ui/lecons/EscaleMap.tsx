'use client';

/**
 * Temps 1 — la carte d'escales. L'enfant parcourt 3 ou 4 escales posées sur une carte, une à la fois,
 * et repère les mots en jaune : ce sont eux qui se cacheront dans le brouillard au temps suivant.
 * Un seul mot pour l'objet à tous les âges : « escale » (Tome 14, B-18 : le palier 6-8 ans disait « île » à côté d'« escale »).
 */

import { DiscoveryPrompt, DiscoveryExtra } from '@/ui/memory/Discovery';
import { introductions } from '@/shared/agent/discovery-examples';
import { StudyDocument } from '@/ui/lecons/StudyDocument';
import type { Bend } from '@/engines/lesson-visual/line-robot';
import type { SpatialLessonStopover } from '@/engines/scaffolding-6e/spatial-lesson-map';
import { LessonVisualExercise } from '@/ui/lecons/LessonVisualExercise';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Check, ChevronDown, Map as MapIcon } from 'lucide-react';
import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { stopRepeatedClick } from '@/ui/bienvenue/clicks';
import { useEnterKey } from '@/ui/bienvenue/keys';
import { escaleSpokenText, withFinalStop } from '@/shared/agent/lesson-fiche';
import { useStudyPin } from '@/ui/shell/useStudyPin';
import { cn } from '@/ui/cn';
import { useMotionTokens } from '@/ui/hooks';
import { FondDeCarte } from '@/ui/illustrations/atelier';
import { Button, ButtonLink, Card, Eyebrow, ReadAloudButton } from '@/ui/kit';
import type { PlayableLesson } from './data';
import { EtudeEscale, peintureEscale } from './EtudeEscale';
import { IllustrationCours } from './IllustrationCours';
import { MapCanvas } from './MapCanvas';
import { StageHeading } from './parts';
import { FicheExtras, KeyPointBox, LessonObjective } from './FicheParts';
import { ESCALE_INTRO, stopKeywordSegments, stopoverTag, stopoverTitle } from './text';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';
import { ReadingText } from '@/ui/reading/ReadingText';
import { SelectedLessonText } from './SelectedLessonText';
import { mapRevision } from './resumePoint';
import type { MapBookmark } from './useLessonProgress';
import { EnglishPractice, practiceLines } from './EnglishPractice';
import { PronunciationButton, stopPronunciation } from './PronunciationButton';
import { SummaryWithPronunciation, summaryPronunciation } from './pronunciation-summary';

function BarreEscales({
  stopovers,
  selected,
  visited,
  onSelect,
  preserveLabels = false,
}: {
  stopovers: SpatialLessonStopover[];
  selected: number;
  visited: ReadonlySet<number>;
  onSelect: (index: number) => void;
  preserveLabels?: boolean;
}) {
  const next = stopovers.findIndex((_, index) => !visited.has(index));
  return (
    <div className="space-y-1.5" role="region" aria-label="Carte du parcours des escales">
      <div className="relative overflow-hidden rounded-card border border-line/70 px-2.5 py-2 shadow-soft sm:px-3.5">
        <FondDeCarte univers="traversee" ilots={[]} rose="right-2 top-1/2 -translate-y-1/2 size-8 opacity-35" />
        <div className="lesson-stops relative z-[2] gap-1.5">
          {stopovers.map((stop, index) => {
            const isSelected = index === selected;
            const isVisited = visited.has(index);
            const isNext = index === next && !isSelected;
            const walked = index > 0 && visited.has(index - 1) && isVisited;
            const tag = preserveLabels ? stop.bridgeDeckLabel : stopoverTag(stop.bridgeDeckLabel);
            return (
              <Fragment key={stop.stopoverNumber}>
                {index > 0 ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'hidden shrink-0',
                      walked ? 'border-accent' : 'border-t-2 border-dashed border-ink-soft/60'
                    )}
                  />
                ) : null}
                <button
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`Escale ${index + 1} sur ${stopovers.length} : ${tag}${isVisited ? ', déjà vue' : ''}`}
                  onClick={() => onSelect(index)}
                  className={cn(
                    'tap group relative flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-btn border-2 px-2.5 py-1.5 text-left shadow-soft transition-colors focus-visible:outline-accent',
                    isSelected
                      ? 'border-accent-deep bg-accent text-on-accent'
                      : isNext
                        ? 'border-dashed border-accent bg-raised/95 text-ink hover:bg-raised'
                        : isVisited
                          ? 'border-kelp bg-raised/95 text-ink hover:bg-raised'
                          : 'border-dashed border-ink-soft/70 bg-raised/90 text-ink hover:bg-raised'
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'flex size-6 shrink-0 items-center justify-center rounded-full border-2 font-display text-xs leading-none sm:size-7 sm:text-sm',
                      isSelected
                        ? 'border-on-accent/40 bg-accent-deep/25 text-on-accent'
                        : isVisited
                          ? 'border-kelp bg-kelp-soft text-ink'
                          : 'border-dashed border-ink-soft bg-surface text-ink'
                    )}
                  >
                    {stop.stopoverNumber}
                  </span>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere] text-[0.8rem] font-semibold leading-tight sm:text-[0.86rem]">
                    {tag}
                  </span>
                  {isVisited && !isSelected ? (
                    <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded-full bg-kelp text-on-kelp">
                      <Check className="size-3.5" strokeWidth={3} />
                    </span>
                  ) : null}
                </button>
              </Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function EscaleMap({ lesson, tempsLabel, onDone, onTextEngage, bookmark, onVisit }: { lesson: PlayableLesson; tempsLabel: string; onDone: () => void;
  bookmark?: MapBookmark; onVisit?: (bookmark: MapBookmark) => void;
  onTextEngage?: (close: () => void) => () => void }) {
  const motionTokens = useMotionTokens();
  const imported = Boolean(lesson.provenance) || lesson.lessonId.startsWith('lecon-agent-');
  const quiet = usePrecepteurStore(s=>s.energyCheckin === 'BIVOUAC_LOW');
  const compressed = usePrecepteurStore((s) => s.lastRemoteTrigger?.uiMutationDirective === 'COMPRESS_TEXT_1_LINE');
  // Compare actual displayed values, not an allocation: a parent render or an
  // equivalent import copy must not discard the child's visited stops.
  const navigationKey = useMemo(() => mapRevision(lesson), [lesson]);
  const [navigation, setNavigation] = useState<{ key: string; selected: number; visited: ReadonlySet<number>; tried: ReadonlySet<number> }>(
    () => bookmark?.revision === navigationKey
      ? { key: navigationKey, selected: bookmark.selected, tried: new Set(bookmark.tried), visited: new Set(bookmark.visited) }
      : { key: navigationKey, selected: 0, tried: new Set<number>(), visited: new Set([0]) });
  // A restored/imported lesson can keep its ID while replacing 4 stops with 3.
  // Reset the navigation in this render, before indexing the new displayed source.
  const current = navigation.key === navigationKey ? navigation : { key: navigationKey, selected: 0, tried: new Set<number>(), visited: new Set([0]) };
  if (current !== navigation) setNavigation(current);
  const { selected, visited } = current;
  const [reviewPending, setReviewPending] = useState(false);
  const [entry, setEntry] = useState(0);
  const [explainedAt, setExplainedAt] = useState<number>();
  const activeText = useRef<{ close: () => void } | null>(null);
  const engageText = useCallback((close: () => void) => {
    const token = { close }; activeText.current = token;
    const release = onTextEngage?.(close);
    return () => { release?.(); if (activeText.current === token) activeText.current = null; };
  }, [onTextEngage]);
  const [robotBend, setRobotBend] = useState<Bend>('gauche');
  const pinned = useStudyPin();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!entry || !panel.current) return;
    const top = panel.current.getBoundingClientRect().top;
    const header = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--chrome-top')) || 0;
    if (top < header || top > window.innerHeight * 0.45) panel.current.scrollIntoView?.({ block: 'start' });
  }, [entry]);
  const [grandeCarteOuverte, setGrandeCarteOuverte] = useState(false);
  const [showStops, setShowStops] = useState(false);
  const [introRequested, setIntroRequested] = useState(false);
  const stopsId = useId();
  const switchStops = useRef<HTMLButtonElement>(null);

  const stops = lesson.stopovers;
  const stop = stops[selected];
  const title = imported ? stop.title : stopoverTitle(stop.title);
  const starter = !imported && selected===0 ? ({
    'lecon-histoire-athenes-6e': introductions.histoire_geo,
    'lecon-svt-plantes-6e': introductions.svt,
    'lecon-anglais-ferry-routine-6e': introductions.anglais,
  })[lesson.lessonId] : undefined;
  const discovery = !quiet && !compressed ? stop.discovery : undefined;
  const waiting = !!discovery && !stop.visual && !current.tried.has(selected);
  const showConclusion = !waiting && (!stop.visual || current.tried.has(selected));
  const summary = useRef<HTMLDivElement>(null);
  const revealRequested = useRef(false);
  const workshop = stop.visual?.kind === 'learning_activity' ? stop.visual : null;
  const repeatedObjective = workshop && lesson.objective?.trim() === workshop.instruction.trim();
  // Un geste dans l’atelier ne doit ni interrompre la dictée, ni déplacer la figure.
  // Seul le bouton de lecture du résumé demande d’y amener le regard et le clavier.
  const [readSummary, requestReading] = useState(false);
  useEffect(() => {
    if (!showConclusion || !revealRequested.current) return;
    revealRequested.current = false;
    summary.current?.focus({ preventScroll: true });
    summary.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
  }, [showConclusion]);

  function recordAttempt() {
    if (current.tried.has(selected)) return;
    const tried = new Set(current.tried).add(selected);
    setNavigation({ ...current, tried });
    onVisit?.({ revision: navigationKey, selected, visited: [...visited], tried: [...tried] });
  }
  const peinture = peintureEscale(lesson, selected);
  const allVisited = visited.size >= stops.length;
  const nextUnvisited = stops.findIndex((_, index) => !visited.has(index));
  const contextClips = lesson.subjectBridgeColor === 'VIOLET_ANGLAIS' && lesson.pronunciation?.some(clip => clip.word.includes(' '))
    ? lesson.pronunciation
    : undefined;

  const select = (index: number) => {
    if (reviewPending) return;
    if (index !== selected) {
      activeText.current?.close();
      revealRequested.current = false;
      requestReading(false);
      stopPronunciation();
      setEntry(value => Number.isSafeInteger(value + 1) ? value + 1 : value);
    }
    const nextVisited = new Set(visited).add(index);
    setNavigation({ ...current, selected: index, visited: nextVisited });
    onVisit?.({ revision: navigationKey, selected: index, visited: [...nextVisited], ...(current.tried.size > 0 && { tried: [...current.tried] }) });
  };

  // Sur une colonne, la liste se replie après le choix. Le focus quitte alors
  // le bouton avant qu’il ne disparaisse. Sur grand écran il reste sur la carte.
  const chooseStop = (index: number) => {
    if (reviewPending) return;
    if (showStops && switchStops.current?.getClientRects().length) {
      panel.current?.focus({ preventScroll: true });
      setShowStops(false);
    }
    select(index);
  };

  const segments = useMemo(() => stopKeywordSegments(lesson, stop), [stop, lesson]);
  const spoken = stop.visibleSummary;
  // Lu à voix haute : toute l'escale de la fiche (phrase à retenir, explication, exemple, astuce), le résumé seul sans fiche.
  // « Trop de blabla » : la seule phrase à retenir quand l'escale en a une (avec le point final qu'elle porte dans la fiche
  // lue, pour garder sa voix enregistrée), sinon le résumé comme avant.
  const said = compressed
    ? (stop.keyPoint ? withFinalStop(stop.keyPoint) : spoken)
    : escaleSpokenText(stop);
  const pronunciation = summaryPronunciation(spoken, contextClips?.map(clip => clip.word) ?? []);
  const stopClips = contextClips?.filter(clip => pronunciation.words.includes(clip.word)) ?? [];
  const essential = stop.fogHiddenKeywords.join(' ');
  // Un seul repère au départ. Les mots restent visibles pendant la lecture des autres escales.
  const showTip = !discovery && !workshop && selected === 0 && visited.size === 1 && showConclusion && !compressed && segments.some(segment => segment.keyword);
  const openingLabel = !showTip ? 'Lire l’objectif' : lesson.objective ? 'Lire l’introduction' : 'Lire la consigne';
  const opening = [showTip && ESCALE_INTRO, lesson.objective].filter(Boolean).join(' ');

  // Si l’escale comporte une figure interactive non encore manipulée, le bouton principal dévoile d’abord le cours
  // au lieu de sauter l’escale sans jamais montrer les mots-clés (protection contre la précipitation).
  const advance = !showConclusion
    ? () => {
        revealRequested.current = true;
        requestReading(true);
        recordAttempt();
      }
    : allVisited
      ? () => { activeText.current?.close(); onDone(); }
      : () => chooseStop(nextUnvisited);
  useEnterKey(advance, !reviewPending);

  const hasStaticIllustration = !stop.visual && !compressed && (Boolean(peinture) || (imported && !stop.support));
  const lines = compressed ? [] : practiceLines(lesson, stop);
  const repeatEnglish = lesson.subjectBridgeColor === 'VIOLET_ANGLAIS' && lines.length > 0;
  const readMainText = (!workshop || readSummary) && (!discovery || explainedAt !== entry);
  const readStop = showConclusion && <ReadAloudButton autoRead={!repeatEnglish && readMainText} text={said} about={`escale ${selected + 1}, ${stopoverTitle(stop.title)}`} />;
  const conclusionBlock = showConclusion ? (
    <div key="conclusion" className="min-w-0 space-y-2.5">
      {stop.keyPoint ? <KeyPointBox text={stop.keyPoint} /> : null}
      {compressed ? (
        <p className="reading text-[1.15rem] leading-relaxed text-ink">
          <ReadingPassage follow text={essential} label="Texte de la leçon">
            <span className="sr-only">L’essentiel : </span>
            <span className="flex flex-wrap gap-2">
              <ReadingText text={essential}>{(render) => {
                let at = 0;
                return stop.fogHiddenKeywords.map((keyword) => {
                  const start = at;
                  at += keyword.length + 1;
                  return <mark key={keyword} className="rounded-md bg-wax-soft px-2.5 py-1 font-semibold text-ink">
                    {render(start, at - 1)}
                  </mark>;
                });
              }}</ReadingText>
            </span>
          </ReadingPassage>
        </p>
      ) : (
        <p className={cn('reading text-[1.1rem] leading-relaxed text-ink', imported && 'whitespace-pre-wrap break-words')}>
          <ReadingPassage follow text={spoken} label="Texte de la leçon"><ReadingText part text={spoken}>{(render) => {
            if (pronunciation.spans.length) return <SummaryWithPronunciation text={spoken}
              pronunciation={pronunciation.spans} keywords={segments} render={render} />;
            let at = 0;
            return segments.map((segment, index) => {
              const start = at;
              at += segment.text.length;
              return segment.keyword ? (
                <mark key={index} className="rounded-md bg-wax-soft px-1.5 py-0.5 font-semibold text-ink">
                  {render(start, at)}
                </mark>
              ) : (
                <span key={index}>{render(start, at)}</span>
              );
            });
          }}</ReadingText></ReadingPassage>
        </p>
      )}
      <EnglishPractice lines={lines} number={selected + 1} autoRead={repeatEnglish && readMainText} />
      {quiet && onVisit && <ButtonLink variant="secondary" href="/">Faire une pause à cette escale</ButtonLink>}
      {!compressed && stopClips.length > 0 && (
        <ul aria-label={`Prononciations de l’escale ${selected + 1}`} className="flex flex-wrap gap-2">
          {stopClips.map(({ word, clipId }) => (
            <li key={word} className="min-w-0 max-w-full">
              <PronunciationButton lessonId={lesson.lessonId} clipId={clipId} word={word} context={`dans l’escale ${selected + 1}`} />
            </li>
          ))}
        </ul>
      )}
      <SelectedLessonText
        display={{
          lesson,
          selected,
          compressed,
          text: compressed ? essential : spoken,
          title,
        }}
        onEngage={engageText}
      />
    </div>
  ) : null;

  const extras = showConclusion && !compressed && (stop.example || stop.memoryHook)
    ? <FicheExtras example={stop.example} memoryHook={stop.memoryHook} /> : null;
  const inlineExtras = Boolean(stop.support || stop.visual);
  const aside = hasStaticIllustration || (!inlineExtras && extras);

  return (
    <div className={cn('lesson-layout', grandeCarteOuverte && 'lesson-expanded', stops.some(item => item.visual || item.support) && 'lesson-practical')}>
      <div ref={pinned} className="lesson-menu">
        <StageHeading
          compact
          eyebrow={tempsLabel}
          title={workshop ? 'À toi d’essayer' : 'Lis la leçon'}
          action={
            <>
              {!grandeCarteOuverte && (
                <button type="button" className="lesson-choose tap press" ref={switchStops} aria-controls={stopsId}
                  disabled={reviewPending} aria-expanded={showStops} onClick={() => setShowStops(open => !open)}>
                  <span>{showStops ? 'Replier les escales' : 'Choisir une escale'}</span>
                  <span className="stop-marks" aria-hidden="true">
                    {stops.map((item, index) => <span key={item.stopoverNumber}
                      data-mark={index === selected ? 'current' : visited.has(index) ? 'done' : undefined} />)}
                  </span>
                  <ChevronDown size={19} aria-hidden="true" />
                </button>
              )}
              {!waiting && opening && (
                <ReadAloudButton text={opening} label={openingLabel} beforeRead={() => {
                  // Montrer les mots lus sans déplier toute la carte.
                  if (showTip) setIntroRequested(true);
                }} />
              )}
            </>
          }
        />
        {showTip && <p data-escale-intro data-open={introRequested || showStops || undefined}
          className="w-full max-w-4xl text-[0.87rem] leading-snug text-ink-soft">
          <ReadingText text={ESCALE_INTRO} />
        </p>}
        <div className="lesson-choices space-y-1 inert:opacity-60" id={stopsId} inert={reviewPending} data-open={showStops || grandeCarteOuverte || undefined}>
          {!grandeCarteOuverte && (
            <BarreEscales stopovers={stops} selected={selected} visited={visited} onSelect={chooseStop} preserveLabels={imported} />
          )}
          <Button
            variant="ghost"
            size="sm"
            icon={<MapIcon />}
            aria-label={grandeCarteOuverte ? 'Replier la grande carte' : 'Ouvrir la carte des escales'}
            aria-expanded={grandeCarteOuverte}
            onClick={() => {
              // Même après un changement de largeur, le bouton doit rester accessible au retour.
              setShowStops(true);
              setGrandeCarteOuverte((v) => !v);
            }}
          >
            {grandeCarteOuverte ? 'Replier la carte' : 'Carte des escales'}
          </Button>
          {grandeCarteOuverte && (
            <MapCanvas stopovers={stops} subject={lesson.subjectBridgeColor} selected={selected} visited={visited} onSelect={select} preserveLabels={imported} />
          )}
        </div>
        {/* Un double clic sur « Escale suivante » ferait visiter l'escale d'après sans la montrer (le texte n'a pas le temps de
            s'afficher) : le second clic d'une série rapide est écarté. */}
        <div data-study-end="" data-study-stop="La suite" className="lesson-forward flex flex-wrap items-center justify-between gap-2" onClickCapture={stopRepeatedClick}>
          <p className="sr-only" aria-live="polite">
            {visited.size} escale{visited.size > 1 ? 's' : ''} sur {stops.length} découverte{visited.size > 1 ? 's' : ''}
          </p>
          {reviewPending ? <p role="status" className="text-sm font-semibold">Relecture de ta réponse en cours…</p> : !showConclusion ? (
            <Button variant="primary" size="lg" iconRight={<ArrowRight />} onClick={advance}>
              {waiting ? 'Lire sans répondre' : 'Afficher le résumé'}
            </Button>
          ) : allVisited ? (
            <Button variant="primary" size="lg" sound="whoosh" iconRight={<ArrowRight />} hint="Entrée" onClick={advance}>
              Passer aux défis
            </Button>
          ) : (
            <Button variant="primary" size="lg" iconRight={<ArrowRight />} hint="Entrée" onClick={advance}>
              {nextUnvisited === selected + 1 ? 'Escale suivante' : `Lire l’escale ${nextUnvisited + 1}`}
            </Button>
          )}
        </div>
      </div>

      <div ref={panel} tabIndex={-1} role="group" aria-label={`Escale ${selected + 1} sur ${stops.length}`} className="lesson-page min-w-0 space-y-3">
        {!waiting && (!repeatedObjective || lesson.part) && <LessonObjective lesson={lesson} />}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${stop.stopoverNumber}:${entry}`}
            initial={{ opacity: 0, y: motionTokens.calm ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: motionTokens.base }}
          >
            <Card tone="raised" className="space-y-2.5 p-4 sm:p-5">
              <div className="stop-title flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-[1_1_15rem] space-y-0.5">
                  <Eyebrow>
                    Escale {selected + 1} sur {stops.length}{selected === 0 && <span className="normal-case tracking-normal"> (une partie de la leçon)</span>}
                  </Eyebrow>
                  <h3 data-study-stop={title} className="text-[1.25rem] leading-snug text-ink sm:text-[1.5rem] [overflow-wrap:anywhere]">{title}</h3>
                </div>
                {!stop.visual && readStop}
              </div>
              {discovery && !stop.visual && <DiscoveryPrompt key={navigationKey} item={discovery} revealed={!waiting} onReveal={() => { setExplainedAt(entry); recordAttempt(); }} />}
              {discovery && stop.visual && <DiscoveryExtra key={navigationKey} item={discovery}/>}
              {starter && !discovery && !quiet && !compressed && <DiscoveryExtra item={starter} spoken={false}/>}
              {stop.visual && <LessonVisualExercise key={selected} onReviewPending={setReviewPending}
                question={{ lessonId: lesson.lessonId, revision: lesson.contentRevision ?? 0, question: stop.stopoverNumber }} compassKey={'lecon/' + navigationKey + '/' + (lesson.contentRevision ?? 0) + '/' + selected + '/compas'} visual={stop.visual} onAttempt={recordAttempt} robotTrack={{ bend: robotBend, change: setRobotBend }} />}
              {/* La première manipulation dévoile la lecture sans décaler la figure sous le pointeur. */}
              {stop.visual && readStop}
              {!waiting && <div className={cn('lesson-spread', (aside || stop.support) && 'lesson-pair', stop.support && 'lesson-with-document')}>
                {stop.support && (
                  <div data-study-stop="Le document" className="lesson-document min-w-0">
                    <StudyDocument precedingTitle={title} workKey={lesson.lessonId + '/' + stop.stopoverNumber} support={stop.support} />
                  </div>
                )}
                <div ref={summary} tabIndex={(stop.visual || discovery) && showConclusion ? -1 : undefined}
                  data-study-stop={showConclusion ? "À retenir" : undefined}
                  className="lesson-copy min-w-0 scroll-mt-4 space-y-3">
                  {conclusionBlock}
                  {inlineExtras ? extras : null}
                </div>
                {aside ? (
                  <div data-study-stop={hasStaticIllustration ? "L’illustration" : stop.example ? "L’exemple" : "L’astuce"} className="lesson-aside min-w-0 space-y-3">
                    {hasStaticIllustration ? (
                      <div key="illustration" className="min-w-0">
                        {imported && !peinture && (
                          <IllustrationCours
                            subject={lesson.subjectBridgeColor}
                            lessonSubject={lesson.lessonSubject}
                            coverTheme={lesson.coverTheme}
                            chapitre={lesson.chapterTitle}
                            escale={stop.title}
                            lessonId={lesson.lessonId}
                            className="rounded-card"
                          />
                        )}
                        {peinture && <EtudeEscale key={peinture} nom={peinture} />}
                      </div>
                    ) : null}
                    {!inlineExtras ? extras : null}
                  </div>
                ) : null}
              </div>}
            </Card>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
