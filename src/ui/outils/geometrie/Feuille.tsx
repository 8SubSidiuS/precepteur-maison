'use client';

/**
 * La feuille de géométrie : on choisit UN instrument, puis « clic, puis clic ». La figure est la liste des
 * opérations gardée dans le brouillon (annuler / rétablir déplacent un curseur), le programme de construction
 * s'écrit à mesure, et chaque instrument s'aimante sur les points et les tracés.
 * La même feuille sert au travail libre et aux défis du permis (qui donnent une figure de départ verrouillée).
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  angleBetween,
  applyOp,
  dist,
  formatDeg,
  posOf,
  replay,
  roundDeg,
  supportOfObject,
  type DefiCheck,
  type Op,
  type Pt,
  type Snap,
} from '@/engines/geometry';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Hint, isTypingTarget } from '@/ui/dojo/games/parts';
import { useCalmMotion, useUiSound } from '@/ui/hooks';
import { Button, Card, CompanionSays, ReadAloudButton } from '@/ui/kit';
import { useFocusRescue } from '@/ui/kit/Controls';
import { WRAPPING_SPEECH } from '@/ui/lecons/parts';
import { useStudyState } from '@/ui/lecons/useStudyState';
import { checkConstruction } from '@/engines/geometry/constructionCheck';
import type { ConstructionGoal } from '@/engines/lesson-visual/activities/schema';
import { useToolDraft } from '../useToolDraft';
import { DefiPanel } from './DefiPanel';
import { needsRadius, nextMove, type DefiSpec } from './defis-spec';
import { EMPTY_DRAFT, MAX_OPS, isFeuilleDraft, type FeuilleDraft } from './draft';
import { feedbackFor } from './feedback';
import {
  DEFAULT_PREFS,
  clickStep,
  dragSquare,
  eraseStep,
  eraseTargetsPreview,
  flipSquare,
  hasProgress,
  instructionFor,
  pickErasable,
  placeBuiltDefault,
  resetStep,
  slideSquare,
  snapForStep,
  squareSupport,
  startStep,
  traceSquare,
  typedStep,
  type CompassShape,
  type Ctx,
  type Instrument,
  type Prefs,
  type ProtractorMode,
  type RuleMode,
  type SquareMode,
  type Step,
  type StepResult,
  type Tone,
} from './instruments';
import { SHEET, clampToSheet, type Paper } from './layout';
import { ActionsBar, COMPASS_RADIUS_ID, ConfirmClear, InstrumentBar, InstrumentStepRail, INSTRUMENT_NAMES, OptionsPanel, PaperZoom, ProgramPanel } from './Panels';
import { Sheet, type FocusItem } from './Sheet';

/** `useLayoutEffect` dans le navigateur ; côté serveur, un effet ordinaire (qui ne s'y exécute pas). */
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const NO_OPS: readonly Op[] = [];
const EMPTY_SET: ReadonlySet<string> = new Set();

const SNAP_PX = 16;
const SNAP_PX_TRACKPAD = 24;

function snapRadiusCm(scale: number): number {
  const trackpad = typeof document !== 'undefined' && document.documentElement.dataset.pointer === 'trackpad';
  return Math.min(0.9, Math.max(0.3, (trackpad ? SNAP_PX_TRACKPAD : SNAP_PX) / scale));
}

export interface FeuilleProps {
  /** La clé du brouillon (une par feuille : libre, ou un défi). */
  draftKey: string;
  defi?: DefiSpec;
  /** Le défi est déjà réussi. */
  defiSolved?: boolean;
  /** L'enfant a demandé « Je vérifie » et c'est réussi. */
  onDefiSolved?: () => void;
}

export function Feuille({ draftKey, ...options }: FeuilleProps) {
  const [draft,setDraft]=useToolDraft<FeuilleDraft>(draftKey, EMPTY_DRAFT, isFeuilleDraft);
  return <DrawingSheet {...options} draft={draft} setDraft={setDraft} baseOps={options.defi?.baseOps ?? NO_OPS}/>;
}

type GuidedMeasure = { tool: 'rule' | 'protractor'; cue: string };

