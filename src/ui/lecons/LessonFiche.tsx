'use client';

import { FamilyHelp } from '@/ui/rappels/Help';

/**
 * « Ma fiche » : le cours d'une leçon, à relire ou imprimer à tout moment, sans refaire les exercices.
 *
 * En tête, l'objectif (où l'on va) ; puis un bloc par escale : la phrase « À retenir », l'explication avec ses mots-clés,
 * l'exemple et l'astuce pour retenir. Une leçon d'avant la fiche montre ses résumés d'escale. Pour un enfant, c'est
 * une mémoire externe fiable : un bloc par idée, toujours au même endroit, lu par Cap à la demande.
 */

import { DiscoveryExtra } from '@/ui/memory/Discovery';
import Link from 'next/link';
import { EnglishPractice, practiceLines, WordAudio } from './EnglishPractice';
import { useEffect, useRef, useState } from 'react';
import { ListTree, Printer, Play } from 'lucide-react';
import { ReadingSettingsButton } from '@/ui/reading/ReadingSettingsButton';
import { escaleSpokenText } from '@/shared/agent/lesson-fiche';
import { useStudyPin } from '@/ui/shell/useStudyPin';
import { cn } from '@/ui/cn';
import { ButtonLink, Button, Card, Eyebrow, ReadAloudButton } from '@/ui/kit';
import { subjectNameOf } from '@/ui/kit/Subject';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';
import { ReadingText } from '@/ui/reading/ReadingText';
import { FocusShell } from '@/ui/shell/FocusShell';
import type { PlayableLesson } from './data';
import { FicheExtras, KeyPointBox, LessonObjective } from './FicheParts';
import { StudyDocument } from './StudyDocument';
import { AddedDate } from '@/ui/AddedDate';
import { lessonHeading, stopKeywordSegments, stopoverTitle } from './text';
import { lessonHref } from './radar';

/** Une leçon reçue (de Claude ou de la famille) garde ses titres et ses retours à la ligne, comme dans la carte des escales. */
const isImported = (lesson: PlayableLesson) => Boolean(lesson.provenance) || lesson.lessonId.startsWith('lecon-agent-');

function Explanation({ lesson, stop }: { lesson: PlayableLesson; stop: PlayableLesson['stopovers'][number] }) {
  const segments = stopKeywordSegments(lesson, stop);
  return (
    <p className={cn('reading text-[1.05rem] leading-relaxed text-ink', isImported(lesson) && 'whitespace-pre-wrap break-words')}>
      <ReadingPassage follow text={stop.visibleSummary} label="Explication">
        <ReadingText part text={stop.visibleSummary}>{(render) => {
          let at = 0;
          return segments.map((segment, index) => {
            const start = at;
            at += segment.text.length;
            return segment.keyword
              ? <mark key={index} className="rounded-md bg-wax-soft px-1.5 py-0.5 font-semibold text-ink">{render(start, at)}</mark>
              : <span key={index}>{render(start, at)}</span>;
          });
        }}</ReadingText>
      </ReadingPassage>
    </p>
  );
}

function revealChapter(row: Element | null) {
  if (!(row instanceof HTMLElement)) return;
  row.focus({ preventScroll: true });
  row.scrollIntoView?.({ block: 'start' });
}

