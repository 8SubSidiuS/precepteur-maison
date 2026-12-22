'use client';

/**
 * Micro-outils — les petits outils visuels du Précepteur (ponts d'un ferry, altimètre, barres, calques).
 * Chacun a un mini-défi à résoudre en bougeant un jeton, au clic. L'enfant peut aussi inventer le sien :
 * « Invente un outil pour ton Précepteur » crée l'outil et une demande que le parent regarde avant de l'activer.
 * Remplace l'ancien JitMicroWidgetRenderer.
 */

import { ChevronDown, Compass, Minus, Mountain, Plus, RotateCcw, Ship, Sparkles, Wand2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CompiledJitWidgetInstance } from '@/engines/data-intelligence/jit-widget-compiler';
import { coDesignModelFor, evaluateJitWidgetManipulation } from '@/engines/data-intelligence/jit-widget-compiler';
import { isToolInventedByChild, readableToolTitle } from '@/engines/data-intelligence/tooling-gap-rfc';
import type { JitWidgetPrimitive } from '@/ai/schemas/jit-widget.schema';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useParentLabel, useProfileStore } from '@/stores/useProfileStore';
import { WorkshopPainting } from './WorkshopHeader';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Hint } from '@/ui/dojo/games/parts';
import { useUiSound } from '@/ui/hooks';
import { Button, Card, Chip, CompanionSays, Sheet } from '@/ui/kit';
import { WRAPPING_SPEECH } from '@/ui/lecons/parts';
import { toolForIdea } from './findTools';
import type { ToolMeta } from './registry';
import { FREE_TEXT, withMinusSign } from './shared';
import { TOOL_HREF } from '@/ui/dojo/curriculum';
import { BarsView, LayersView, NumberLineView, VerticalAxisView } from './WidgetViews';
import { PersonalMapDraft } from './inventions/PersonalMapDraft';

type Prim<T extends JitWidgetPrimitive['type']> = Extract<JitWidgetPrimitive, { type: T }>;
function pick<T extends JitWidgetPrimitive['type']>(prims: JitWidgetPrimitive[], type: T): Prim<T> | undefined {
  return prims.find((p): p is Prim<T> => p.type === type);
}

// Exemples neutres (aucune passion supposée) : chacun déclenche un des modèles d'outil reconnus.
const EXAMPLES = [
  'Un ascenseur qui descend sous zéro',
  'Un convertisseur de vitesse',
  'Un altimètre pour grimper une montagne',
  'Une carte avec des calques à superposer',
];

/**
 * Le titre sans le préfixe technique ajouté à la création, ni le numéro de dossier ou le nom de composant d'une proposition
 * approuvée (« RFC Auto — Micro-Composant « Périmètres » (`PerimetresMorpherWidget`) », gardé tel quel par les outils approuvés
 * avant que le titre soit mis en clair à l'approbation).
 */
function cleanTitle(widget: CompiledJitWidgetInstance): string {
  return readableToolTitle(widget.dsl.title).replace(/^Outil Co-Conçu\s*:\s*/i, '').trim();
}

function domainIcon(widget: CompiledJitWidgetInstance) {
  const d = widget.dsl.metaphor_domain;
  if (d === 'ferry') return <Ship />;
  if (d === 'climbing' || d === 'climbing_alpinism') return <Mountain />;
  return <Compass />;
}

const fr = (n: number) => withMinusSign(n.toLocaleString('fr-FR', { maximumFractionDigits: 1 }));

