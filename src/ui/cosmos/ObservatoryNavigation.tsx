'use client';

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { ChevronRight, Compass, Moon, Orbit, Telescope, X } from 'lucide-react';
import { GUIDED_LAB_SCENARIOS } from '@/engines/cosmos/labs/scenarios';
import type { CosmosSceneId } from '@/engines/cosmos/types';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useCosmosStore } from '@/stores/useCosmosStore';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { getCosmosBranchRepository, type LabProgressRecord } from './branchStorage';
import type { ObservatoireEntryOrigin } from './entryOrigin';
import { GALAXY_TOPICS, galaxyHref } from './galaxies/topics';
import { SOLAR_TOPICS, SOLAR_WORKSHOPS, solarHref } from './solar/topics';
import { atelierSlugForLabId } from './sceneConfig';
import { modelProgressLabel } from './GuidedModelLab';
import { earthExperiment, earthQuestions, modelHref } from './modelTopics';
import { isSkyQuestion } from './questionCatalogue';
import { QuestionPainting } from './QuestionPainting';
import { lunarScenes } from './freeDestinations';
import { useRememberExploration } from './LastExploration';

export type ObservatoryLab = keyof typeof SOLAR_TOPICS | keyof typeof GALAXY_TOPICS;
type Place = 'ciel-local' | 'vol-planetaire' | 'voyage' | 'lune' | 'phases-lune' | 'eclipses' | 'systeme-solaire' | 'galaxies' | CosmosSceneId | ObservatoryLab;
export type ObservatoryHome = 'systeme-solaire' | 'galaxies';
type NavProps = { origin: ObservatoireEntryOrigin; here: Place; guided: boolean };
const lunarTopics = { 'phases-lune': 'Phases de la Lune', eclipses: 'Éclipses' } as const;
const regions = [
  { id: 'lune', name: 'Terre et Lune', icon: Moon },
  { id: 'solaire', name: 'Système solaire', icon: Orbit },
  { id: 'galaxies', name: 'Voie lactée et au-delà', icon: Telescope },
] as const;
type Region = typeof regions[number]['id'];

const solarEarthIds = ['saisons', 'marees', 'fuseaux-horaires', 'crepuscule'] as const;

function regionOf(place: Place): Region {
  if (place === 'vol-planetaire' || place === 'systeme-solaire' || Object.hasOwn(SOLAR_TOPICS, place) || Object.hasOwn(earthQuestions, place)) return 'solaire';
  if (place === 'galaxies' || place === 'voyage' || Object.hasOwn(GALAXY_TOPICS, place)) return 'galaxies';
  return 'lune';
}

const Navigate = createContext<((url: URL) => void) | null>(null);

export function useObservatoryNavigate() { return useContext(Navigate); }

