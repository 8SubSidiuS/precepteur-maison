'use client';
import { useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { comparisonGuide, findStudySupport, numberedPassage, studyDocumentHeading, workedExampleLines, type StudyDocumentData, type StudySupport, type StudySupportSource } from '@/shared/agent/study-support';
import { ArtworkCredit } from './activities/ArtworkCredit';
import { artworkPath } from '@/engines/lesson-visual/activities/artworks';
import { placeDrawing, studyMapDrawing } from '@/engines/lesson-visual/activities/figures';
import { mapReadings, symbolNames } from '@/engines/lesson-visual/activities/map-reading';
import { chainDrawing, chainReadings } from '@/engines/lesson-visual/activities/chain';
import { diagramArrows } from '@/engines/lesson-visual/activities/diagram-reading';
import {StudyModel} from './StudyModel';
import {CubeStudy,NetworkStudy} from './StudySpatial';
import {StudyScore,StudySequence} from './StudyTemporal';
import { GeographicMap } from '@/ui/geographie/GeographicMap';
import { MapSketch } from './MapSketch';
import { MapLegend } from './MapLegend';
import { StudyDataDisplay } from './StudyDataDisplay';
import { StudyImage } from './StudyImage';
import { IllustratedLesson } from './activities/VisualCards';
import { StudyChart } from './StudyChart';
import { StudyTimeline } from './StudyTimeline';
import { ReadAloudButton } from '@/ui/kit';
import { stopSpeaking } from '@/ui/lib/speech';
import { Listening } from './activities/Listening';
import { pauseOtherTracks, RecordedListening } from './activities/RecordedListening';
import { InlineSvgFigure } from './InlineSvgFigure';
import { StudyTable } from './StudyTable';
import { PassageQuotation } from './PassageQuotation';
import { followPassage, readingBlocks } from '@/ui/reading/followPassage';
import { ReadingPassage, VoiceParagraph } from '@/ui/reading/ReadingPassage';
import { ReadingText } from '@/ui/reading/ReadingText';

export function ReferencedStudyDocument({ sources, title }: { sources: StudySupportSource[]; title?: string }) {
  const support = findStudySupport(sources, title);
  return support ? <StudyDocument key={support.title} support={support} /> : null;
}

type QuoteAction = { instruction?: string; workKey?: string; parentPreview?: boolean; onInsertQuote?: (quote: string) => void };

function WorkedExample({ example, title }: { example: NonNullable<StudyDocumentData['worked_example']>; title: string }) {
  const text = workedExampleLines(example).join('\n');
  return <details className="rounded-btn border border-line bg-surface px-3">
    <summary className="tap cursor-pointer py-2 font-medium">Voir la méthode sur un autre exemple</summary>
    <div className="reading space-y-3 pb-3">
      <ReadingPassage as="div" text={text} label="Exemple expliqué">
        <ReadingText text={text}>{render => {
          let offset = 0;
          function part(line: string) {
            const start = offset;
            offset += line.length + 1;
            return render(start, start + line.length);
          }
          return <div className="space-y-3 whitespace-pre-wrap">
            <p className="font-semibold">{part(example.question)}</p>
            <ol className="list-decimal space-y-2 ps-6">{example.steps.map((step, i) =>
              <li key={i} className="ps-1">{part(step)}</li>)}</ol>
            <p>{part(example.conclusion)}</p>
          </div>;
        }}</ReadingText>
      </ReadingPassage>
      <ReadAloudButton text={text} label="Écouter l’exemple" about={title} />
    </div>
  </details>;
}

export function StudyDocument({ support, precedingTitle, ...actions }: { support: StudySupport; precedingTitle?: string } & QuoteAction) {
  const [sideBySide,setSideBySide]=useState(false);
  if (!support.companion) return <DocumentCard {...actions} support={support} precedingTitle={precedingTitle} />;
  const guide = comparisonGuide(support);
  if (guide) return <GuidedStudyPair key={JSON.stringify([support.title, support.companion.title, guide])}
    documents={[support, support.companion]} guide={guide} {...actions} />;
  return <div className="min-w-0 space-y-3" onPlayCapture={pauseOtherTracks}>
    <button type="button" className="tap underline" aria-pressed={sideBySide} onClick={()=>setSideBySide(!sideBySide)}>{sideBySide?'Afficher l’un après l’autre':'Comparer côte à côte'}</button>
    <div className={sideBySide?'grid grid-cols-2 items-start gap-2':'space-y-3'}><DocumentCard {...actions} support={support} /><DocumentCard {...actions} support={support.companion} /></div>
  </div>;
}

function GuidedStudyPair({ documents, guide, ...actions }: {
  documents: StudyDocumentData[];
  guide: NonNullable<ReturnType<typeof comparisonGuide>>;
} & QuoteAction) {
  const id = useId();
  const pair = useRef<HTMLDivElement>(null);
  const [sideBySide,setSideBySide]=useState(false);
  const [open, setOpen] = useState(false);
  const linkStyle = 'tap inline-flex items-center py-1 font-medium text-ink underline underline-offset-4';
  return <div ref={pair} className="min-w-0 space-y-3" onPlayCapture={event => {
    if (event.target instanceof HTMLAudioElement) stopSpeaking();
    pauseOtherTracks(event);
  }}>
    <div className="space-y-2 break-words rounded-card border border-line bg-surface px-3 py-2">
      <button type="button" id={id} aria-expanded={open} aria-controls={id + '-aide'}
        className="tap flex w-full items-center justify-between gap-2 text-start font-semibold" onClick={() => setOpen(!open)}>
        Comment utiliser ces deux documents ? <ChevronDown aria-hidden="true" className={'size-4 shrink-0' + (open ? ' rotate-180' : '')} />
      </button>
      <div id={id + '-aide'} hidden={!open} className="reading space-y-3 pb-2">
        <ol className="list-decimal space-y-2 ps-5">{guide.steps.map(({ heading, prompt }, i) => <li key={i}>
          <a className={linkStyle} href={'#' + id + '-doc-' + i}>{heading}</a>
          <VoiceParagraph><ReadingText part text={prompt} /></VoiceParagraph>
        </li>)}</ol>
        <VoiceParagraph><strong>Avec tes deux indices</strong><br /><ReadingText part text={guide.connect} /></VoiceParagraph>
        {open && <ReadAloudButton text={[...guide.steps.flatMap(step => [step.heading, step.prompt]), guide.connect].join('\n')}
          beforeRead={() => pair.current?.querySelectorAll('audio').forEach(track => { if (!track.paused) track.pause(); })}
          label="Écouter la méthode" about={documents[0].title} />}
      </div>
    </div>
    <button type="button" className="tap underline" aria-pressed={sideBySide} onClick={()=>setSideBySide(!sideBySide)}>{sideBySide?'Afficher l’un après l’autre':'Comparer côte à côte'}</button>
    <div className={sideBySide?'grid grid-cols-2 items-start gap-2':'space-y-3'}>{documents.map((doc, i) => <DocumentCard {...actions} key={doc.title} support={doc} headingId={id + '-doc-' + i}
      cue={open ? guide.steps[i].prompt : undefined}
      footer={open && <a className={linkStyle} href={'#' + id}>Revenir à la méthode</a>} />)}</div>
  </div>;
}

function DocumentCard({ support, precedingTitle, headingId, cue, footer, ...actions }: {
  precedingTitle?: string;
  support: StudyDocumentData; headingId?: string; cue?: string; footer?: React.ReactNode;
} & QuoteAction) {
  const { title, context, source, attribution, content, worked_example: example } = support;
  const heading = studyDocumentHeading(support);
  function body() {
    switch (content.type) {
      case 'visual_cards': return <IllustratedLesson activity={content} />;
      case 'model': return <StudyModel key={JSON.stringify(content)} recipe={content.recipe} workKey={actions.workKey} insert={actions.onInsertQuote} />;
      case 'cube_net': return <CubeStudy key={JSON.stringify(content)} net={content} workKey={actions.workKey} />;
      case 'network': return <NetworkStudy key={JSON.stringify(content)} network={content} workKey={actions.workKey} insert={actions.onInsertQuote} />;
      case 'score': return <StudyScore key={JSON.stringify(content)} score={content} />;
      case 'frame_sequence': return <StudySequence key={JSON.stringify(content)} sequence={content} heading={heading} {...actions} instruction={actions.instruction??context} />;
      case 'data_display': return <StudyDataDisplay key={JSON.stringify(content)} data={content} title={heading} workKey={actions.workKey} />;
      case 'image': return <StudyImage key={content.asset} content={content} heading={heading} {...actions} instruction={[context,actions.instruction].filter(Boolean).join(" ")} />;
      case 'text': {
        const excerpt = numberedPassage(content);
        const passageStyle = 'reading whitespace-pre-wrap break-words border-s-2 border-accent/50 ps-3 leading-relaxed';
        if (!excerpt) return (
          <VoiceParagraph className={passageStyle} dir={content.language && 'auto'}>
            {readingBlocks(content.passage).map((part, i) => part.trim()
              ? <span key={i} lang={content.language} ref={element => followPassage(element, part, content.language)}><ReadingText text={part} lang={content.language} /></span>
              : part)}
          </VoiceParagraph>
        );
        const verse = excerpt.unit === 'verse';
        return <>
          <p className="reading text-sm text-ink-soft">{verse
            ? 'Chaque numéro indique le début d’un vers, une ligne du poème.'
            : 'Chaque numéro indique le début d’une ligne dans le texte d’origine.'}</p>
          <div className={passageStyle + ' space-y-4'}>
            {excerpt.groups.map(group => {
              const passage = group.map(line => line.text).join('\n');
              return <VoiceParagraph key={group[0].number} passage={passage} language={content.language}>
                <ReadingText text={passage} lang={content.language}>{render => {
                  let at = 0;
                  return group.map(line => {
                    const start = at;
                    at += line.text.length + 1;
                    return <span key={line.number} className="flex items-baseline gap-3">
                      <span className="shrink-0 select-none text-end text-sm tabular-nums text-ink-soft" style={{ width: String(excerpt.end).length + 'ch' }}>
                        <span className="sr-only">{verse ? 'Vers ' : 'Ligne '}</span>{line.number}<span className="sr-only">. </span>
                      </span>
                      <span className="min-w-0" lang={content.language} dir={content.language && 'auto'}>{render(start, at - 1)}</span>
                    </span>;
                  });
                }}</ReadingText>
              </VoiceParagraph>;
            })}
          </div>
          <PassageQuotation key={JSON.stringify([heading, content])} content={content} heading={heading}
            {...actions} numbers={excerpt.groups.flat().map(line => line.number)} />
        </>;
      }
      case 'table':
        return <StudyTable positionKey={actions.workKey && actions.workKey + '/table/' + title} key={JSON.stringify([actions.workKey,title])} title={title} table={content} glossary={support.glossary} />;
      case 'timeline': return <StudyTimeline key={JSON.stringify([title, content])} timeline={content} title={title} />;
      case 'chart': return <StudyChart key={JSON.stringify([title, content])} chart={content} title={title} context={context} />;
      case 'listening': return <Listening activity={content} />;
      case 'recorded_listening': return <RecordedListening activity={content} />;
      case 'map': {
        const reading = mapReadings(content);
        const formatGroups = (groups: string[][]) => groups.map(group => group.join(' et ')).join(' puis ');
        return <>
          <GeographicMap positionKey={actions.workKey && actions.workKey + '/map/' + title} key={JSON.stringify([actions.workKey,content])} map={content} title={title} reading={reading.reading_method} flat={
            <InlineSvgFigure svg={studyMapDrawing(content, reading, { separateFlowKey: true })} description={'Carte · ' + reading.area + '. ' + title + '. Les positions des lieux sont disponibles sous le dessin.'} />
          } />
          {reading.regions && <div><strong>Surfaces hachurées</strong><ul>{reading.regions.map(r=><li key={r}>{r}</li>)}</ul></div>}
          {reading.flows && <div><strong>Trajets · suis le sens des flèches</strong><ul>{reading.flows.map(f=><li key={f}>{f}</li>)}</ul></div>}
          {content.compose_legend && <MapSketch map={content} workKey={actions.workKey} insert={actions.onInsertQuote} />}
          {content.compose_legend && <MapLegend key={heading} workKey={actions.workKey} title={heading} insert={actions.onInsertQuote} />}
          <details>
            <summary className="tap cursor-pointer font-medium">Lire la carte sous forme de texte</summary>
            <div className="reading space-y-3">
              {reading.symbols.length > 0 && <>
                <h5 className="font-semibold">Légende</h5>
                <dl>{reading.symbols.map(entry => <div key={entry.symbol} className="flex flex-wrap gap-x-2">
                  <dt className="font-semibold">{entry.name}</dt><dd>{entry.meaning}</dd>
                </div>)}</dl>
                <ul className="list-disc ps-5">{reading.legend.map(place => <li key={place.label}>{place.label} · {place.symbol && symbolNames[place.symbol]}</li>)}</ul>
              </>}
              <p><strong>Du nord au sud</strong><br />{formatGroups(reading.north_to_south)}.</p>
              <p><strong>De l’ouest à l’est</strong><br />{formatGroups(reading.west_to_east)}.</p>
              {[...reading.north_to_south, ...reading.west_to_east].some(group => group.length > 1) &&
                <p className="text-sm">Deux lieux reliés par « et » sont au même niveau dans ce classement.</p>}
            </div>
          </details>
        </>;
      }
      case 'chain': {
        const reading = chainReadings(content);
        return <>
          <p className="reading text-sm text-ink-soft">{reading.reading_method} {reading.arrow_meaning}</p>
          <InlineSvgFigure svg={chainDrawing(content)} description={'Schéma · ' + title + '. Chaque liaison est décrite sous le dessin.'} />
          <details>
            <summary className="tap cursor-pointer font-medium">Lire les liaisons sous forme de texte</summary>
            <ol className="reading list-decimal space-y-3 ps-6">{reading.links.map((link, index) =>
              <li key={index}><strong>{link.from}</strong> vers <strong>{link.to}</strong>.<br />La flèche indique « {link.label} ».</li>)}</ol>
          </details>
        </>;
      }
      case 'diagram': {
        const labels = content.zones.map(p => p.label);
        const image = content.image;
        const arrows = diagramArrows(content);
        const hasDescription = Boolean(content.description || arrows.links.length);
        return <>
          <InlineSvgFigure svg={placeDrawing(content, labels.map((_, i) => i), image && artworkPath(image))}
            description={title + '. ' + labels.join(' · ') + (hasDescription ? '. Description sous le dessin.' : '')} />
          {image && <ArtworkCredit image={image} />}
          {hasDescription && <details>
            <summary className="tap cursor-pointer font-medium">Lire la description du schéma</summary>
            {content.description && <p className="reading whitespace-pre-wrap">{content.description}</p>}
            {arrows.links.length > 0 && <ul aria-label="Sens des flèches entre les repères" className="reading list-disc ps-6">
              {arrows.links.map(({ from, to }, i) => <li key={i}>{from} vers {to}</li>)}
            </ul>}
          </details>}
        </>;
      }
    }
  }
  return <section aria-label={heading} data-study-document="" className="min-w-0 space-y-3 break-words rounded-card border border-line bg-raised p-3 sm:p-4">
    <h4 id={headingId} tabIndex={headingId ? -1 : undefined} className={heading === precedingTitle ? 'sr-only' : 'font-semibold text-ink'}>{heading}</h4>
    {cue && <p className="reading border-s-2 border-accent ps-3">{cue}</p>}
    <VoiceParagraph passage={context} className="reading whitespace-pre-wrap text-ink-soft"><ReadingText text={context} /></VoiceParagraph>
    {attribution && <div className="space-y-1 text-sm">
      <dl className="space-y-1">
        {attribution.creator && <div><dt className="font-semibold">Qui l’a créé ?</dt><dd>{attribution.creator}</dd></div>}
        {attribution.date && <div><dt className="font-semibold">Quand ?</dt><dd>{attribution.date}</dd></div>}
        {attribution.audience && <div><dt className="font-semibold">Pour qui ?</dt><dd>{attribution.audience}</dd></div>}
      </dl>
      {source && <p className="text-ink-soft">Source · {source}</p>}
    </div>}
    {body()}
    {support.glossary && <div>
      <h5 className="text-sm font-semibold text-ink">Les mots du document</h5>
      <dl className="mt-1 space-y-2 text-sm">{support.glossary.map(({ term, meaning }, i) =>
        <div key={i}><dt className="font-semibold">{term}</dt><dd className="text-ink-soft">{meaning}</dd></div>)}</dl>
    </div>}
    {source && !attribution && <p className="text-sm text-ink-soft">Source · {source}</p>}
    {example && <WorkedExample example={example} title={title} />}
    {footer}
  </section>;
}