function WidgetStage({ widget }: { widget: CompiledJitWidgetInstance }) {
  const play = useUiSound();
  const solvedBefore = useRef(false);

  const prims = widget.dsl.primitives;
  const vertical = pick(prims, 'VERTICAL_AXIS');
  const line = pick(prims, 'HORIZONTAL_NUMBER_LINE');
  const bars = pick(prims, 'PROPORTIONAL_BAR_COMPARATOR');
  const map = pick(prims, 'LAYERED_MAP_CALQUE');
  const personalMap = Boolean(map) && widget.widgetId.startsWith('jit-codesign-map-');

  const defaultLayers = () => Object.fromEntries((map?.overlay_layers ?? []).map(layer => [layer.id, layer.default_visible]));
  const [position, setPosition] = useState(widget.initialTokenValue);
  const [visibleLayers, setVisibleLayers] = useState<Record<string, boolean>>(defaultLayers);
  const value = map ? Object.values(visibleLayers).filter(Boolean).length : position;
  const evaluation = evaluateJitWidgetManipulation(widget, value);

  const setValue = (next: number) => {
    const clamped = Math.max(widget.minBound, Math.min(widget.maxBound, Number(next.toFixed(8))));
    setPosition(clamped);
    if (map) {
      // Pour les calques, la valeur = le nombre de calques posés.
      const count = Math.max(0, Math.min(map.overlay_layers.length, Math.round(clamped)));
      setVisibleLayers(Object.fromEntries(map.overlay_layers.map((l, i) => [l.id, i < count])));
    }
    play('tap');
  };

  const toggleLayer = (layerId: string) => {
    if (!map) return;
    setVisibleLayers(prev => ({ ...prev, [layerId]: !prev[layerId] }));
    play('tap');
  };
  const reset = () => {
    setVisibleLayers(defaultLayers());
    setPosition(widget.initialTokenValue);
    play('tap');
  };

  // Le son de réussite ne retentit qu'au moment où la cible est atteinte.
  useEffect(() => {
    if (evaluation.isSolved && !solvedBefore.current) play('success');
    solvedBefore.current = evaluation.isSolved;
  }, [evaluation.isSolved, play]);

  const gap = evaluation.deltaFromTarget;
  const unit = map ? (Math.abs(gap) === 1 ? 'calque' : 'calques') : line?.unit_label ?? bars?.primary_unit ?? (Math.abs(gap) === 1 ? 'pont' : 'ponts');
  const feedback = evaluation.isSolved
    ? 'Cible atteinte !'
    : gap < 0
      ? map
        ? `Il te reste ${fr(Math.abs(gap))} ${unit} à poser.`
        : `Il te manque ${fr(Math.abs(gap))} ${unit} pour atteindre la cible.`
      : `Tu as ${fr(gap)} ${unit} de trop.`;

  return (
    <div className="space-y-4">
      <Card tone="lilac" className="flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">Ton mini-défi</p>
          <p className="reading font-medium text-ink">{withMinusSign(widget.dsl.micro_challenge)}</p>
        </div>
        {!map ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" icon={<Minus />} aria-disabled={value <= widget.minBound}
              className="aria-disabled:opacity-50" aria-label={`Retirer ${fr(widget.stepSize)}`}
              onClick={() => { if (value > widget.minBound) setValue(value - widget.stepSize); }}>
              {fr(widget.stepSize)}
            </Button>
            <div className="min-w-20 rounded-btn bg-raised px-3 py-1.5 text-center shadow-soft" aria-live="polite">
              <p className="text-[0.68rem] text-ink-soft">Position</p>
              <p className="font-display text-[1.4rem] leading-none text-ink">{vertical && value > 0 ? `+${fr(value)}` : fr(value)}</p>
            </div>
            <Button variant="secondary" icon={<Plus />} aria-disabled={value >= widget.maxBound}
              className="aria-disabled:opacity-50" aria-label={`Ajouter ${fr(widget.stepSize)}`}
              onClick={() => { if (value < widget.maxBound) setValue(value + widget.stepSize); }}>
              {fr(widget.stepSize)}
            </Button>
          </div>
        ) : null}
        <Button variant="ghost" icon={<RotateCcw />} onClick={reset}>
          Revenir au départ
        </Button>
      </Card>

      {vertical ? <VerticalAxisView prim={vertical} value={value} target={widget.dsl.expected_target_value} onPick={setValue} /> : null}
      {line ? <NumberLineView prim={line} value={value} target={widget.dsl.expected_target_value} onPick={setValue} /> : null}
      {bars ? <BarsView prim={bars} value={value} step={widget.stepSize} onPick={setValue} /> : null}
      {map ? <LayersView prim={map} visible={visibleLayers} onToggle={toggleLayer} childExample={personalMap} /> : null}

      <Hint tone={evaluation.isSolved ? 'good' : 'info'}>
        {feedback}
        {evaluation.isSolved && evaluation.mathematicalTraceFr ? ` En maths : ${withMinusSign(evaluation.mathematicalTraceFr)}.` : ''}
      </Hint>
      {personalMap ? <PersonalMapDraft widgetId={widget.widgetId} /> : null}
    </div>
  );
}