function focusDestination() {
  document.getElementById('contenu')?.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

export function ObservatoryMenuRouter({ children }: { children: ReactNode }) {
  const query = useSearchParams().toString();
  const pending = useRef<string | null>(null);
  useEffect(() => {
    if (pending.current === query) {
      pending.current = null;
      focusDestination();
    }
  }, [query]);
  function navigate(url: URL) {
    // All destinations live in this already loaded client page. The native
    // History API updates Next's search params without a server request offline.
    const changed = url.search !== window.location.search;
    pending.current = changed ? url.searchParams.toString() : null;
    if (url.href !== window.location.href) window.history.pushState(null, '', url);
    if (!changed) focusDestination();
  }
  return <Navigate.Provider value={navigate}>{children}</Navigate.Provider>;
}

function Destinations({ origin, here, guided, workshopList, onNavigate, lunarLive }: NavProps & {
  workshopList: boolean; onNavigate: () => void; lunarLive: boolean;
}) {
  const profileId = useFamilyStore(s => s.activeProfileId);
  const navigate = useContext(Navigate);
  const [region, setRegion] = useState(() => regionOf(here));
  const placesId = useId();
  const places = useRef<HTMLElement>(null);
  const drafts = useToolDraftStore(s => s.drafts);
  const [saved, setSaved] = useState<Readonly<Record<string, LabProgressRecord>>>({});
  useEffect(() => {
    if (!workshopList || !profileId) return;
    let active = true;
    void getCosmosBranchRepository().loadSession(profileId).then(record => {
      if (active && record) setSaved({ [record.activeLabId]: record, ...record.labProgressByLabId });
    }).catch(() => { /* Destinations remain usable when storage is unavailable. */ });
    return () => { active = false; };
  }, [workshopList, profileId]);

  function lunarStatus(slug: string) {
    const scenario = GUIDED_LAB_SCENARIOS.find(lab => atelierSlugForLabId(lab.id) === slug);
    if (!scenario) return;
    const state = useCosmosStore.getState();
    const live = lunarLive && profileId && state.activeProfileId === profileId && state.snapshot;
    const progress = (live ? state.labProgressByLabId[scenario.id] : undefined) ?? saved[scenario.id];
    if (!progress) return;
    if (scenario.steps.every(step => progress.completedSteps[step.id])) return 'Terminé';
    if (progress.activeStepIndex || Object.keys(progress.selectedChoiceByStep).length ||
        Object.values(progress.completedSteps).some(Boolean) || progress.sliderTouched) return 'À reprendre';
  }

  const experiment = earthExperiment(useSearchParams()?.get('vue'));
  const ground = here === 'crepuscule' && !guided ? experiment : null;
  function item(id: string, name: string, href: string, progress?: string) {
    const artId = id === 'phases-lune' ? 'ciel-local' : id === 'eclipses' ? 'eclipse-solaire-2026-08-12' : id;
    const current = id === (ground ?? here) && workshopList === guided;
    return <a key={id} className="tap cosmos-destination" href={href} aria-current={current ? 'page' : undefined}
      onClick={event => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const url = new URL(event.currentTarget.href);
        if (!navigate || url.pathname !== window.location.pathname || url.origin !== window.location.origin) return;
        event.preventDefault();
        onNavigate();
        navigate(url);
      }}>
      {isSkyQuestion(artId) && <QuestionPainting subject={artId} sizes="52px" className="sky-menu-painting" />}
      <span>{name}</span>
      {progress && <small>{progress}</small>}
      {current ? <small className="cosmos-here">Ici</small> : <ChevronRight aria-hidden="true" size={15} />}
    </a>;
  }
  const solarLabels = workshopList ? SOLAR_WORKSHOPS : SOLAR_TOPICS;
  const solarItem = (id: keyof typeof SOLAR_TOPICS) => item(
    id,
    solarLabels[id],
    solarHref(origin, id, workshopList),
    workshopList ? modelProgressLabel(drafts[`cosmos/solaire/v1/${id}/guide/progression`]) : undefined,
  );
  const galaxies = Object.entries(GALAXY_TOPICS).map(([id, label]) => item(id, label,
    galaxyHref(origin, id as keyof typeof GALAXY_TOPICS, workshopList), workshopList ? modelProgressLabel(drafts[`cosmos/galaxies/v1/${id}/guide/progression`]) : undefined));
  return <>
    <div className="cosmos-region-picker" role="group" aria-label="Région du ciel">
      {regions.map(({ id, name, icon: Icon }) => <button key={id} type="button" className="tap" aria-pressed={region === id}
        aria-controls={placesId} onClick={() => {
          setRegion(id);
          if (places.current) places.current.scrollTop = 0;
        }}><Icon aria-hidden="true" /><span>{name}</span></button>)}
    </div>
    <nav ref={places} id={placesId} className="cosmos-places" aria-label={workshopList ? 'Tous les ateliers guidés' : 'Toutes les explorations libres'}>
      {region === 'lune' && (
        <section data-selected="true">
          <h3><Moon aria-hidden="true" />Terre et Lune</h3>
          {workshopList ? (
            <div className="cosmos-card-grid">
              {Object.entries(lunarTopics).map(([id, label]) => item(id, label, `/observatoire?depuis=${origin}&mode=guide&atelier=${id}`, lunarStatus(id)))}
            </div>
          ) : (
            <>
              <div className="cosmos-card-grid">
                {item('ciel-local', 'Mon ciel maintenant', modelHref(origin, 'ciel-local'))}
              </div>
              <details className="cosmos-nav-details" open={Object.hasOwn(lunarScenes, here) || undefined}>
                <summary className="tap cosmos-nav-summary">Revoir une date précise : éclipses et phases de la Lune</summary>
                <div className="cosmos-card-grid">
                  {Object.entries(lunarScenes).map(([id, label]) => item(id, label, modelHref(origin, id)))}
                </div>
              </details>
            </>
          )}
        </section>
      )}
      {region === 'solaire' && (
        <section data-selected="true">
          <h3><Orbit aria-hidden="true" />Système solaire</h3>
          <div className="cosmos-subgroup">
            <h4>Sur Terre : saisons, marées, fuseaux</h4>
            <div className="cosmos-card-grid">
              {solarEarthIds.map(solarItem)}
            </div>
          </div>
          <div className="cosmos-subgroup">
            <h4>Planètes et comètes</h4>
            <div className="cosmos-card-grid">
              {!workshopList && item('systeme-solaire', 'Galerie et carte des planètes', solarHref(origin, 'systeme-solaire'))}
              {solarItem('cometes')}
            </div>
          </div>
          <div className="cosmos-subgroup">
            <h4>Gravité et voyage spatial</h4>
            <div className="cosmos-card-grid">
              {!workshopList && item('vol-planetaire', 'Voyage dans le cosmos', modelHref(origin, 'vol-planetaire'))}
              {solarItem('orbites')}
            </div>
            {!workshopList && (
              <details className="cosmos-nav-details" open={Boolean(ground) || undefined}>
                <summary className="tap cosmos-nav-summary">Questions sur la gravité et les astronautes (5 expériences)</summary>
                <div className="cosmos-card-grid">
                  {Object.entries(earthQuestions).map(([id, label]) => item(id, label, modelHref(origin, id)))}
                </div>
              </details>
            )}
          </div>
        </section>
      )}
      {region === 'galaxies' && (
        <section data-selected="true">
          <h3><Telescope aria-hidden="true" />Voie lactée et au-delà</h3>
          <div className="cosmos-card-grid">
            {!workshopList && item('galaxies', 'Atlas des galaxies', galaxyHref(origin, 'galaxies'))}
            {galaxies}
          </div>
        </section>
      )}
    </nav>
  </>;
}

