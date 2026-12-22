'use client';
import { useEffect, useRef, useState } from 'react';
import { imageMarks, type ImageMark as Mark } from '@/shared/agent/image-work';
import { ParentImageCopy } from './ParentImageCopy';
import { PaperCopy } from './PaperCopy';
import { printStudyImage } from './print-study-image';
import { imageCredit, type ImageContent, type ImageCredit } from '@/shared/agent/study-image';
import { useToolDraft } from '@/ui/outils/useToolDraft';

const kinds = {
  point: 'Point',
  circle: 'Cercle',
  arrow: 'Flèche',
  area: 'Cadre',
  link: 'Trait',
  label: 'Étiquette',
} as const;
function kindsKeys() {
  return Object.keys(kinds) as [keyof typeof kinds, ...(keyof typeof kinds)[]];
}

const empty: Mark[] = [];
const validMarks = (value: unknown): value is Mark[] => imageMarks.safeParse(value).success;
const initial: Mark = { kind: 'point', x: 50, y: 50, endX: 65, endY: 65, note: '' };
const pair = (kind: Mark['kind']) => ['arrow', 'area', 'link', 'circle'].includes(kind);
const button = 'tap min-h-11 rounded-btn border border-line bg-surface px-3 py-1 text-sm font-medium';
const bound = (n: number) => Math.round(Math.min(100, Math.max(0, n)));
function location(x: number, y: number) {
  const vertical = y < 34 ? 'en haut' : y > 66 ? 'en bas' : 'à mi-hauteur';
  const horizontal = x < 34 ? 'à gauche' : x > 66 ? 'à droite' : 'au centre';
  return vertical + ', ' + horizontal;
}
function Shape({ m, n }: { m: Mark; n: number }) {
  const left = Math.min(m.x, m.endX),
    top = Math.min(m.y, m.endY);
  const w = Math.abs(m.endX - m.x),
    h = Math.abs(m.endY - m.y);
  const ink = { stroke: '#d61746', strokeWidth: 3, vectorEffect: 'non-scaling-stroke', fill: 'none' };
  const angle = Math.atan2(m.endY - m.y, m.endX - m.x);
  return (
    <g>
      {m.kind === 'area' && <rect x={left} y={top} width={w} height={h} {...ink} />}
      {m.kind === 'circle' && <ellipse cx={left + w / 2} cy={top + h / 2} rx={w / 2} ry={h / 2} {...ink} />}
      {(m.kind === 'arrow' || m.kind === 'link') && (
        <line x1={m.x} y1={m.y} x2={m.endX} y2={m.endY} {...ink} />
      )}
      {m.kind === 'arrow' && (
        <polyline
          points={[-0.55, 0.55]
            .map((a) => [m.endX - 3 * Math.cos(angle + a), m.endY - 3 * Math.sin(angle + a)].join(','))
            .join(' ' + m.endX + ',' + m.endY + ' ')}
          {...ink}
        />
      )}
      <circle cx={m.x} cy={m.y} r={1.9} fill="white" stroke="#952341" vectorEffect="non-scaling-stroke" />
      <text x={m.x} y={m.y} textAnchor="middle" dominantBaseline="central" fontSize={2.6} fill="#181818">
        {n}
      </text>
      {m.kind === 'label' && m.note && (
        <text
          x={m.x > 50 ? m.x - 2 : m.x + 2}
          y={m.y}
          textAnchor={m.x > 50 ? 'end' : 'start'}
          fontSize={3}
          fill="#111"
          stroke="white"
          strokeWidth={0.6}
          paintOrder="stroke"
        >
          {m.note.slice(0, 32)}
        </text>
      )}
    </g>
  );
}
type Props = {
  content: ImageContent;
  heading: string;
  instruction: string;
  workKey?: string;
  parentPreview?: boolean;
  onInsertQuote?: (text: string) => void;
};
export function StudyImage({ content, heading, instruction, workKey, parentPreview, onInsertQuote }: Props) {
  const url = '/api/agent/study-image' + (parentPreview ? '-preview' : '') + '?asset=' + content.asset;
  const figure = useRef<HTMLElement>(null);
  const [printError, setPrintError] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [aspect, setAspect] = useState<number>();
  const scale = content.calibration;
  const [credit, setCredit] = useState<ImageCredit>();
  const [failed, setFailed] = useState(false);
  const [edit, setEdit] = useState<Mark>(initial);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [end, setEnd] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [temp, setTemp] = useState<Mark[]>([]);
  const [saved, persist] = useToolDraft('image/' + workKey + '/' + content.asset, empty, validMarks);
  const marks = workKey ? saved : temp;
  const setMarks = workKey ? persist : setTemp;
  useEffect(() => {
    const controller = new AbortController();
    setCredit(undefined);
    setFailed(false);
    fetch(url + '&info=1', { signal: controller.signal, cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) return;
        const result = imageCredit.safeParse((await r.json()).credit);
        if (result.success && !controller.signal.aborted) setCredit(result.data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [url]);
  function detail(x: number, y: number) {
    setZoom(2);
    requestAnimationFrame(() => {
      const el = viewport.current;
      if (el) {
        el.scrollLeft = (el.scrollWidth * x) / 100 - el.clientWidth / 2;
        el.scrollTop = (el.scrollHeight * y) / 100 - el.clientHeight / 2;
      }
    });
  }
  const ready =
    edit.note.trim() &&
    (!pair(edit.kind) ||
      (['area', 'circle'].includes(edit.kind)
        ? edit.x !== edit.endX && edit.y !== edit.endY
        : edit.x !== edit.endX || edit.y !== edit.endY));
  return (
    <figure ref={figure} className="min-w-0 space-y-3">
      <div className="flex flex-wrap gap-2 print:hidden">
        <button type="button" className={button} aria-pressed={zoom === 1} onClick={() => setZoom(1)}>
          Vue entière
        </button>
        <button type="button" className={button} aria-pressed={zoom > 1} onClick={() => detail(50, 50)}>
          Agrandir ×2
        </button>
        {content.focus && (
          <button type="button" className={button} onClick={() => detail(content.focus!.x, content.focus!.y)}>
            Voir le détail « {content.focus.label} »
          </button>
        )}
        <button
          type="button"
          className={button}
          onClick={() => {
            if (figure.current)
              void printStudyImage(
                figure.current,
                heading,
                instruction,
                content.description,
                credit,
                scale
              ).catch(() => setPrintError(true));
          }}
        >
          Imprimer la fiche
        </button>
      </div>
      <div
        ref={viewport}
        tabIndex={0}
        aria-label="Image à explorer"
        className="max-h-[65vh] overflow-auto rounded-btn border border-line print:max-h-none print:overflow-visible"
      >
        <div
          className="relative print:!w-full"
          style={{ width: zoom * 100 + '%' }}
          onClick={(event) => {
            if (!placing || failed) return;
            const rect = event.currentTarget.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const x = bound((100 * (event.clientX - rect.left)) / rect.width),
              y = bound((100 * (event.clientY - rect.top)) / rect.height);
            setEdit(end ? { ...edit, endX: x, endY: y } : { ...edit, x, y });
            if (pair(edit.kind)) setEnd(!end);
          }}
        >
          {/* The private endpoint authorizes each original request. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="block h-auto w-full"
            src={url}
            alt={content.description}
            onError={() => setFailed(true)}
            onLoad={(e) => {
              setFailed(false);
              setAspect(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth);
            }}
          />
          {!failed && (
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 size-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              {scale && (
                <g>
                  <rect x="0" y="94" width={scale.span_percent} height="4" fill="white" opacity=".85" />
                  <line
                    x1="0"
                    x2={scale.span_percent}
                    y1="96"
                    y2="96"
                    stroke="black"
                    strokeWidth="3"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              )}
              {marks.map((m, i) => (
                <Shape m={m} n={i + 1} key={i} />
              ))}
              {placing && <Shape m={edit} n={marks.length + 1} />}
            </svg>
          )}
        </div>
      </div>
      {printError && (
        <p role="alert">L’impression n’a pas marché. Attends que l’image s’affiche en entier, puis réessaie.</p>
      )}
      {failed && <p role="status">L’image ne s’affiche pas. Sa description se trouve juste en dessous.</p>}
      {scale && (
        <p>
          La barre noire en bas à gauche de l’image représente {scale.value} {scale.unit}. {scale.source} Pour
          mesurer une distance, touche « Marquer un indice » et choisis la forme « Trait ».
        </p>
      )}
      {credit && (
        <figcaption className="text-sm">
          {credit.origin === 'illustration' ? 'Illustration pédagogique' : 'Document'} · {credit.title} ·{' '}
          {credit.creator}
          {credit.date && ', ' + credit.date} · {credit.source} ·{' '}
          {credit.license_url ? (
            <a href={credit.license_url} className="underline" target="_blank" rel="noreferrer">
              {credit.rights}
            </a>
          ) : (
            credit.rights
          )}{' '}
          · Image convertie pour l’écran{credit.page && ' · page ' + credit.page}{' '}
          {credit.source_url && (
            <a className="underline" href={credit.source_url} target="_blank" rel="noreferrer">
              Consulter la source
            </a>
          )}
          {credit.publication_date && <span> · Publication · {credit.publication_date}</span>}
          {credit.unknowns && <span> · Ce qu’on ne sait pas · {credit.unknowns}</span>}
        </figcaption>
      )}
      <details>
        <summary className="tap cursor-pointer">Lire la description de l’image</summary>
        <p>{content.description}</p>
      </details>
      <div className="space-y-2 print:hidden">
        {!placing && marks.length < 12 && (
          <button
            type="button"
            className={button}
            onClick={() => {
              setEditingIndex(null);
              setEdit(initial);
              setEnd(false);
              setPlacing(true);
            }}
          >
            Marquer un indice
          </button>
        )}
        {placing && (
          <fieldset className="space-y-2 rounded-btn border border-line p-3">
            <legend>Mon indice {(editingIndex ?? marks.length) + 1}</legend>
            <label>
              Forme{' '}
              <select
                value={edit.kind}
                onChange={(e) => {
                  setEdit({ ...edit, kind: e.target.value as Mark['kind'] });
                  setEnd(false);
                }}
              >
                {kindsKeys().map((k) => (
                  <option key={k} value={k}>
                    {kinds[k]}
                  </option>
                ))}
              </select>
            </label>
            <p>
              {pair(edit.kind)
                ? 'Touche l’image deux fois, au début puis à la fin de la forme. Tu peux aussi régler les positions ci-dessous.'
                : 'Touche un détail de l’image ou règle sa position ci-dessous.'}
            </p>
            {pair(edit.kind) && (
              <label>
                Position à placer{' '}
                <select value={end ? 'fin' : 'début'} onChange={(e) => setEnd(e.target.value === 'fin')}>
                  <option>début</option>
                  <option>fin</option>
                </select>
              </label>
            )}
            <div className="flex flex-wrap gap-3">
              {(['x', 'y'] as const).map((axis) => {
                const field = end ? (axis === 'x' ? 'endX' : 'endY') : axis;
                return (
                  <label key={axis}>
                    {axis === 'x' ? 'Depuis la gauche' : 'Depuis le haut'}{' '}
                    <input
                      type="number"
                      min={0}
                      max={100}
                      className="w-16"
                      value={edit[field]}
                      onChange={(e) => setEdit({ ...edit, [field]: bound(Number(e.target.value)) })}
                    />{' '}
                    %
                  </label>
                );
              })}
            </div>
            <label className="block">
              Quel détail observes-tu ?
              <input
                className="block w-full rounded border border-line p-2"
                maxLength={220}
                value={edit.note}
                onChange={(e) => setEdit({ ...edit, note: e.target.value })}
              />
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                className={button}
                disabled={!ready}
                onClick={() => {
                  const mark = { ...edit, note: edit.note.trim() };
                  setMarks((prev) =>
                    editingIndex === null
                      ? [...prev, mark].slice(0, 12)
                      : prev.map((previous, index) => (index === editingIndex ? mark : previous))
                  );
                  setPlacing(false);
                }}
              >
                Garder mon indice
              </button>
              <button type="button" className={button} onClick={() => setPlacing(false)}>
                Annuler
              </button>
            </div>
          </fieldset>
        )}
      </div>
      {marks.length > 0 && (
        <ol className="space-y-2">
          {marks.map((m, i) => (
            <li key={i}>
              <strong>
                {i + 1}. {kinds[m.kind]}
              </strong>{' '}
              · {location(m.x, m.y)} · {m.note}
              {scale && aspect && (m.kind === 'arrow' || m.kind === 'link') && (
                <p>
                  Distance mesurée ·{' '}
                  {new Intl.NumberFormat('fr-FR', { maximumSignificantDigits: 3 }).format(
                    (Math.hypot(m.endX - m.x, (m.endY - m.y) * aspect) * scale.value) / scale.span_percent
                  )}{' '}
                  {scale.unit}
                </p>
              )}
              {content.review_prompts
                ?.filter((p) => p.kind === m.kind)
                .map((p) => (
                  <details key={p.kind}>
                    <summary className="tap">Vérifier cet indice : {p.criterion}</summary>
                    <p>
                      Ton indice · {kinds[m.kind]}, {location(m.x, m.y)}. {p.question}
                    </p>
                  </details>
                ))}
              <div className="flex flex-wrap gap-2 print:hidden">
                {onInsertQuote && (
                  <button
                    type="button"
                    className={button}
                    onClick={() =>
                      onInsertQuote(
                        'Dans « ' + heading + ' », ' + location(m.x, m.y) + ', je remarque ' + m.note + '.'
                      )
                    }
                  >
                    Utiliser cet indice dans ma réponse
                  </button>
                )}
                <button
                  type="button"
                  className={button}
                  disabled={placing}
                  onClick={() => {
                    setEdit({ ...m });
                    setEnd(false);
                    setEditingIndex(i);
                    setPlacing(true);
                    requestAnimationFrame(() =>
                      figure.current?.querySelector('fieldset')?.scrollIntoView?.({ block: 'nearest' })
                    );
                  }}
                >
                  Déplacer ou modifier l’indice {i + 1}
                </button>
                <button
                  type="button"
                  className={button}
                  disabled={placing}
                  onClick={() => setMarks((prev) => prev.filter((_, j) => i !== j))}
                >
                  Retirer l’indice {i + 1}
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
      {workKey && parentPreview && (
        <ParentImageCopy
          key={workKey + content.asset}
          work={workKey}
          asset={content.asset}
          title={heading}
          instruction={instruction}
          criteria={content.review_prompts}
        />
      )}
      {workKey && !parentPreview && (
        <PaperCopy
          key={workKey + content.asset}
          work={workKey}
          asset={content.asset}
          marks={marks}
          restore={setMarks}
          insert={onInsertQuote}
        />
      )}
      <p className="hidden min-h-24 border-b border-black print:block">
        Je montre mon indice sur le document. Ce détail m’aide à comprendre que…
      </p>
    </figure>
  );
}