/** « Invente un outil » : visible d’office quand l'enfant n'a encore aucun micro-outil, replié sinon. */
function InventCard({
  prompt,
  setPrompt,
  submit,
  first,
  unknown,
}: {
  prompt: string;
  setPrompt: (value: string) => void;
  submit: (event: React.FormEvent) => void;
  first: boolean;
  /** Son idée ne correspond à aucun modèle : l'outil qui existe déjà pour ça, ou rien. */
  unknown: { tool: ToolMeta | null } | null;
}) {
  return (
    <Card tone="tinted" className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-[1.25rem] text-ink">{first ? 'Invente ton premier outil' : 'Invente un autre outil'}</h2>
        <p className="reading text-ink-soft">
          Écris ton idée ou choisis un exemple.
        </p>
      </div>
      <form onSubmit={submit} className="flex flex-wrap items-stretch gap-3">
        <label className="min-w-0 flex-1 basis-64">
          <span className="sr-only">Décris ton outil</span>
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value.slice(0, 140))}
            placeholder="Ex. : un ascenseur qui descend sous zéro"
            autoComplete="off"
            className="tap w-full rounded-btn border-2 border-line bg-raised px-4 text-ink outline-none focus:border-accent"
          />
        </label>
        <Button type="submit" variant="primary" size="lg" icon={<Wand2 />} disabled={prompt.trim().length < 4}>
          Créer mon outil
        </Button>
      </form>
      <div role="status" className="empty:hidden">
        {unknown?.tool ? (
          <Hint tone="info">
            Tu as déjà un outil pour ça :{' '}
            <Link href={TOOL_HREF[unknown.tool.id]} className="font-semibold text-accent-deep underline">{unknown.tool.title}</Link>.
          </Hint>
        ) : unknown ? (
          <Hint tone="info">Je ne sais pas encore fabriquer cet outil. Voici les quatre que je sais faire.</Hint>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[0.85rem] text-ink-soft">Une idée ?</span>
        {EXAMPLES.map((example) => (
          <Button key={example} variant="secondary" size="sm" onClick={() => setPrompt(example)}>
            {example}
          </Button>
        ))}
      </div>
    </Card>
  );
}