export function ObservatoryNavigation({ onDestination, ...props }: NavProps & { onDestination?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const profileId = useFamilyStore(s => s.activeProfileId);
  const experiment = earthExperiment(useSearchParams()?.get('vue'));
  const ground = props.here === 'crepuscule' && !props.guided ? experiment : null;
  useRememberExploration(props.guided ? null : ground ?? props.here, profileId);
  const [open, setOpen] = useState(false);
  const [workshopList, setWorkshopList] = useState(props.guided);
  const lunarLive = props.here === 'lune' || props.here in lunarTopics || props.here in lunarScenes;
  return <>
    <span className="cosmos-location">{props.guided ? 'Atelier guidé' : 'Exploration libre'} · {ground === 'bouclier' ? 'Devant le bouclier' : ground === 'retour' ? 'Le retour sur Terre' : ground === 'station' ? 'Dans la station' : ground === 'orbite-lune' ? 'Du ballon à la Lune' : ground ? 'Le ballon et la gravité' : {
      'ciel-local': 'Mon ciel maintenant', 'vol-planetaire': 'Voyage dans le cosmos', lune: 'Lune et éclipses', voyage: 'Voyage vers les galaxies', 'systeme-solaire': 'Système solaire',
      galaxies: 'Atlas des galaxies', ...lunarTopics, ...lunarScenes, ...SOLAR_TOPICS, ...GALAXY_TOPICS,
    }[props.here]}</span>
    <button type="button" className="tap cosmos-nav-trigger" aria-label="Parcourir l’Observatoire" aria-haspopup="dialog" onClick={() => {
      setWorkshopList(props.guided);
      dialog.current?.showModal();
      setOpen(true);
    }}><Compass size={17} aria-hidden="true" /><span>Parcourir</span></button>
    <dialog ref={dialog} className="cosmos-nav-dialog" aria-labelledby={titleId} onClose={() => setOpen(false)}>
      <div className="cosmos-nav-top"><h2 id={titleId}>Parcourir l’Observatoire</h2>
        <button type="button" className="tap" aria-label="Fermer le menu" onClick={() => dialog.current?.close()}><X size={19} aria-hidden="true" /></button>
      </div>
      <div role="group" aria-label="Mode de visite" className="cosmos-nav-modes">
        <button type="button" className="tap" aria-pressed={!workshopList} onClick={() => setWorkshopList(false)}>Exploration libre</button>
        <button type="button" className="tap" aria-pressed={workshopList} onClick={() => setWorkshopList(true)}>Ateliers guidés</button>
      </div>
      {open && <Destinations key={profileId} {...props} lunarLive={lunarLive} workshopList={workshopList} onNavigate={() => { dialog.current?.close(); onDestination?.(); }} />}
    </dialog>
  </>;
}
