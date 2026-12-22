'use client';

/**
 * « Ma boîte à outils » : des tiroirs (Maths, Français, Anglais, Géographie, Mes inventions), un seul ouvert à la fois,
 * puis l'outil choisi en vue focalisée (adresse /outils?outil=<id>, partageable depuis le Dojo et les missions).
 *
 * Côté enfant : les tiroirs visuels passent en premier, les outils utilisés remontent en tête,
 * et une carte « Reprendre » la ramène à l'outil qu'elle vient de quitter, avec son travail en cours.
 */

import Link from 'next/link';
import { cn } from '@/ui/cn';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, BookOpen, Calculator, Check, Earth, Headphones, History, Lightbulb, Telescope } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type Ref } from 'react';
import { isToolInventedByChild } from '@/engines/data-intelligence/tooling-gap-rfc';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi, useByAge } from '@/ui/age';
import type { ToolId } from '@/ui/dojo/curriculum';
import { useReturnToCard, useUiSound } from '@/ui/hooks';
import { Button, Card, Chip, CompanionSays, PageHeader, Segmented } from '@/ui/kit';
import { useFocusRescue } from '@/ui/kit/Controls';
import { WRAPPING_SPEECH } from '@/ui/lecons/parts';
import { TOOL_COMPONENTS } from './toolComponents';
import { WorkshopHeader, WorkshopPainting } from './WorkshopHeader';
import { forgetSkyReturn, skySearchFragment } from './skySearch';
import { forgetToolReturn, ToolLink, toolLinkId, toolReturnPoint, type ToolLinkSource } from './ToolLink';
import { ToolFinder } from './ToolFinder';
import { DRAWERS, drawersFor, toolMeta, toolsInDrawer, TOOLS, type DrawerId, type ToolMeta } from './registry';
import { isWorkDraft } from './travail';
import { useDisabledFocusRescue } from './useDisabledFocusRescue';
import { useToolDraft, useToolDraftStore } from './useToolDraft';

/** Date de dernière ouverture de chaque outil (pour faire remonter ceux qui servent). */
type Usage = Partial<Record<ToolId, number>>;
const isUsage = (v: unknown): v is Usage => typeof v === 'object' && v !== null && !Array.isArray(v);
const isDrawer = (v: unknown): v is DrawerId => v === 'maths' || v === 'francais' || v === 'anglais' || v === 'geographie' || v === 'inventions';

const drawerIcons = {
  maths: <Calculator />, francais: <BookOpen />, anglais: <Headphones />,
  geographie: <Earth />, inventions: <Lightbulb />,
};

function ToolCard({ tool, highlight }: { tool: ToolMeta; highlight?: boolean }) {
  const play = useUiSound();
  const byAge = useByAge();
  const done = usePrecepteurStore((s) => (tool.skill ? Boolean(s.completedDojoSkills[tool.skill.id]) : false));
  const widgets = usePrecepteurStore((s) => s.compiledJitWidgets);
  const rfcs = usePrecepteurStore((s) => s.toolingGapRfcs);
  const own = widgets.filter((w) => isToolInventedByChild(w, rfcs)).length;

  return (
    <li className="min-w-0">
      <ToolLink tool={tool.id} source="tiroir" onClick={() => play('tap')}
        aria-labelledby={`nom-outil-${tool.id}`} aria-describedby={`description-outil-${tool.id}` + (tool.skill || tool.id === 'micro' ? ` etat-outil-${tool.id}` : '')}
        className="instrument press-surface" data-recent={highlight || undefined}>
        <WorkshopPainting tool={tool.id} thumbnail />
        <div className="instrument-texte">
          <h2 id={`nom-outil-${tool.id}`}>{tool.title}</h2>
          <p id={`description-outil-${tool.id}`}>{byAge(tool.description)}</p>
          {tool.skill && (
            <span id={`etat-outil-${tool.id}`} className={done ? 'instrument-acquis' : 'sr-only'}>
              <Chip tone={done ? 'kelp' : 'plain'} icon={done ? <Check /> : undefined} wrap>
                {done ? 'Permis PC · réussi' : 'Défi du permis PC'}
              </Chip>
            </span>
          )}
          {tool.id === 'micro' && (
            <span id="etat-outil-micro" className="text-sm text-ink-soft">
              {widgets.length === 0 ? 'Invente le premier'
                : `${widgets.length} outil${widgets.length > 1 ? 's' : ''}${own > 0 ? `, dont ${own} inventé${own > 1 ? 's' : ''}` : ''}`}
            </span>
          )}
        </div>
        <ArrowRight aria-hidden="true" className="instrument-fleche" />
      </ToolLink>
    </li>
  );
}

