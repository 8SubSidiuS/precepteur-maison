'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { revealPracticeResult } from '@/ui/lecons/practiceFocus';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { StudyDocument } from '@/ui/lecons/StudyDocument';
import { RecallAnswer, type RecallAttempt } from '@/ui/lecons/RecallAnswer';
import { ArrowDown, BookOpenCheck, ChevronLeft, ChevronRight, Eye, EyeOff, PencilLine } from 'lucide-react';
import { chartNumber } from '@/engines/lesson-visual/activities/chart-reading';
import { chartDrawing, placeDrawing, studyMapDrawing } from '@/engines/lesson-visual/activities/figures';
import { artworkPath } from '@/engines/lesson-visual/activities/artworks';
import { timelineDrawing } from '@/engines/lesson-visual/timeline';
import { yearText } from '@/engines/lesson-visual/historical-date';
import { ArtworkCredit } from '@/ui/lecons/activities/ArtworkCredit';
import { InlineSvgFigure } from '@/ui/lecons/InlineSvgFigure';
import { Clue, Graphic } from '@/ui/lecons/activities/VisualCards';
import { CadreEtude } from '@/ui/illustrations/etudes/Planche';
import { Button, ReadAloudButton } from '@/ui/kit';
import type { MemoryItem, Picture } from './items';
import type { Scene } from './presets';

function Pin({ index }: { index: number }) {
  return <span aria-hidden="true" className={'inline-flex size-7 shrink-0 items-center justify-center rounded-full font-bold text-white ring-2 ring-white shadow-sm ' +
    (index === 0 ? 'bg-[#08685e]' : 'bg-[#974109]')}>{index + 1}</span>;
}

function Painting({ scene }: { scene: Scene }) {
  return (
    <figure className="space-y-3">
      <CadreEtude nom={scene.painting} alt="">
        {scene.gate && <svg aria-hidden="true" className="absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d="M50 54V76.3 M47.1 76.3H53.1" stroke="white" strokeWidth="7" vectorEffect="non-scaling-stroke" />
          <path d="M50 54V76.3 M47.1 76.3H53.1" stroke="#974109" strokeWidth="3" vectorEffect="non-scaling-stroke" />
        </svg>}
        {scene.pins.map(([x, y], i) => <span key={i} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: x + '%', top: y + '%' }}>
          <Pin index={i} />
        </span>)}
      </CadreEtude>
      <figcaption className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3">
        {scene.pins.map(([, , label, detail], i) => (
          <div key={i} className="flex items-start gap-2">
            <Pin index={i} />
            <p><strong className="block font-display">{label}</strong>{detail}</p>
          </div>
        ))}
      </figcaption>
    </figure>
  );
}

