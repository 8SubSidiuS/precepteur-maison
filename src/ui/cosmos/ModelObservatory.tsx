'use client';

import Link from 'next/link';
import { useAgeUi } from '@/ui/age';
import { FreeDiscovery, type DiscoveryGraphic } from './FirstDiscovery';
import { firstDiscoveries } from './firstDiscoveries';
import { useSearchParams } from 'next/navigation';
import { earthQuestions, earthExperiment, modelHref } from './modelTopics';
import type { ComponentType, ReactNode } from 'react';
import { QuestionPainting } from './QuestionPainting';
import { SkyQuestions } from './SkyQuestions';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { FocusShell } from '@/ui/shell/FocusShell';
import { ObservatoryPortrait, type ObservatorySubject } from './ObservatoryPortrait';
import { ObservatoryNavigation, type ObservatoryHome, type ObservatoryLab } from './ObservatoryNavigation';
import { GuidedModelLab, modelProgressLabel, type ModelGuide } from './GuidedModelLab';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import type { ObservatoireNavigationContext } from './entryOrigin';

type LabComponent = ComponentType<{ guided?: boolean; exercise?: boolean; onManipulate?: () => void }>;
const LINK = 'tap inline-flex items-center rounded-btn border border-line bg-raised px-3.5 py-2 font-semibold text-ink hover:border-accent';

function WorkshopStatus({ draftKey }: { draftKey: string }) {
  const label = useToolDraftStore(state => modelProgressLabel(state.drafts[draftKey]));
  return label ? <span className="rounded-chip bg-accent-soft px-2 py-1 text-xs font-semibold text-ink">{label}</span> : null;
}

interface Props<T extends string> {
  navigation: ObservatoireNavigationContext;
  home: ObservatoryHome;
  subject: ObservatorySubject;
  indexTitle: string;
  indexLinkTitle: string;
  titles: Record<T, string>;
  guides: Record<T, ModelGuide>;
  labs: Record<T, LabComponent>;
  graphics: Record<T, DiscoveryGraphic>;
  catalog: ReactNode;
  catalogPortrait?: ReactNode;
  topic: T | null;
  guided: boolean;
  baseKey: string;
  href: (topic: T | null, guided: boolean) => string;
}

export function ModelObservatory<T extends ObservatoryLab>({
  navigation, home, subject, indexTitle, indexLinkTitle, titles, guides, labs, graphics, catalog, catalogPortrait, topic, guided, baseKey, href,
}: Props<T>) {
  const view = useSearchParams()?.get('vue');
  const ground = topic === 'crepuscule' && !guided ? earthExperiment(view) : null;
  const profileId = useFamilyStore(s => s.activeProfileId);
  const Lab: LabComponent | null = topic ? labs[topic] : null;
  const { band } = useAgeUi();
  const firstVisit = band === 'explorateur';
  const question = !guided && (topic === 'crepuscule' || topic === 'marees' || topic === 'orbites' || topic === 'fuseaux-horaires' || topic === 'saisons' || topic === 'cometes' || topic === 'matiere-noire' || topic === 'm31');
  const compactGuidedTopic = Boolean(topic && guided);
  return <FocusShell exitHref={navigation.exitHref} exitLabel={navigation.exitLabel} title={<ObservatoryNavigation origin={navigation.origin} here={topic ?? home} guided={guided} />} showRemote={false} className="max-w-6xl pt-2">
    <div className={compactGuidedTopic ? 'min-w-0 space-y-2' : 'min-w-0 space-y-4'}>
      {question ? <h1 className="sr-only">{ground ? earthQuestions[ground] : titles[topic!]}</h1> : compactGuidedTopic ? <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h1 className="text-base font-bold text-ink sm:text-lg">{titles[topic!]}</h1>
        <nav aria-label="Dans l’Observatoire" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {!firstVisit && <Link className="tap inline-flex min-h-11 items-center text-ink-soft underline hover:text-ink" href={href(null, guided)}>{indexLinkTitle}</Link>}
          <Link className="tap inline-flex min-h-11 items-center font-semibold text-accent underline" href={href(topic, false)}>Explorer librement</Link>
        </nav>
      </header> : topic && firstVisit ? <header className="first-look-heading">
        <QuestionPainting subject={topic} sizes="64px" /><h1>{titles[topic]}</h1>
      </header> : !topic && !guided && catalogPortrait ? catalogPortrait : <ObservatoryPortrait subject={subject} title={topic ? titles[topic] : indexTitle} compact={!!topic}>
        <Link href={href(topic, !guided)}>
          {guided ? 'Explorer librement' : topic ? 'Ouvrir l’atelier guidé' : 'Choisir un atelier guidé'}
        </Link>
      </ObservatoryPortrait>}
      {topic && !question && !firstVisit && !compactGuidedTopic && <nav aria-label="Dans l’Observatoire">
        <Link className="tap inline-flex min-h-11 items-center text-sm text-ink-soft underline" href={href(null, guided)}>{indexLinkTitle}</Link>
      </nav>}
      {!topic && <nav aria-label={guided ? 'Choisir un atelier' : 'Expériences libres'} className="sky-workshop-list">
        {(Object.keys(titles) as T[]).map(id => <Link key={id} href={href(id, guided)}
          className="sky-workshop-card">
          <QuestionPainting subject={id} />
          <span className="sky-workshop-caption"><span className="flex flex-wrap items-center justify-between gap-2 font-semibold">
            {titles[id]}
            {guided && <WorkshopStatus draftKey={`${baseKey}/${id}/guide/progression`} />}
          </span>
          {guided && <span className="mt-1 block text-sm text-ink-soft">{firstVisit ? firstDiscoveries[id].question : guides[id].intro}</span>}</span>
        </Link>)}
      </nav>}
      <div key={`${profileId}-${topic}-${guided}`}>
        {topic && Lab ? (guided
          ? <GuidedModelLab topic={topic} prefix={`${baseKey}/${topic}/guide/`} guide={guides[topic]} Graphic={graphics[topic]} Lab={Lab} indexHref={href(null, true)} />
          : !question ? <FreeDiscovery topic={topic} Graphic={graphics[topic]} Lab={Lab} /> : <Lab />) : !guided && catalog}
      </div>
      {!guided && topic && topic!=='fuseaux-horaires' && topic!=='crepuscule' && <SkyQuestions origin={navigation.origin} current={topic!} />}
      {topic && !question && firstVisit && <nav aria-label="Dans l’Observatoire" className="flex flex-wrap gap-3">
        <Link className={LINK} href={href(topic, !guided)}>{guided ? 'Explorer librement' : 'Ouvrir l’atelier guidé'}</Link>
        <Link className={LINK} href={href(null, guided)}>{indexLinkTitle}</Link>
      </nav>}
      {question && <nav aria-label="Dans l’Observatoire" className="flex flex-wrap gap-2">
        <Link className={LINK} href={ground ? modelHref(navigation.origin, 'orbites', true) : href(topic,true)}>{ground ? 'Atelier guidé sur la gravité et les orbites' : 'Ouvrir l’atelier guidé'}</Link>
        <Link className={LINK} href={href(null,false)}>{indexLinkTitle}</Link>
      </nav>}
    </div>
  </FocusShell>;
}