function ResumeCard({ tool, others }: { tool: ToolMeta; others: ToolMeta[] }) {
  const play = useUiSound();
  return (
    <Card tone="tinted" data-reprendre="" className="outils-reprise flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
      <div className="flex min-w-0 flex-auto items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-raised text-ink [&>svg]:size-5" aria-hidden="true">
          <History />
        </span>
        <p className="min-w-0 text-ink">
          <span className="text-[0.9rem] text-ink-soft">Ton travail t’attend dans</span>{' '}
          <strong className="font-semibold">{tool.title}</strong>
        </p>
      </div>
      <ToolLink tool={tool.id} source="reprise"
        aria-label={`Reprendre : ${tool.title}`}
        onClick={() => play('tap')}
        className="tap inline-flex items-center gap-2 rounded-btn bg-accent px-5 font-semibold text-on-accent shadow-soft"
      >
        Reprendre <ArrowRight className="size-4" aria-hidden="true" />
      </ToolLink>
      {others.length > 0 && (
        <details className="outils-autres min-w-0">
          <summary className="tap flex min-h-11 cursor-pointer items-center py-2 font-semibold text-ink">
            {others.length === 1 ? 'Un autre travail en cours' : `${others.length} autres travaux en cours`}
          </summary>
          <ul className="divide-y divide-line">
            {others.map(other => (
              <li key={other.id}>
                <ToolLink tool={other.id} source="reprise" aria-label={`Reprendre : ${other.title}`} onClick={() => play('tap')}
                  className="tap flex items-center justify-between gap-2 rounded-btn px-1 text-ink hover:underline">
                  {other.title}<ArrowRight aria-hidden="true" className="size-4 shrink-0" />
                </ToolLink>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}

function ToolsHome() {
  const [query, setQuery] = useState('');
  const changeQuery = useCallback((text: string) => {
    forgetToolReturn();
    setQuery(text);
  }, []);
  const [returnPoint, setReturnPoint] = useState<ReturnType<typeof toolReturnPoint>>(null);
  const grade = usePrecepteurStore((s) => s.gradeLevel);
  const age = useProfileStore((s) => s.age);
  useReturnToCard('activite-');
  const [usage] = useToolDraft<Usage>('_usage', {}, isUsage);
  const [lastTool] = useToolDraft<ToolId | null>('_derniere', null, (v): v is ToolId | null => v === null || Boolean(toolMeta(v as string)));
  const [savedDrawer, setDrawer] = useToolDraft<DrawerId>('_tiroir', 'maths', isDrawer);

  const drawers = drawersFor(grade, age);
  const drawer = drawers.some((d) => d.id === savedDrawer) ? savedDrawer : (drawers[0]?.id ?? 'maths');
  const searching = query.trim().length > 0;

  // Les outils qu'elle a ouverts récemment remontent ; à égalité, l'ordre du catalogue.
  const tools = useMemo(() => {
    const list = toolsInDrawer(drawer, grade, age);
    return [...list].sort((a, b) => (usage[b.id] ?? 0) - (usage[a.id] ?? 0));
  }, [drawer, grade, age, usage]);
  useEffect(() => {
    const point = toolReturnPoint();
    if (!point || window.location.hash !== '#' + toolLinkId(point.source, point.tool)) return;
    if (point.source === 'tiroir') {
      setDrawer(toolMeta(point.tool)!.drawer);
    }
    setQuery(point.query ?? '');
    setReturnPoint(point);
  }, [setDrawer]);
  useEffect(() => {
    if (!returnPoint) return;
    const frame = requestAnimationFrame(() => {
      const link = document.getElementById(toolLinkId(returnPoint.source, returnPoint.tool)) ??
        document.getElementById(toolLinkId('tiroir', returnPoint.tool)) ??
        document.querySelector<HTMLInputElement>('[role="search"] input[type="search"]');
      const details = link?.closest('details');
      if (details) details.open = true;
      link?.focus({ preventScroll: true });
      link?.scrollIntoView({ block: 'center' });
      setReturnPoint(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [returnPoint]);
  // « Reprendre » seulement s'il y a vraiment un travail en cours dans cet outil (un brouillon « <outil>/… » qui en est un :
  // ni compétence gagnée, ni préférence, ni simple onglet regardé : voir `travail.ts`).
  const drafts = useToolDraftStore(s => s.drafts);
  const [resume, ...otherWork] = useMemo(() => {
    const withWork = new Set<string>();
    for (const [key, value] of Object.entries(drafts)) {
      if (isWorkDraft(key, value)) withWork.add(key.split('/')[0]);
    }
    return TOOLS.filter(tool => withWork.has(tool.id)).sort((a, b) =>
      Number(b.id === lastTool) - Number(a.id === lastTool) || (usage[b.id] ?? 0) - (usage[a.id] ?? 0));
  }, [drafts, lastTool, usage]);

  return (
    <div className="outils-accueil">
      <div className="outils-catalogue">
        <PageHeader title="Ma boîte à outils" />
        <Segmented<DrawerId>
          label="Choisis un tiroir"
          className="outils-tiroirs"
          value={drawer}
          onChange={(next) => {
            if (window.location.hash === skySearchFragment) forgetSkyReturn();
            changeQuery('');
            setDrawer(next);
          }}
          options={drawers.map((d) => ({ value: d.id, label: d.label, icon: drawerIcons[d.id] }))}
        />
        <ToolFinder query={query} onChange={changeQuery} grade={grade} age={age} />
        {!searching && resume ? <ResumeCard tool={resume} others={otherWork} /> : null}
        {!searching && (
          <>
            <ul className="outils-instruments grid grid-cols-1" aria-label={`Les outils du tiroir ${drawers.find((d) => d.id === drawer)?.label ?? ''}`}>
              {tools.map((tool) => (
                <ToolCard key={tool.id} tool={tool} highlight={tool.id === lastTool} />
              ))}
            </ul>
            <Link id="activite-observatoire" className="outils-observatoire tap" href="/observatoire?depuis=outils&mode=libre">
              <Telescope aria-hidden="true" />
              Explorer l’Observatoire cosmique
              <ArrowRight aria-hidden="true" />
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

function ToolView({ tool, onBack, headingRef }: { tool: ToolMeta; onBack: () => void; headingRef: Ref<HTMLHeadingElement> }) {
  const byAge = useByAge();
  const { companionInstructions } = useAgeUi();
  const lead = byAge(tool.lead);
  const [, setUsage] = useToolDraft<Usage>('_usage', {}, isUsage);
  const [, setLast] = useToolDraft<ToolId | null>('_derniere', null);
  const Tool = TOOL_COMPONENTS[tool.id];
  const [source, setSource] = useState<ToolLinkSource | null>(null);
  useEffect(() => {
    const point = toolReturnPoint();
    if (point?.tool !== tool.id) return;
    setSource(point.source);
  }, [tool.id]);
  // Une confirmation qui se referme, une étape qui remplace le bouton qu'on vient d'activer : le focus reste dans l'outil
  // au lieu de retomber tout en haut de la page. Un bouton qui devient inactif sous le focus (« Annuler » une fois tout défait,
  // une limite atteinte) est traité de la même façon.
  const toolRoot = useRef<HTMLDivElement>(null);
  useFocusRescue(toolRoot);
  useDisabledFocusRescue(toolRoot);

  useEffect(() => {
    setUsage((prev) => ({ ...prev, [tool.id]: Date.now() }));
    setLast(tool.id);
  }, [tool.id, setUsage, setLast]);

  return (
    <div className="atelier-outil space-y-3" data-atelier={tool.id}>
      <WorkshopHeader tool={tool.id} compact>
        <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={onBack}
          aria-label={source ? undefined : 'Toute la boîte à outils'}>
          {source === 'recherche' ? 'Retour aux résultats' : source === 'reprise' ? 'Mes travaux en cours'
            : source === 'tiroir' ? `Tiroir ${DRAWERS.find(d => d.id === tool.drawer)?.label}`
            : <><span className="max-sm:hidden">Toute la boîte à outils</span><span className="sm:hidden">La boîte à outils</span></>}
        </Button>
        <h1 ref={headingRef} tabIndex={-1} className="text-[1.25rem] leading-tight text-ink outline-none sm:text-[1.4rem]">
          {tool.title}
        </h1>
        {companionInstructions ? null : (
          <p className="atelier-consigne min-w-0 text-[0.93rem] leading-snug text-ink-soft">
            {lead}
          </p>
        )}
      </WorkshopHeader>
      {companionInstructions ? (
        <CompanionSays mood="curieux" size={44} text={lead} className={cn('atelier-consigne', WRAPPING_SPEECH)}>
          {lead}
        </CompanionSays>
      ) : null}
      <Card tone="plain" className="atelier-plan p-3 sm:p-4">
        <div ref={toolRoot} role="group" aria-label={tool.title} tabIndex={-1} className="outline-none">
          <Tool />
        </div>
      </Card>
    </div>
  );
}

export function OutilsContent() {
  const params = useSearchParams();
  const router = useRouter();
  const tool = toolMeta(params.get('outil'));
  const headingRef = useRef<HTMLHeadingElement>(null);
  const id = tool?.id;
  const previous = useRef(id);
  useEffect(() => {
    if (id && id !== previous.current) {
      headingRef.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    previous.current = id;
  }, [id]);

  if (!tool) return <ToolsHome />;
  return <ToolView key={tool.id} tool={tool} headingRef={headingRef} onBack={() => {
    const point = toolReturnPoint();
    if (point?.tool === tool.id && window.history.length > 1) window.history.back();
    else router.push('/outils');
  }} />;
}