export function LessonFiche({ lesson, createdAt }: { lesson: PlayableLesson; createdAt?: string }) {
  const imported = isImported(lesson);
  const { main } = lessonHeading(lesson);
  const subject = subjectNameOf(lesson.subjectBridgeColor, lesson.subjectLabel, true);
  const words = lesson.syllablePuzzles ?? [];
  const titles = lesson.stopovers.map(stop => imported ? stop.title : stopoverTitle(stop.title));
  const pinned = useStudyPin();
  const list = useRef<HTMLOListElement>(null);
  const [chapter, setChapter] = useState(0);
  const [showIndex, setShowIndex] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  // Les fiches importées peuvent arriver après le défilement natif vers l’ancre.
  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1));
    if (!target || target.parentElement !== list.current) return;
    const frame = requestAnimationFrame(() => revealChapter(target));
    return () => cancelAnimationFrame(frame);
  }, [lesson.lessonId]);

  useEffect(() => {
    const chapters = list.current;
    if (!chapters) return;
    const update = () => {
      const current = Array.from(chapters.children).filter(row => row.getBoundingClientRect().top <= window.innerHeight * .3).length;
      const atEnd = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      setChapter(atEnd ? chapters.children.length - 1 : Math.max(0, current - 1));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [lesson]);
  return (
    <FocusShell
      exitHref={`/lecons#fiche-lecon-${lesson.lessonId}`}
      exitLabel="Mes leçons"
      title={<>{subject}<span className="max-sm:sr-only"> · Ma fiche</span></>}
      study
      showRemote={false}
      className="max-w-[84rem] pt-3"
    >
      <article id="fiche-imprimable" aria-labelledby="fiche-titre" className="space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-[1_1_23rem]">
            <Eyebrow className="hidden print:block">Ma fiche · {subject}</Eyebrow>
            <h1 id="fiche-titre" className="text-[1.5rem] leading-snug text-ink [overflow-wrap:anywhere] sm:text-[1.7rem]">{main}</h1>
            <AddedDate kind="lesson" iso={createdAt} />
          </div>
          <div className="flex flex-wrap items-center gap-1 print:hidden">
            <FamilyHelp work={lesson.lessonId} title={lesson.chapterTitle}
              step={lesson.stopovers[chapter]?.stopoverNumber} line={lesson.stopovers[chapter]?.title}
              summary={lesson.stopovers[chapter]?.visibleSummary} />
            <ReadingSettingsButton />
            <Button variant="ghost" size="sm" icon={<Printer />} onClick={() => window.print()}>Imprimer ma fiche</Button>
          </div>
        </header>

        <div className="fiche-layout">
          <div ref={pinned} className="fiche-index">
            <LessonObjective lesson={lesson} />
            <div className="flex flex-wrap items-center gap-1 print:hidden">
              {lesson.objective ? <ReadAloudButton text={lesson.objective} label="Écouter l’objectif" about="ce que tu sauras à la fin" /> : null}
            </div>
            {titles.length > 1 && <button type="button" ref={toggle} aria-controls="fiche-sommaire" aria-expanded={showIndex}
              className="fiche-show tap flex items-center gap-2 rounded-btn bg-accent-soft px-3 py-2 text-left font-semibold print:hidden"
              onClick={()=>setShowIndex(!showIndex)}>
              <ListTree aria-hidden="true" className="size-5 shrink-0"/>
              {showIndex ? 'Fermer le sommaire' : 'Aller à une escale'}
            </button>}
            <nav id="fiche-sommaire" aria-label="Sommaire de la fiche" data-open={showIndex || undefined}
              onKeyDown={event=>{
                if (event.key==='Escape' && showIndex && toggle.current?.offsetWidth) {
                  setShowIndex(false);
                  toggle.current.focus();
                }
              }} className="fiche-links space-y-1 print:hidden">
              <Eyebrow>Les escales</Eyebrow>
              {titles.map((title, index) => (
                <Link key={index} href={`#fiche-escale-${index + 1}`} replace scroll={false}
                  onClick={event => {
                    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) {
                      const row = list.current?.children.item(index) ?? null;
                      if (showIndex) {
                        setShowIndex(false);
                        requestAnimationFrame(()=>{ if (row?.isConnected) revealChapter(row); });
                      } else revealChapter(row);
                    }
                  }}
                  aria-current={chapter === index ? 'location' : undefined}
                  className="tap flex items-center gap-2 rounded-btn px-2 py-1.5 text-[0.93rem] font-medium leading-snug text-ink hover:bg-surface aria-[current=location]:bg-accent aria-[current=location]:text-on-accent">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full border border-current/40 text-sm font-bold">{index + 1}</span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{title}</span>
                </Link>
              ))}
            </nav>
            <ButtonLink className="print:hidden" href={lessonHref(lesson.lessonId)} variant="primary" icon={<Play />}>Faire la leçon</ButtonLink>
          </div>

          <ol ref={list} className="min-w-0 space-y-4" aria-label="Les escales de la fiche">
            {lesson.stopovers.map((stop, index) => {
              const title = titles[index];
              const extras = <FicheExtras example={stop.example} memoryHook={stop.memoryHook} />;
              return (
                <li key={stop.stopoverNumber} id={`fiche-escale-${index + 1}`} data-study-stop={title} tabIndex={-1} className="fiche-chapter scroll-mt-2 rounded-card">
                  <Card data-fiche-bloc tone="raised" className="space-y-3 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="min-w-0 flex-[1_1_15rem] text-[1.3rem] leading-snug text-ink [overflow-wrap:anywhere]">
                        <span className="text-accent-deep">{index + 1}. </span>{title}
                      </h2>
                      <ReadAloudButton className="print:hidden" text={escaleSpokenText(stop)} about={`escale ${index + 1}, ${title}`} />
                    </div>
                    {stop.discovery && <DiscoveryExtra item={stop.discovery}/>}
                    <div className={cn('lesson-spread', (stop.support || stop.example || stop.memoryHook) && 'lesson-pair', stop.support && 'lesson-with-document')}>
                      <div className="lesson-copy min-w-0 space-y-3">
                        {stop.keyPoint ? <KeyPointBox text={stop.keyPoint} /> : null}
                        <Explanation lesson={lesson} stop={stop} />
                        <EnglishPractice lines={practiceLines(lesson, stop)} number={index + 1} />
                        {stop.support ? extras : null}
                      </div>
                      {stop.support ? (
                        <div className="lesson-document min-w-0 print:hidden">
                          <StudyDocument precedingTitle={title} workKey={lesson.lessonId + '/' + stop.stopoverNumber} support={stop.support} />
                        </div>
                      ) : extras}
                    </div>
                    {stop.support ? <p className="hidden text-[0.95rem] print:block">Document de l’escale dans Précepteur : {stop.support.title}</p> : null}
                  </Card>
                </li>
              );
            })}
          </ol>
        </div>

        {words.length > 0 ? (
          <Card data-fiche-bloc tone="raised" className="space-y-2 p-4 sm:p-5">
            <h2 data-study-stop="Les mots à savoir" className="text-[1.2rem] leading-snug text-ink">Les mots à savoir</h2>
            <ul className="space-y-1">
              {words.map((word) => (
                <li key={word.id} className="text-[1.02rem] text-ink">
                  <span lang="en" className="font-semibold">{word.fullWord}</span> : {word.frenchMeaning}{' '}
                  <WordAudio lesson={lesson} word={word.fullWord} />
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </article>
    </FocusShell>
  );
}