function MemoryPicture({ visual }: { visual: Picture }) {
  switch (visual.type) {
    case 'week': return <div className="space-y-2 text-center">
      <p className="font-display font-bold" lang="en">{visual.every ? 'Sam always reads in the evening.' : 'Mia sometimes reads.'}</p>
      <div aria-hidden="true" className="grid grid-cols-7 gap-1">
        {['L','M','M','J','V','S','D'].map((day,i)=>{
          const read=visual.every || i===1 || i===5;
          return <div key={i} className={'rounded-btn py-1 text-sm '+(read ? 'bg-kelp-soft font-bold' : 'bg-surface')}>
            {day}<span className="block">{read?'✓':'–'}</span>
          </div>;
        })}
      </div>
      <p className="text-sm">{visual.every ? '7 soirs sur 7' : 'Dans cet exemple, 2 jours sur 7'}</p>
    </div>;
    case 'scene': return <Painting scene={visual} />;
    case 'steps':
    case 'compare': {
      const pair = visual.type === 'compare';
      return (
        <ol className={pair ? 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3' : 'space-y-1'}>
          {visual.items.map(({ label, text, focus }, i) => {
            const start = focus ? text.indexOf(focus) : -1;
            return (
              <li key={i}>
                {!pair && i > 0 && <ArrowDown className="mx-auto mb-1 size-5 text-ink-soft" aria-hidden="true" />}
                <div className={'rounded-btn px-3 py-2 ' + (pair ? 'h-full ' : 'text-center ') +
                  (i === visual.items.length - 1 ? 'bg-kelp-soft' : 'bg-surface')}>
                  <strong className="block font-display text-base">{label}</strong>
                  <span className="reading">{focus && start >= 0 ? <>
                    {text.slice(0, start)}<mark className="rounded bg-wax-soft font-bold text-ink underline underline-offset-4">{focus}</mark>{text.slice(start + focus.length)}
                  </> : text}</span>
                </div>
              </li>
            );
          })}
        </ol>
      );
    }
    case 'visual_cards': {
      const card = visual.cards[0];
      return <div className="space-y-2">
        <Clue card={card} />
        <p className="rounded-btn bg-kelp-soft p-3"><strong>{card.label}</strong> · {card.explanation}</p>
      </div>;
    }
    case 'diagram':
      return <>
        <InlineSvgFigure svg={placeDrawing(visual, visual.zones.map((_, i) => i), visual.image && artworkPath(visual.image))}
          description={visual.description ?? visual.zones.map(p => p.label).join(', ')} />
        {visual.image && <ArtworkCredit image={visual.image} />}
      </>;
    case 'map':
      return <InlineSvgFigure svg={studyMapDrawing(visual)}
        description={visual.places.map(p => p.label + ' (' + p.lat + '°, ' + p.lon + '°)').join('. ')} />;
    case 'chart': {
      const target = 'target' in visual ? visual.target : null;
      const label = ({ x, y }: { x: number; y: number }) =>
        [chartNumber(x), 'x_unit' in visual ? visual.x_unit : '', '→', chartNumber(y), visual.unit].filter(Boolean).join(' ');
      return <div className="space-y-2">
        <InlineSvgFigure svg={chartDrawing(visual, true, target)}
          description={visual.x_label + ' et ' + visual.y_label + '. ' + visual.data.map(label).join('. ')} />
        {target !== null && <p className="text-center font-semibold">{label(visual.data[target])}</p>}
      </div>;
    }
    case 'timeline':
      return <InlineSvgFigure svg={timelineDrawing(visual, visual.events.map(e => e.year))}
        description={[...visual.events].sort((a,b) => a.year-b.year).map(e => yearText(e.year) + ' · ' + e.label).join('. ')} />;
    case 'chain':
      return <ol className="space-y-1 text-center">
        <li className="rounded-btn bg-surface p-2 font-semibold">{visual.start}</li>
        {visual.links.map(({ label, to }, i) => (
          <li key={i}><span className="flex items-center justify-center gap-2 text-sm"><ArrowDown className="size-5 shrink-0" aria-hidden="true" />{label}</span>
            <strong className="mt-1 block rounded-btn bg-surface p-2">{to}</strong></li>
        ))}
      </ol>;
    default: return <Graphic graphic={visual} />;
  }
}

function Answer({ item }: { item: MemoryItem }) {
  return <div className="space-y-3">
    {item.visual && <div className="mx-auto max-w-[26rem]"><MemoryPicture visual={item.visual} /></div>}
    {item.takeaway && <p className="reading whitespace-pre-line border-s-4 border-kelp ps-3">{item.takeaway}</p>}
    {item.spoken && item.takeaway && <ReadAloudButton text={item.takeaway} about="la phrase à retenir" />}
  </div>;
}

/** Only mounted after a response or in the parent's review. No capture, timer, score or automatic speech. */
export function MemoryPanel({ item }: { item?: MemoryItem }) {
  if (!item?.visual) return null;
  return (
    <aside aria-label="À retenir en image" data-memory-aid="" className="rounded-card border border-line bg-raised p-3 text-ink [overflow-wrap:anywhere] sm:p-4">
      <Answer item={item} />
    </aside>
  );
}

export function MemoryBook({ items }: { items: MemoryItem[] }) {
  const profile = useFamilyStore(selectActiveProfile);
  const target = items[0]?.review;
  return <RecallBook key={JSON.stringify([profile?.id, profile?.syncChildKey, target?.lessonId, target?.revision])} items={items} />;
}

function RecallBook({ items }: { items: MemoryItem[] }) {
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState<'question' | 'write' | 'answer'>('question');
  const [pending, setPending] = useState(false);
  // Limité à ce bilan. L’ordre peut changer selon les notions à revoir.
  const [attempts, setAttempts] = useState<Record<string, RecallAttempt>>({});
  const current = Math.min(index, items.length - 1);
  const item = items[current];
  const key = JSON.stringify(item?.review);
  const attempt = item?.review ? attempts[key] : undefined;
  const writing = mode === 'write' && !!item?.review;
  const showing = mode === 'answer';
  const page = useRef<HTMLElement>(null);
  const question = useRef<HTMLParagraphElement>(null);
  const previous = useRef({ current, mode });
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { current, mode };
    // Au premier affichage, le titre du bilan garde le focus. Une réponse déjà
    // relue est cadrée par RecallAnswer. Ne jamais défiler pendant la frappe.
    if (!page.current || (from.current === current && from.mode === mode) || (writing && attempt?.result)) return;
    if (writing && from.mode !== 'write') {
      page.current.querySelector('textarea')?.focus({ preventScroll: true });
    } else if (document.activeElement === document.body || document.activeElement?.matches(':disabled')) {
      question.current?.focus({ preventScroll: true });
    }
    revealPracticeResult(page.current);
  }, [current, mode, writing, attempt?.result]);
  if (!item) return null;
  function move(to: number) {
    setIndex(to);
    if (showing) setMode('question');
  }

  return (
    <section ref={page} aria-label="Ce que je retiens" className="scroll-my-2 space-y-3 rounded-card border border-line bg-raised p-3 text-ink [overflow-wrap:anywhere] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-display text-base font-semibold sm:text-lg">
          <BookOpenCheck aria-hidden="true" className="hidden size-5 shrink-0 text-accent-deep sm:block" />Ce que je retiens
        </h3>
        {items.length > 1 && <div className="flex items-center gap-1">
          <Button size="sm" className="min-w-11 px-2" aria-label="Question précédente" disabled={pending || !current}
            onClick={() => move(current - 1)}><ChevronLeft aria-hidden="true" /></Button>
          <span className="whitespace-nowrap text-sm tabular-nums">{current + 1}<span className="max-sm:sr-only"> sur </span><span className="sm:hidden" aria-hidden="true">/</span>{items.length}</span>
          <Button size="sm" className="min-w-11 px-2" aria-label="Question suivante" disabled={pending || current === items.length - 1}
            onClick={() => move(current + 1)}><ChevronRight aria-hidden="true" /></Button>
        </div>}
      </div>
      <p ref={question} tabIndex={-1} className="border-t border-line pt-3 text-lg font-semibold leading-snug outline-none" aria-live="polite">{item.question}</p>
      {item.reviewSupport && <details key={'document-' + key} className="rounded-btn border border-line p-3">
        <summary className="tap cursor-pointer py-2 font-semibold text-ink">Revoir le document</summary>
        <StudyDocument support={item.reviewSupport} />
      </details>}
      {!showing && item.visual?.type === 'visual_cards' && <Clue key={current} card={item.visual.cards[0]} />}
      {!item.review && !showing && <p className="text-ink-soft">Réponds avec tes mots, puis vérifie ton idée.</p>}
      {/* Pendant un essai, la saisie et son indice suivent la question.
          L’explication reste accessible sans précéder le champ. */}
      {writing && item.review && <RecallAnswer key={key} language={item.answerLanguage} target={item.review} onPending={setPending} attempt={attempt}
        onChange={next => setAttempts(old => ({ ...old, [key]: next }))}>
        <Answer item={item} />
      </RecallAnswer>}
      <div className="flex flex-wrap items-center gap-2">
        {item.review && !writing && <Button size="sm" variant="soft" icon={<PencilLine />} onClick={() => setMode('write')}>
          {attempt?.result ? 'Revoir mon essai' : attempt?.text ? 'Reprendre ma réponse' : 'Répondre de mémoire'}
        </Button>}
        <Button size="sm" variant={item.review ? 'ghost' : 'soft'} disabled={pending} icon={showing ? <EyeOff /> : <Eye />}
          aria-expanded={showing} onClick={() => setMode(showing ? 'question' : 'answer')}>
          {showing ? 'Cacher l’explication' : 'Voir l’explication'}
        </Button>
      </div>
      {showing && <Answer key={current} item={item} />}
    </section>
  );
}