export function LessonDrawingSheet({baseOps,onAttempt,measure,workKey,part='feuille',goal}:{
  baseOps:readonly Op[];onAttempt?:()=>void;measure?:GuidedMeasure;
  workKey?:string;part?:string;goal?:ConstructionGoal;
}) {
  const [draft,setDraft]=useStudyState(workKey,part,EMPTY_DRAFT,isFeuilleDraft);
  const [checked,verify]=useState<FeuilleDraft>();
  const result=goal && checked===draft ? checkConstruction(baseOps,draft.ops.slice(0,draft.cursor),goal) : undefined;
  return <>
    <DrawingSheet draft={draft} setDraft={setDraft} baseOps={baseOps} onAttempt={onAttempt} measure={measure}/>
    {goal && <div className="space-y-2 rounded-btn border border-line bg-raised p-3">
      <Button variant="secondary" onClick={()=>verify(draft)}>Vérifier mon tracé</Button>
      <p role="status" className="font-medium empty:hidden">{result && (result.status==='done' ? 'Bravo ! ' : '')}{result?.message}</p>
    </div>}
  </>;
}

function DrawingSheet({draft,setDraft,baseOps,onAttempt,measure,defi,defiSolved=false,onDefiSolved}:Omit<FeuilleProps,'draftKey'> & {
  draft:FeuilleDraft;setDraft:(update:(draft:FeuilleDraft)=>FeuilleDraft)=>void;
  baseOps:readonly Op[];onAttempt?:()=>void;measure?:GuidedMeasure;
}) {
  const {companionInstructions}=useAgeUi();
  const play=useUiSound();
  const userOps = useMemo(() => draft.ops.slice(0, draft.cursor), [draft.ops, draft.cursor]);
  const replayed = useMemo(() => replay([...baseOps, ...userOps], baseOps.length), [baseOps, userOps]);
  const fig = replayed.figure;
  const backup = draft.backup ?? null;

  const [prefs, setPrefs] = useState<Prefs>(() => measure?.tool === 'rule'
    ? { ...DEFAULT_PREFS, rule: 'measure' } : DEFAULT_PREFS);
  const [showTools, setShowTools] = useState(false);
  const toolButton = useRef<HTMLButtonElement>(null);
  const [returnTool, setReturnTool] = useState<'square' | 'coding' | null>(null);
  const [instrument, setInstrument] = useState<Instrument>(measure?.tool ?? 'point');
  const [step, setStep] = useState<Step>(() => startStep(instrument, prefs));
  const calm = useCalmMotion();
  const [freshCurve, setFreshCurve] = useState<{ id: string; start: number } | null>(null);
  const finishTrace = useCallback(() => setFreshCurve(null), []);
  const [pointer, setPointer] = useState<Pt | null>(null);
  const [keyAim, setKeyAim] = useState<Pt | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: Tone } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [verdict, setVerdict] = useState<{ check: DefiCheck; stamp: string } | null>(null);
  const [scale, setScale] = useState(40);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const clearButtonRef = useRef<HTMLButtonElement | null>(null);
  const restoreButtonRef = useRef<HTMLButtonElement | null>(null);
  const afterClearFocus = useRef<'clear' | 'restore' | null>(null);
  useFocusRescue(wrapperRef);

  useEffect(() => {
    const target = afterClearFocus.current;
    if (!target) return;
    afterClearFocus.current = null;
    const button = target === 'clear' ? clearButtonRef.current : restoreButtonRef.current;
    if (button && !button.disabled) button.focus();
    else wrapperRef.current?.focus();
  });

  // L'échelle réelle (pixels par cm) règle la taille de l'aimantation et des traits.
  useBrowserLayoutEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setScale(w / SHEET.w);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [draft.zoom]);

  const radius = snapRadiusCm(scale);
  const ctx: Ctx = useMemo(
    () => ({ fig, locked: replayed.locked, radius, grid: draft.paper !== 'blanc' }),
    [fig, replayed.locked, radius, draft.paper]
  );

  const aim = pointer ?? keyAim;
  const snap: Snap | null = useMemo(
    () => (aim && step.i !== 'eraser' ? snapForStep(step, ctx, clampToSheet(aim)) : null),
    [aim, step, ctx]
  );

  const hot = useMemo(() => {
    if (step.i !== 'eraser') return EMPTY_SET;
    const target = step.armed ? { kind: 'point' as const, id: step.armed } : aim ? pickErasable(fig, clampToSheet(aim), radius) : null;
    return new Set(eraseTargetsPreview(fig, target));
  }, [step, aim, fig, radius]);

  const say = useCallback((text: string | null, tone: Tone = 'info') => {
    setVerdict(null);
    setMessage(text ? { text, tone } : null);
  }, []);

  /* ---------------- appliquer le résultat d'un instrument ---------------- */

  const commit = (result: StepResult) => {
    setFreshCurve(null);
    const keepRadius = (s: Step) => {
      if (s.i === 'compass') setPrefs((p) => ({ ...p, compassRadius: s.radius }));
    };
    if (result.ops.length === 0) {
      setStep(result.step);
      keepRadius(result.step);
      // La consigne de la règle indique déjà le geste suivant.
      say(result.step.i === 'rule' && result.step.first && result.tone === 'info' ? null : result.say, result.tone);
      if (result.tone !== 'hint' && result.step.i !== 'protractor') setTyped('');
      return;
    }
    let figure = fig;
    const applied: Array<{ op: Op; created: string[] }> = [];
    for (const op of result.ops) {
      const r = applyOp(figure, op);
      if (!r.ok) {
        say(r.reason, 'hint');
        return;
      }
      figure = r.figure;
      applied.push({ op, created: r.created });
    }
    if (draft.cursor + result.ops.length > MAX_OPS) {
      say('La feuille est pleine. Efface un peu, ou recommence sur une feuille vide.', 'hint');
      return;
    }
    onAttempt?.();
    setDraft((d) => ({ ...d, ops: [...d.ops.slice(0, d.cursor), ...result.ops], cursor: d.cursor + result.ops.length, backup: null }));
    setStep(result.step);
    keepRadius(result.step);
    setTyped('');
    setConfirmClear(false);
    play('step');
    const last = applied[applied.length - 1];
    if (!calm && (last.op.t === 'circle' || last.op.t === 'arc')) {
      const curve = figure.objects.find(o => last.created.includes(o.id) && (o.kind === 'circle' || o.kind === 'arc'));
      if (curve && (curve.kind === 'arc' || curve.kind === 'circle')) {
        const center = posOf(figure, curve.c);
        const target = snap?.pos ?? aim;
        const start = curve.kind === 'arc' ? curve.from : center && target ? Math.atan2(target.y - center.y, target.x - center.x) : 0;
        setFreshCurve({ id: curve.id, start });
      }
    }
    say(feedbackFor(last.op, figure, last.created), result.tone === 'hint' ? 'info' : 'good');
    if (last.op.t === 'point') {
      const created = last.created.find((id) => figure.points.some((p) => p.id === id));
      if (created) setSelected(created);
    }
    if (last.op.t === 'erase') setSelected(null);
  };

  const submitTyped = () => commit(typedStep(step, typed, ctx));

  /* ---------------- clic, Entrée sur un élément, validation au clavier ---------------- */

  const pick = (pos: Pt) => {
    const p = clampToSheet(pos);
    setPointer(p);
    setKeyAim(null);
    if (step.i === 'eraser') return commit(eraseStep(step, pickErasable(fig, p, radius), ctx));
    const target = snapForStep(step, ctx, p);
    if (step.i === 'point' && target.kind === 'point') setSelected(target.id);
    commit(clickStep(step, target, ctx));
  };

  const activate = (item: FocusItem) => {
    if (step.i === 'eraser') return commit(eraseStep(step, { kind: item.kind, id: item.id }, ctx));
    // Au clavier : Entrée sur un point pose l'équerre à son aplomb ; Entrée encore sur le même point trace.
    if (step.i === 'square' && step.line && item.kind === 'point' && step.through && 'id' in step.through && step.through.id === item.id) {
      return commit(traceSquare(step, ctx));
    }
    const target: Snap = item.kind === 'point' ? { kind: 'point', id: item.id, pos: item.anchor } : { kind: 'object', id: item.id, pos: item.anchor };
    if (step.i === 'point' && item.kind === 'point') setSelected(item.id);
    commit(clickStep(step, target, ctx));
  };

  const onFocusItem = (item: FocusItem | null) => {
    setFocusedId(item?.id ?? null);
    if (item) {
      setKeyAim(item.anchor);
      setPointer(null);
    }
  };

  /* ---------------- annuler, rétablir, tout effacer ---------------- */

  const resetInstrument = () => {
    setFreshCurve(null);
    setStep((s) => resetStep(s));
    setTyped('');
  };

  const undo = () => {
    if (draft.cursor === 0) return;
    setDraft((d) => ({ ...d, cursor: Math.max(0, d.cursor - 1) }));
    setConfirmClear(false);
    resetInstrument();
    setSelected(null);
    say('C’est annulé. Pour le remettre, clique sur « Rétablir ».', 'info');
  };
  const redo = () => {
    if (draft.cursor >= draft.ops.length) return;
    setDraft((d) => ({ ...d, cursor: Math.min(d.ops.length, d.cursor + 1) }));
    setConfirmClear(false);
    resetInstrument();
    say('C’est remis.', 'info');
  };
  const clearAll = () => {
    afterClearFocus.current = 'restore';
    setDraft((d) => ({ ...d, backup: d.ops.slice(0, d.cursor), ops: [], cursor: 0 }));
    setConfirmClear(false);
    resetInstrument();
    setSelected(null);
    say('La feuille est vide. Tu peux la remettre avec « Remettre ma feuille ».', 'info');
  };
  const restore = () => {
    afterClearFocus.current = 'clear';
    setDraft((d) => ({ ...d, ops: d.backup ?? [], cursor: d.backup?.length ?? 0, backup: null }));
    say('Ta feuille est de retour.', 'good');
  };

  // Ctrl + Z et Ctrl + Y, partout sur la page (sauf quand l'enfant tape dans un champ : le champ garde son propre Ctrl + Z).
  const hotkeys = useRef({ undo, redo });
  hotkeys.current = { undo, redo };
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || isTypingTarget(event.target)) return;
      const k = event.key.toLowerCase();
      if (k === 'z' && !event.shiftKey) {
        event.preventDefault();
        hotkeys.current.undo();
      } else if (k === 'y' || (k === 'z' && event.shiftKey)) {
        event.preventDefault();
        hotkeys.current.redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* ---------------- instruments et réglages ---------------- */

  const chooseInstrument = (i: Instrument) => {
    setReturnTool(null);
    setFreshCurve(null);
    setInstrument(i);
    setStep(startStep(i, prefs));
    setTyped('');
    say(null);
    setConfirmClear(false);
  };
  const setMode = (patch: Partial<Prefs>, i: Instrument) => {
    setFreshCurve(null);
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setStep(startStep(i, next));
    setTyped('');
    say(null);
  };

  const slide = (delta: number) => {
    if (step.i !== 'square' || !step.line) return;
    const r = slideSquare(step, delta, ctx);
    setStep(r.step);
    say(r.say, r.say ? 'good' : 'info');
  };

  const renamePoint = (name: string): string | null => {
    if (!selected) return 'Choisis d’abord un point.';
    const op: Op = { t: 'rename', id: selected, name };
    const r = applyOp(fig, op);
    if (!r.ok) return r.reason;
    setDraft((d) => ({ ...d, ops: [...d.ops.slice(0, d.cursor), op], cursor: d.cursor + 1, backup: null }));
    say(feedbackFor(op, r.figure, r.created), 'good');
    return null;
  };

  /* ---------------- clavier sur la feuille ---------------- */

  const onSheetKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isTypingTarget(event.target)) return;
    const arrows: Record<string, Pt> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: 1 },
      ArrowDown: { x: 0, y: -1 },
    };
    const arrow = arrows[event.key];
    if (arrow) {
      event.preventDefault();
      if (step.i === 'square' && step.line) {
        // L'équerre avance dans le sens de la flèche, le long de sa droite.
        const support = squareSupport(step, fig)?.support ?? null;
        if (support) {
          const along = arrow.x * support.d.x + arrow.y * support.d.y;
          if (Math.abs(along) > 0.2) slide(Math.sign(along) * (event.shiftKey ? 0.1 : 0.5));
        }
        return;
      }
      const from = aim ?? (fig.points.length > 0 ? { x: fig.points[fig.points.length - 1].x, y: fig.points[fig.points.length - 1].y } : { x: SHEET.w / 2, y: SHEET.h / 2 });
      const stepCm = event.shiftKey ? 0.1 : 1;
      setPointer(null);
      setKeyAim(clampToSheet({ x: from.x + arrow.x * stepCm, y: from.y + arrow.y * stepCm }));
      return;
    }
    if (event.key === 'Enter' && event.target === event.currentTarget) {
      event.preventDefault();
      if (step.i === 'square' && step.line) return commit(traceSquare(step, ctx));
      if (!aim) {
        setKeyAim({ x: SHEET.w / 2, y: SHEET.h / 2 });
        say('Déplace le viseur avec les flèches, puis appuie sur Entrée.', 'hint');
        return;
      }
      pick(aim);
    }
  };

  const onRootKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return;
    if (hasProgress(step) || typed) {
      event.preventDefault();
      resetInstrument();
      say('J’ai annulé cette étape. Tu peux recommencer.', 'info');
    }
  };

  /* ---------------- défi ---------------- */

  const stamp = `${draft.ops.length}:${draft.cursor}`;
  const shownVerdict = verdict && verdict.stamp === stamp ? verdict.check : null;
  const verify = () => {
    if (!defi) return;
    const check = defi.check(fig);
    setVerdict({ check, stamp });
    if (check.ok) onDefiSolved?.();
  };

  /* ---------------- ce qu'on affiche ---------------- */

  const done = defi?.progress(fig, step, replayed.locked) ?? 0;
  const guiding = defi && !defiSolved;
  // Le défi donne déjà le geste à faire. Une erreur de manipulation et une mesure restent utiles.
  const showToolMessage = !shownVerdict && (!guiding || message?.tone === 'hint'
    || step.i === 'protractor' || step.i === 'eraser' || step.i === 'coding' || (step.i === 'rule' && step.mode === 'measure'));
  const instruction = instructionFor(step, fig);
  const selectedPoint = selected && fig.points.some((p) => p.id === selected) ? selected : null;
  const selectedLocked = selectedPoint ? replayed.locked.has(selectedPoint) : false;
  const reading = (() => {
    if (step.i !== 'protractor' || step.mode !== 'measure' || !step.base || !step.center) return null;
    const c = posOf(fig, 'id' in step.center ? step.center.id : '');
    const b = posOf(fig, 'id' in step.base ? step.base.id : '');
    const target = snap?.pos;
    if (!c || !b || !target || dist(target, c) < 0.1) return null;
    const deg = angleBetween(b, c, target);
    return deg === null ? null : `Tu lis ${formatDeg(roundDeg(deg))} sur la graduation qui part de 0°.`;
  })();

  // Ne pas demander de viser un objet absent. La règle ouvre le bon mode
  // sans toucher à la figure, et le retour reste un choix après le tracé.
  const segments = fig.objects.filter(obj => obj.kind === 'segment').length;
  const needsSupport = step.i === 'square' && !step.line && !fig.objects.some(obj => supportOfObject(fig, obj));
  const needsPair = step.i === 'coding' && segments < 2;
  const returnReady = step.i === 'rule' && !step.first &&
    ((returnTool === 'square' && fig.objects.some(obj => supportOfObject(fig, obj))) ||
     (returnTool === 'coding' && segments >= 2));
  const prepare = () => {
    chooseInstrument('rule');
    setMode({ rule: needsSupport ? 'line' : 'segment' }, 'rule');
    wrapperRef.current?.focus({ preventScroll: true });
    setReturnTool(needsSupport ? 'square' : 'coding');
  };

  const instructionBlock = needsSupport || needsPair ? (
    <Card tone="tinted" className="space-y-2 p-3" aria-live="polite" data-testid="consigne">
      <p className="reading font-medium">
        {needsSupport ? 'Pour poser ton équerre, trace d’abord une droite.'
          : segments === 0 ? 'Trace deux segments de même longueur avant de les marquer.'
            : 'Trace un deuxième segment de la même longueur que le premier.'}
      </p>
      <Button size="sm" variant="primary" onClick={prepare}>
        {needsSupport ? 'Tracer une droite avec la règle' : 'Tracer un segment avec la règle'}
      </Button>
    </Card>
  ) : companionInstructions ? (
    <div data-testid="consigne">
      <CompanionSays
        mood="curieux"
        size={46}
        text={instruction.text}
        className={WRAPPING_SPEECH}
        action={<InstrumentStepRail step={step} />}
      >
        {instruction.text}
        {instruction.of > 1 ? <span className="text-[0.82rem] text-ink-soft"> Étape {instruction.n} sur {instruction.of}</span> : null}
      </CompanionSays>
    </div>
  ) : (
    <Card tone="tinted" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2" aria-live="polite" data-testid="consigne">
      {/* Une base de largeur : sans elle, sur téléphone, la consigne se serre à côté de « Étape 2 sur 3 » (8 lignes de 120 px). */}
      <p className="reading min-w-0 flex-1 basis-52 text-[0.98rem] font-medium leading-snug text-ink">
        {instruction.text}
        {instruction.of > 1 ? <span className="text-[0.8rem] font-normal text-ink-soft"> · Étape {instruction.n} sur {instruction.of}</span> : null}
      </p>
      <InstrumentStepRail step={step} />
      <ReadAloudButton text={instruction.text} />
    </Card>
  );

  return (
    <div className="group/feuille @container/feuille space-y-2.5" onKeyDown={onRootKeyDown}>
      {defi ? (
        <DefiPanel defi={defi} done={done} solved={defiSolved} move={nextMove(defi, done, step, fig)}
          onSetRadius={needsRadius(defi, done, step) ? () => {
            const field = document.getElementById(COMPASS_RADIUS_ID);
            field?.focus({ preventScroll: true });
            field?.scrollIntoView?.({ block: 'center' });
          } : undefined}
        />
      ) : null}

      {measure && <div className="flex flex-wrap items-center justify-between gap-2">
        {step.i === measure.tool && step.mode === 'measure' &&
          <p className="min-w-0 flex-1 basis-44 text-sm font-medium leading-snug">{measure.cue}</p>}
        <button type="button" ref={toolButton} aria-expanded={showTools} onClick={() => setShowTools(!showTools)}
          className="press tap min-h-11 rounded-btn border border-line bg-raised px-3 py-1 text-sm font-semibold text-accent-deep dark:text-accent">
          {showTools ? 'Fermer la trousse' : INSTRUMENT_NAMES[instrument] + ' · Changer'}
        </button>
      </div>}
      {(!measure || showTools) && <InstrumentBar value={instrument} onChange={next => {
        chooseInstrument(next);
        if (measure) {
          setShowTools(false);
          toolButton.current?.focus({ preventScroll: true });
        }
      }} />}
      {/* Seule la barre fixe des instruments précède le tracé. Les retours, réglages et étapes
          changent de hauteur pendant la visée. Ils occupent la colonne voisine ou passent sous
          la feuille si elle est intégrée dans un document étroit. Au clavier, on règle avant de tracer. */}
      <div className="grid grid-cols-1 items-start gap-2.5 @[42rem]/feuille:grid-cols-[minmax(0,1fr)_clamp(17rem,34%,21rem)] @[42rem]/feuille:grid-rows-[max-content_1fr]">
        <div
          className={cn(
            'row-start-2 min-w-0 space-y-2 @[42rem]/feuille:col-start-2 @[42rem]/feuille:row-span-2 @[42rem]/feuille:row-start-1',
            'sticky top-[4.5rem] z-20 max-sm:static lg:top-2 [@media(max-height:30rem)]:static @max-[42rem]/feuille:static',
            'group-has-[input:focus,textarea:focus,select:focus]/feuille:static'
          )}
          data-testid="consigne-collante"
        >
          {!guiding && returnTool && returnReady && (
            <Button className="w-full" variant="primary" onClick={() => {
              chooseInstrument(returnTool);
              wrapperRef.current?.focus({ preventScroll: true });
            }}>
              {returnTool === 'square' ? 'Reprendre l’équerre' : 'Reprendre le codage'}
            </Button>
          )}
          {!guiding && instructionBlock}
          <Hint tone={message?.tone ?? 'info'} className="min-h-0">
            {showToolMessage && message?.text}
          </Hint>
          <div className="min-w-0 rounded-card border border-line/70 bg-surface px-3 py-2 empty:hidden" data-geometry-options="">
            <OptionsPanel
              step={step}
              fig={fig}
              selectedPoint={selectedPoint}
              selectedLocked={selectedLocked}
              typed={typed}
              onTyped={value => { setTyped(value); if (shownVerdict) setVerdict(null); }}
              onSubmitTyped={submitTyped}
              onRule={(m: RuleMode) => setMode({ rule: m }, 'rule')}
              onSquareMode={(m: SquareMode) => setMode({ square: m }, 'square')}
              onCompass={(m: CompassShape) => setMode({ compass: m }, 'compass')}
              onProtractor={(m: ProtractorMode) => setMode({ protractor: m }, 'protractor')}
              onSlide={slide}
              onFlipSquare={() => step.i === 'square' && setStep(flipSquare(step))}
              onTraceSquare={() => step.i === 'square' && commit(traceSquare(step, ctx))}
              onForgetRadius={() => {
                if (step.i !== 'compass') return;
                setStep({ ...step, radius: null });
                setPrefs((p) => ({ ...p, compassRadius: null }));
                say('Écris le nouvel écartement en centimètres, puis appuie sur « Régler ».', 'info');
              }}
              onFlipProtractor={() => step.i === 'protractor' && setStep({ ...step, flip: !step.flip })}
              onPlaceBuilt={() => step.i === 'protractor' && commit(placeBuiltDefault(step, ctx))}
              onRename={renamePoint}
              reading={reading}
            />
          </div>
          {defi && <>
            <Button className="w-full" variant={done === defi.steps.length && !shownVerdict?.ok ? 'primary' : 'secondary'} onClick={verify}>
              Je vérifie ma construction
            </Button>
            <Hint tone={shownVerdict?.ok ? 'good' : 'hint'} className="min-h-0">
              {shownVerdict && (shownVerdict.ok ? defi.success : shownVerdict.hint)}
            </Hint>
            {shownVerdict?.ok && <details className="child-options">
              <summary>Essayer avec le rapporteur</summary>
              <p>{defi.bonus}</p>
            </details>}
          </>}
        </div>

        <div className="col-start-1 row-start-1 min-w-0">
          <div
            ref={wrapperRef}
            tabIndex={0}
            role="group"
            aria-label="Feuille de géométrie. Flèches : déplacer le viseur. Entrée : valider. Échap : annuler l’étape."
            onKeyDown={onSheetKeyDown}
            className="maths-feuille max-w-full overflow-auto rounded-card border border-line bg-raised shadow-soft"
            style={{ maxHeight: draft.zoom > 1 ? '72vh' : undefined }}
            data-testid="feuille"
          >
            <Sheet
              freshCurve={calm ? null : freshCurve}
              onTraceEnd={finishTrace}
              svgRef={svgRef}
              fig={fig}
              paper={draft.paper}
              zoom={draft.zoom}
              scale={scale}
              step={step}
              aim={aim}
              snap={snap}
              keyboardAim={keyAim !== null && pointer === null}
              selectedId={selectedPoint}
              focusedId={focusedId}
              hot={hot}
              typed={typed}
              onAim={(pos) => {
                setPointer(pos);
                if (pos) setKeyAim(null);
              }}
              onPick={pick}
              onFocusItem={onFocusItem}
              onActivateItem={activate}
              onDragSquare={(pos) => {
                if (step.i === 'square' && step.line) setStep(dragSquare(step, clampToSheet(pos), ctx));
              }}
            />
          </div>
          {instrument === 'compass' && <p className="text-sm text-ink-soft">
            <strong className="text-ink">Regarde la pointe du compas.</strong> Elle reste au centre. La mine tourne autour, toujours à la même distance.
          </p>}
        </div>

        <div className="col-start-1 min-w-0 space-y-2 @[42rem]/feuille:row-start-2">
          <ActionsBar
            canUndo={draft.cursor > 0}
            canRedo={draft.cursor < draft.ops.length}
            canClear={draft.cursor > 0}
            canRestore={backup !== null && backup.length > 0 && draft.cursor === 0}
            onUndo={undo}
            onRedo={redo}
            onClear={() => setConfirmClear(true)}
            onRestore={restore}
            clearRef={clearButtonRef}
            restoreRef={restoreButtonRef}
          />
          {confirmClear ? (
            <ConfirmClear
              onYes={clearAll}
              onNo={() => {
                afterClearFocus.current = 'clear';
                setConfirmClear(false);
              }}
            />
          ) : null}
          <PaperZoom
            paper={draft.paper}
            zoom={draft.zoom}
            onPaper={(paper: Paper) => setDraft((d) => ({ ...d, paper }))}
            onZoom={(zoom: number) => setDraft((d) => ({ ...d, zoom }))}
          />
          {(!measure || replayed.program.length > 0) && <ProgramPanel lines={replayed.program} />}
        </div>
      </div>
    </div>
  );
}
