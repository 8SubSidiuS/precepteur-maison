'use client';
import { animate } from 'framer-motion';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useCalmMotion } from '@/ui/hooks';
import { chartNumber } from '@/engines/lesson-visual/activities/chart-reading';
import { chartDrawing, chartScale, chartHeight, french } from '@/engines/lesson-visual/activities/figures';
import { gearDuration, turnsLabel } from '@/engines/lesson-visual/activities/gears';
import { gearDrawing, rollDice, simulate, simulationDrawing, prepareSolidDrawing } from '@/engines/lesson-visual/activities/models';
import type { ActivityOf } from '@/engines/lesson-visual/activities/schema';
import { Button } from '@/ui/kit';
import { decimalInput, fieldStyle } from './Answers';
import { Picture } from './Placement';

export function Chart({ activity: a, onAttempt, stacked = false }: { activity: ActivityOf<'chart'>; onAttempt?: () => void; stacked?: boolean }) {
  const [entry, write] = useState(''),
    [message, report] = useState(''),
    [solved, solve] = useState(false),
    [cursor, read] = useState<number | null>(null),
    [readAxis, follow] = useState<'x' | 'y'>('x');
  const expected = a.data[a.target],
    unit = a.unit ? ' ' + a.unit : '';

  const feedbackId = useId();
  const field = useRef<HTMLInputElement>(null);
  const horizontal = useRef<HTMLSelectElement>(null);
  const [column, chooseColumn] = useState('');
  const x = chartNumber(expected.x);
  const hours = /^heures?$/iu.test(a.x_label);
  const xLabel = hours ? `à ${x} h` : `pour ${a.x_label} = ${x}`;
  function verifyEntry() {
    if (solved) return;
    if (a.task === 'plot' && column === '') {
      report('Choisis d’abord le repère du bas.');
      horizontal.current?.focus();
      return;
    }
    const value = decimalInput(entry);
    if (!Number.isFinite(value)) {
      report(!entry.trim() ? (a.task === 'plot' ? 'Écris la hauteur du point.' : 'Écris le nombre que tu lis sur le graphique.')
        : 'Écris seulement le nombre. Tu peux utiliser une virgule.');
      field.current?.focus();
      return;
    }
    const horizontalValue = a.task === 'plot' ? Number(column) : expected.x;
    check(horizontalValue, value, 0);
    if (horizontalValue !== expected.x) horizontal.current?.focus();
    else if (value !== expected.y) field.current?.focus();
  }

  function check(x: number, y: number, tol: number) {
    onAttempt?.();
    const ok = x === expected.x && Math.abs(y - expected.y) <= tol;
    solve(ok);
    if (a.task === 'plot') {
      if (ok) {
        // Un point posé sur la courbe remplace aussi l’essai au clavier.
        chooseColumn(String(expected.x));
        write(chartNumber(expected.y));
        report('C’est juste ! Les deux traits se croisent sur ton point.');
      } else {
        report(x !== expected.x ? `Cherche ${chartNumber(expected.x)} en bas du graphique.`
          : `Tu as trouvé le bon repère en bas. Cherche la hauteur de ${chartNumber(expected.y)}${unit} à gauche.`);
      }
      return;
    }
    report(
      ok
        ? `C’est juste ! ${a.y_label} ${xLabel} : ${chartNumber(expected.y)}${unit}.`
        : 'Regarde en bas le repère ' +
            chartNumber(expected.x) +
            ', puis remonte droit jusqu’à la bonne hauteur.'
    );
  }

  function plot(e: React.MouseEvent<HTMLDivElement>) {
    if (solved) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const x = ((e.clientX - box.left) * 360) / box.width,
      y = ((e.clientY - box.top) * chartHeight) / box.height;
    const scale = chartScale(a);
    check(
      Math.abs(x - scale.x(expected.x)) <= 12 ? expected.x : NaN,
      scale.valueAt(y),
      (scale.max - scale.min) * 0.04
    );
  }

  const valueField = <>
    <label className="block space-y-1">
      <span className="block font-medium">
        {a.task === 'plot' ? `À gauche · ${a.y_label}` : `${a.y_label} ${xLabel}`}
        {unit ? ' (en ' + a.unit + ')' : ''}
      </span>
      <input
        className={fieldStyle}
        inputMode="decimal"
        maxLength={Math.max(20, chartNumber(expected.y).length + 1)}
        ref={field}
        enterKeyHint="done"
        aria-describedby={message ? feedbackId : undefined}
        onKeyDown={event => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) verifyEntry();
        }}
        value={entry}
        onChange={(e) => {
          write(e.target.value);
          solve(false);
          report('');
        }}
      />
    </label>
    {!solved && <Button size="sm" onClick={verifyEntry}>
      {a.task === 'plot' ? 'Placer le point' : 'Vérifier la valeur'}
    </Button>}
  </>;

  return (
    <div className={stacked ? 'space-y-3' : 'grid grid-cols-1 items-start gap-5 @[38rem]/experience:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]'}>
      {a.task === 'plot' && (
        <p className="font-medium">
          Touche le graphique là où les deux repères se croisent.
          <span className="block">En bas, repère <strong>{x}{hours ? ' h' : ''}</strong>.</span>
          <span className="block">À gauche, repère <strong>{chartNumber(expected.y)}{unit}</strong>.</span>
        </p>
      )}
      <div className={a.task === 'plot' && !stacked
        ? 'min-w-0 space-y-3 @[38rem]/experience:col-start-1 @[38rem]/experience:[grid-row:1/3]'
        : 'min-w-0 space-y-3'}>
        <div
          onClick={a.task === 'plot' ? plot : undefined}
          className={a.task === 'plot' && !solved ? 'cursor-crosshair' : ''}
        >
          <Picture
            drawing={a.task === 'plot'
              ? chartDrawing(a, solved, solved ? a.target : null)
              : chartDrawing(a, true, cursor, readAxis)}
            alt={a.y_label + ' selon ' + a.x_label}
          />
        </div>
        {a.task === 'read' && (
          <>
            <label className="block space-y-1">
              <span className="block font-medium">Aide : suivre un repère sur le graphique</span>
              <select
                className={fieldStyle + ' max-w-full'}
                value={cursor ?? ''}
                onChange={(e) => {
                  const i = e.target.value;
                  follow('x');
                  read(i === '' ? null : Number(i));
                  if (i !== '') onAttempt?.();
                }}
              >
                <option value="">Choisir un repère ({a.x_label.toLowerCase()})</option>
                {a.data.map((p, i) => (
                  <option key={p.x} value={i}>
                    {a.x_label} : {chartNumber(p.x)}
                  </option>
                ))}
              </select>
            </label>
            {cursor !== null && (
              <div className="space-y-2 border-s-2 border-wax ps-3">
                <p role="status" className="font-medium text-ink">
                  {readAxis === 'x'
                    ? `Pars de ${chartNumber(a.data[cursor].x)} en bas. Suis le trait jusqu’au point entouré.`
                    : `Depuis ce point, va vers la gauche. Tu lis ${chartNumber(a.data[cursor].y)}${unit}.`}
                </p>
                <Button size="sm" variant="secondary" onClick={() => follow(readAxis === 'x' ? 'y' : 'x')}>
                  {readAxis === 'x' ? 'Suivre le trait vers la gauche' : 'Repartir du bas'}
                </Button>
              </div>
            )}
          </>
        )}
        <details className="child-options min-w-0">
          <summary>Voir les valeurs dans un tableau</summary>
          <table className="w-full table-fixed rounded-btn border border-line text-left [overflow-wrap:anywhere]">
            <thead>
              <tr className="border-b border-line bg-raised">
                <th className="px-3 py-1.5">{a.x_label}</th>
                <th className="px-3 py-1.5">
                  {a.y_label}
                  {unit}
                </th>
              </tr>
            </thead>
            <tbody>
              {a.data.map((p, i) => (
                <tr key={p.x} className={i === cursor ? 'border-b border-line bg-wax-soft' : 'border-b border-line/60 last:border-0'}>
                  <td className="px-3 py-1.5 tabular-nums">{chartNumber(p.x)}</td>
                  <td className="px-3 py-1.5 font-semibold tabular-nums">
                    {i === a.target && a.task === 'read' && !solved ? '?' : chartNumber(p.y)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>
      <div className="min-w-0 space-y-3">
        {a.task === 'plot' ? (
          <details className="child-options min-w-0">
            <summary>Placer le point au clavier</summary>
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="block font-medium">En bas · {a.x_label}</span>
                <select ref={horizontal} className={fieldStyle} value={column}
                  aria-describedby={message ? feedbackId : undefined}
                  onChange={event => {
                    chooseColumn(event.target.value);
                    solve(false);
                    report('');
                  }}>
                  <option value="">Choisir un repère</option>
                  {a.data.map(p => <option key={p.x} value={p.x}>{chartNumber(p.x)}</option>)}
                </select>
              </label>
              {valueField}
            </div>
          </details>
        ) : valueField}
        <p id={feedbackId} role="status" className="font-medium text-ink">
          {message}
        </p>
      </div>
    </div>
  );
}

function GearPicture({ activity, input, hidden, alt }: {
  activity: ActivityOf<'simulation'>;
  input: number;
  hidden: boolean;
  alt: string;
}) {
  const calm = useCalmMotion();
  const [position, setPosition] = useState(input);
  const current = useRef(input);
  useEffect(() => {
    const duration = calm ? 0 : gearDuration(current.current, input, activity.factor ?? 2);
    function move(turns: number) {
      current.current = turns;
      setPosition(turns);
    }
    if (!duration) {
      move(input);
      return;
    }
    const playback = animate(current.current, input, { duration, ease: 'linear', onUpdate: move });
    return () => playback.stop();
  }, [input, activity.factor, calm]);
  return <Picture drawing={gearDrawing(activity, input, hidden, calm ? input : position)} alt={alt} />;
}

export function Simulation({
  activity: a,
  targetTurns,
  onAttempt,
  stacked = false,
}: {
  activity: ActivityOf<'simulation'>;
  targetTurns?: number;
  onAttempt?: () => void;
  stacked?: boolean;
}) {
  const [n, setN] = useState(targetTurns ?? (a.model === 'dice' ? 100 : a.model === 'shadow' ? 8 : 1)),
    [counts, setCounts] = useState<number[]>();
  const [reference, markHeight] = useState<number | null>(null);
  const model = simulate(a, n),
    dice = a.model === 'dice';
  const hidden = targetTurns !== undefined;
  const gears = 'teeth' in model ? model.teeth : undefined;
  const description = gears ? 'Roue 1, ' + gears.driver + ' dents. Roue 2, ' + gears.driven + ' dents. ' : '';
  const alt = description + (hidden ? 'Roue 1, ' + turnsLabel(n) + '. Roue 2 à calculer.' : model.outputLabel + ' : ' + model.formattedOutput);
  function roll() {
    setCounts(rollDice(n));
    onAttempt?.();
  }
  return (
    <div className={stacked ? 'space-y-3' : 'grid grid-cols-1 items-start gap-5 @[38rem]/experience:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]'}>
      <div className="min-w-0">
        {a.model === 'gears'
          ? <GearPicture activity={a} input={n} hidden={hidden} alt={alt} />
          : <Picture drawing={simulationDrawing(a, n, counts, reference)} alt={alt} />}
      </div>
      <div className="min-w-0 space-y-3">
        <p className="text-[0.95rem] text-ink">{model.rule}</p>
        <label className="block space-y-1">
          <span className="block font-medium">
            {model.inputLabel} · {french(n)}
          </span>
          <input
            className="block min-h-11 w-full accent-accent"
            type="range"
            min={dice ? 10 : 0}
            max={dice ? 100 : 20}
            step={dice ? 10 : 0.25}
            value={n}
            onChange={(e) => {
              setN(e.target.valueAsNumber);
              setCounts(undefined);
              onAttempt?.();
            }}
          />
        </label>
        {hidden ? <Button size="sm" variant="secondary" disabled={n === targetTurns}
          onClick={() => { setN(targetTurns); onAttempt?.(); }}>
          Revenir à {turnsLabel(targetTurns)}
        </Button> : <p className="font-semibold text-ink">
          {model.outputLabel} : {model.formattedOutput}
        </p>}
        {a.model === 'shadow' && <div className="space-y-2">
          <Button size="sm" variant="secondary" onClick={() => {
            markHeight(reference === null ? n : null);
            onAttempt?.();
          }}>{reference === null ? 'Marquer la hauteur de l’ombre' : 'Effacer la marque'}</Button>
          {reference !== null && <p className="text-sm text-ink">
            Le trait pointillé garde la première hauteur, {french(reference * (a.factor ?? 2))} cm.
            {reference === n ? ' Change la taille de l’objet pour comparer.' : n > reference ? ' La nouvelle ombre le dépasse.' : ' La nouvelle ombre est en dessous.'}
          </p>}
        </div>}
        {dice && (
          <>
            <Button size="sm" variant="primary" onClick={roll}>
              Lancer le dé ({n} fois)
            </Button>
            {counts && (
              <p role="status" className="text-[0.92rem] font-medium text-ink">
                {counts.map((c, i) => 'Face ' + (i + 1) + ' : ' + c).join(' · ')}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function Solid({
  activity: a,
  flatHint,
  onAttempt,
  stacked = false,
}: {
  activity: ActivityOf<'solid_net'>;
  flatHint?: string;
  onAttempt?: () => void;
  stacked?: boolean;
}) {
  const [fold, setFold] = useState(100),
    [rotation, turn] = useState(0);
  const draw = useMemo(() => prepareSolidDrawing(a, rotation), [a, rotation]);
  const calm = useCalmMotion();
  const playback = useRef<ReturnType<typeof animate> | null>(null);
  const target = useRef(100);
  useEffect(() => {
    if (calm) { playback.current?.stop(); setFold(target.current); }
    return () => playback.current?.stop();
  }, [calm]);
  const view = fold === 0 ? 'Patron à plat'
    : fold < 65 ? 'Les côtés pivotent autour du fond'
    : fold === 65 ? 'Les côtés sont relevés'
    : fold < 100 ? 'Le couvercle pivote autour de son pli'
    : 'Boîte fermée';
  function moveFold(next: number, glide: boolean) {
    playback.current?.stop();
    target.current = next;
    if (glide && !calm && fold !== next) {
      playback.current = animate(fold, next, {
        duration: .3 + Math.abs(next - fold) * .012, ease: 'easeInOut', onUpdate: setFold,
      });
    } else setFold(next);
    onAttempt?.();
  }
  return (
    <div className={stacked ? 'space-y-3' : 'grid grid-cols-1 items-start gap-5 @[38rem]/experience:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]'}>
      <div className="min-w-0">
        <Picture
          drawing={draw(fold)}
          alt={view + '. Dimensions de la boîte en centimètres, ' + [a.width, a.height, a.depth].join(' × ') + '. Un losange marque le couvercle.'}
        />
      </div>
      <div className="min-w-0 space-y-3">
        <p className="font-semibold text-ink">{view}.</p>
        {fold === 0 && flatHint && <p>{flatHint}</p>}
        <div role="group" aria-label="Observer un pli" className="flex flex-wrap gap-2">
          {([[0, 'Mettre à plat'], [65, 'Relever les côtés'], [100, 'Fermer le couvercle']] as const).map(([value, name]) =>
            <Button key={value} size="sm" variant={fold === value ? 'soft' : 'secondary'} aria-pressed={fold === value}
              onClick={() => moveFold(value, true)}>{name}</Button>)}
        </div>
        <label className="block space-y-1">
          <span className="block font-medium">Plier ou déplier à ton rythme</span>
          <input
            type="range"
            className="block min-h-11 w-full accent-accent"
            min={0}
            max={100}
            value={Math.round(fold)}
            aria-valuetext={view}
            onChange={e => moveFold(e.currentTarget.valueAsNumber, false)}
          />
        </label>
        <label className="block space-y-1">
          <span className="block font-medium">Tourner la boîte pour voir ses faces · {rotation}°</span>
          <input
            type="range"
            className="block min-h-11 w-full accent-accent"
            min={0}
            max={360}
            value={rotation}
            onChange={(e) => {
              turn(e.target.valueAsNumber);
              onAttempt?.();
            }}
          />
        </label>
      </div>
    </div>
  );
}