export function MicroTools() {
  const widgets = usePrecepteurStore((s) => s.compiledJitWidgets);
  const activeId = usePrecepteurStore((s) => s.activeJitWidgetId);
  const select = usePrecepteurStore((s) => s.selectActiveJitWidget);
  const coDesign = usePrecepteurStore((s) => s.coDesignNewJitWidget);
  const rfcs = usePrecepteurStore((s) => s.toolingGapRfcs);
  const parentLabel = useParentLabel();
  const { maxChoices } = useAgeUi();
  const play = useUiSound();
  const [prompt, writePrompt] = useState('');
  const [unknown, setUnknown] = useState<{ tool: ToolMeta | null } | null>(null);
  const grade = usePrecepteurStore((s) => s.gradeLevel);
  const age = useProfileStore((s) => s.age);
  const setPrompt = (value: string) => {
    writePrompt(value);
    setUnknown(null);
  };
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [inventOpen, setInventOpen] = useState(false);
  const [allOpen, setAllOpen] = useState(false);
  const closeAll = useCallback(() => setAllOpen(false), []);
  const title = useRef<HTMLHeadingElement>(null);
  /** Elle vient de créer un outil : le bouton « Créer mon outil » devient inactif (et, pour le premier outil, tout l'écran change). */
  const focusNew = useRef(false);

  const active = widgets.find((w) => w.widgetId === activeId) ?? widgets[0];
  const who = parentLabel === 'ta famille' ? 'Ta famille' : parentLabel;

  const statusOf = (widget: CompiledJitWidgetInstance): 'pending' | 'rejected' | null => {
    const rfc = rfcs.find((r) => r.rfcId === `rfc-codesign-${widget.widgetId}`);
    if (!rfc) return null;
    if (rfc.status === 'PENDING_PARENT_APPROVAL') return 'pending';
    if (rfc.status === 'REJECTED') return 'rejected';
    return null;
  };

  // Au plus `maxChoices` outils visibles : celui qui est ouvert d'abord, les autres derrière « Tous mes outils ».
  const visible = useMemo(() => {
    const rest = widgets.filter((w) => w.widgetId !== active?.widgetId);
    return [active, ...rest].filter(Boolean).slice(0, maxChoices) as CompiledJitWidgetInstance[];
  }, [widgets, active, maxChoices]);

  const created = widgets.find((w) => w.widgetId === createdId) ?? null;

  // L'outil qu'elle vient d'inventer est ouvert : son titre prend le focus (il est lu, avec « Inventé par toi »), au lieu de la page.
  useEffect(() => {
    if (!focusNew.current || !active) return;
    focusNew.current = false;
    title.current?.focus();
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const text = prompt.trim();
    if (text.length < 4) return;
    // Un titre à elle sur un modèle qui n'a rien à voir serait une fausse promesse : on ne fabrique que ce qu'on sait faire.
    if (!coDesignModelFor(text)) {
      setUnknown({ tool: toolForIdea(text, grade, age) });
      return;
    }
    const widget = coDesign(text);
    focusNew.current = true;
    setCreatedId(widget.widgetId);
    setPrompt('');
    setInventOpen(false);
    play('success');
  };

  if (!active) {
    return (
      <div className={cn('atelier-depart', FREE_TEXT)}>
        <InventCard prompt={prompt} setPrompt={setPrompt} submit={submit} first unknown={unknown} />
        <WorkshopPainting tool="micro" thumbnail />
      </div>
    );
  }

  return (
    <div className={cn('space-y-5', FREE_TEXT)}>
      <div className="space-y-2">
        <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-ink-faint">Mes petits outils</p>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Choisis un petit outil">
          {visible.map((w) => {
            const st = statusOf(w);
            return (
              <Button
                key={w.widgetId}
                variant={w.widgetId === active.widgetId ? 'soft' : 'secondary'}
                aria-pressed={w.widgetId === active.widgetId}
                icon={domainIcon(w)}
                onClick={() => select(w.widgetId)}
                className="max-w-xs"
              >
                {/* Le titre long se termine par « … » grâce au CSS : le couper à la main laissait « pour l » au milieu d'un mot. */}
                <span className="block max-w-[15rem] truncate" title={cleanTitle(w)}>
                  {cleanTitle(w)}
                </span>
                {st === 'pending' ? <span className="block text-[0.72rem] font-normal text-ink-soft">à l’essai</span> : null}
              </Button>
            );
          })}
          {widgets.length > visible.length ? (
            <Button variant="ghost" onClick={() => setAllOpen(true)}>
              Tous mes outils ({widgets.length})
            </Button>
          ) : null}
        </div>
      </div>

      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 ref={title} tabIndex={-1} className="text-[1.3rem] text-ink outline-none">
            {cleanTitle(active)}
          </h2>
          {isToolInventedByChild(active, rfcs) ? <Chip tone="lilac" icon={<Sparkles />}>Inventé par toi</Chip> : null}
          {/* `wrap` : « Ta famille regarde avant de l'activer » (ou un nom écrit par le parent) sortait de la page à 320 px, texte à 130 %. */}
          {statusOf(active) === 'pending' ? <Chip tone="wax" wrap>{who} dira si on le garde</Chip> : null}
          {statusOf(active) === 'rejected' ? <Chip tone="plain">Pas retenu pour l’instant</Chip> : null}
        </div>
        {active.dsl.concept_target_6e ? (
          <p className="text-ink-soft">Ça t’aide pour : {withMinusSign(active.dsl.concept_target_6e)}</p>
        ) : null}
      </div>

      <WidgetStage key={active.widgetId} widget={active} />

      {created ? (
        <CompanionSays
          mood="joie"
          text={`Tu peux déjà essayer ton outil ${cleanTitle(created)}. ${who} dira ensuite si on le garde.`}
          scene="ambient"
          className={WRAPPING_SPEECH}
        >
          Tu peux déjà essayer ton outil « {cleanTitle(created)} ». <strong>{who} dira ensuite si on le garde.</strong>
        </CompanionSays>
      ) : null}

      <details open={inventOpen} className="rounded-card border border-line/70 bg-surface px-4 py-1">
        <summary
          onClick={(event) => {
            event.preventDefault();
            setInventOpen((prev) => !prev);
          }}
          className="tap flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-2 font-medium text-ink [&::-webkit-details-marker]:hidden"
        >
          <span>+ Inventer un autre outil</span>
          <ChevronDown className={cn('size-4 shrink-0 text-ink-soft transition-transform', inventOpen && 'rotate-180')} aria-hidden="true" />
        </summary>
        <div className="pb-2.5 pt-2.5">
          <InventCard prompt={prompt} setPrompt={setPrompt} submit={submit} first={false} unknown={unknown} />
        </div>
      </details>

      <Sheet open={allOpen} onClose={closeAll} title="Tous mes outils">
        <ul className="space-y-2">
          {widgets.map((w) => (
            <li key={w.widgetId}>
              <button
                type="button"
                onClick={() => {
                  select(w.widgetId);
                  setAllOpen(false);
                }}
                className={cn(
                  'tap flex w-full cursor-pointer items-center gap-3 rounded-btn border-2 px-4 py-2 text-left transition-colors',
                  w.widgetId === active.widgetId ? 'border-accent bg-accent-soft' : 'border-line bg-raised hover:border-ink-faint'
                )}
              >
                <span className="[&>svg]:size-5">{domainIcon(w)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink">{cleanTitle(w)}</span>
                  {isToolInventedByChild(w, rfcs) ? <span className="text-[0.8rem] text-ink-soft">Inventé par toi</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}
