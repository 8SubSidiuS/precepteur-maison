'use client';

/**
 * Hors-Piste : l’espace où l’enfant choisit, invente et joue au détective.
 * Trois portes (Détective, Studio d’idées, Observatoire), son bouclier anti-bluff, son coffre à pépites
 * et son carnet de créations. Habillé par son univers : c’est ici que la passion s’exprime à 100 %.
 */

import Link from 'next/link';
import { SkyQuestions } from '@/ui/cosmos/SkyQuestions';
import { QuestionPainting } from '@/ui/cosmos/QuestionPainting';
import { LastExploration } from '@/ui/cosmos/LastExploration';
import { galaxyHref } from '@/ui/cosmos/galaxies/topics';
import { solarHref } from '@/ui/cosmos/solar/topics';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { useReturnToCard, useUiSound } from '@/ui/hooks';
import { Chip, Kbd, PageHeader } from '@/ui/kit';
import {
  checkCosmosActivityReady,
  prepareCosmosActivity,
  resolveActiveCosmosWorker,
  type CosmosOfflineActivity,
} from '@/ui/pwa/cosmosOffline';
import { useUnivers } from '@/ui/univers';
import { PikoDoor } from '@/ui/piko/PikoDoor';
import { Bouclier } from './Bouclier';
import { dossiersPourAge } from './donnees';
import { PorteDetective, PorteStudio } from './Illustrations';
import { useHorsPiste } from './progression';
import { VignetteCarnet, VignetteCoffre } from './vignettes-hub';
import { ScenePiste } from './Scenes';
import { sansEtiquette } from './texte';
import { useTexte, useTouchesChiffres } from './ui';

const PORTES = [
  { id: 'activite-detective', href: '/hors-piste/detective', title: 'Détective', action: 'Enquêter' },
  { id: 'activite-studio', href: '/hors-piste/studio', title: 'Studio d’idées', action: 'Inventer' },
  { id: 'activite-observatoire', href: '/observatoire?depuis=hors-piste&mode=libre', title: 'Observatoire cosmique', action: 'Observer le ciel' },
] as const;

function rememberDoor(id: string) {
  window.history.replaceState(null, '', `#${id}`);
}

function Porte({ destination, numero, texte, art, progression }: {
  destination: (typeof PORTES)[number];
  numero: number;
  texte: string;
  art: ReactNode;
  progression?: string;
}) {
  const play = useUiSound();
  const { id, href, title, action } = destination;
  return (
    <li className="min-w-0">
      <Link
        id={id} href={href}
        aria-keyshortcuts={String(numero)}
        onNavigate={() => rememberDoor(id)}
        onClick={() => play('whoosh')}
        aria-labelledby={`${id}-titre ${id}-action`}
        className="group grid h-full min-w-0 grid-cols-[min(24%,5.75rem)_1fr] items-center gap-3 rounded-card border border-line bg-raised p-2.5 shadow-soft transition-colors hover:border-accent md:flex md:flex-col md:items-stretch md:gap-0 md:p-2"
      >
        <div aria-hidden="true" className="relative flex h-full min-h-16 items-center justify-center overflow-hidden rounded-btn bg-bg-deep md:h-32 md:min-h-0 lg:h-40 [&>svg]:absolute [&>svg]:h-full [&>svg]:w-auto max-md:[&>svg]:max-w-none">
          {art}
        </div>
        <div className="min-w-0 md:flex md:flex-1 md:flex-col md:gap-2 md:px-2 md:pb-2 md:pt-4">
          <div className="flex items-start justify-between gap-2">
            <h2 id={`${id}-titre`} className="break-words text-[1.12rem] leading-tight text-ink md:text-[1.4rem]">{title}</h2>
            <span aria-hidden="true" className="hidden shrink-0 lg:block"><Kbd>{numero}</Kbd></span>
          </div>
          <p className="hidden text-[.94rem] leading-snug text-ink-soft md:block">{texte}</p>
          {progression && <p className="max-w-full whitespace-normal break-words text-sm text-ink-soft">{progression}</p>}
          <span id={`${id}-action`} className="mt-1 flex items-center justify-between gap-1.5 text-sm font-semibold text-accent-deep dark:text-accent md:mt-auto md:pt-2">
            {action}<ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </span>
        </div>
      </Link>
    </li>
  );
}

const COSMOS_OFFLINE_LABELS = {
  lunation: { name: 'Phases de la Lune', prepare: 'Préparer les phases de la Lune sans Internet' },
  eclipses: { name: 'Éclipses', prepare: 'Préparer les éclipses sans Internet' },
} as const;

const COSMOS_OFFLINE_STATUS = {
  idle: '',
  checking: 'Vérification…',
  ready: 'Marche sans Internet',
  'update-needed': 'À mettre à jour pour marcher sans Internet',
  unavailable: 'Pas encore prêt sans Internet',
  preparing: 'Préparation en cours…',
} as const;

type CosmosOfflineState = keyof typeof COSMOS_OFFLINE_STATUS;

function cosmosOfflineState(report: { ok: boolean; reason?: string | null } | null): CosmosOfflineState {
  if (report?.ok) return 'ready';
  return report?.reason === 'manifest-fingerprint-mismatch' ? 'update-needed' : 'unavailable';
}

function CosmosOfflineStatus({ activity }: { activity: CosmosOfflineActivity }) {
  const [status, setStatus] = useState<CosmosOfflineState>('idle');
  const checkId = useRef(0);
  const preparing = useRef(false);
  const refresh = useCallback(async () => {
    if (preparing.current) return;
    const id = ++checkId.current;
    const worker = await resolveActiveCosmosWorker();
    if (!worker || id !== checkId.current) return;
    setStatus((previous) => (previous === 'idle' ? 'checking' : previous));
    const report = await checkCosmosActivityReady(activity);
    if (id === checkId.current) setStatus(cosmosOfflineState(report));
  }, [activity]);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const swContainer = navigator.serviceWorker;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'COSMOS_OFFLINE_CHANGED' ||
          (activity === 'eclipses' && event.data?.type === 'COSMOS_PACK_CHANGED')) {
        void refresh();
      }
    };
    const recheck = () => void refresh();
    void refresh();
    swContainer.addEventListener?.('message', onMessage);
    swContainer.addEventListener?.('controllerchange', recheck);
    window.addEventListener('online', recheck);
    return () => {
      ++checkId.current;
      swContainer.removeEventListener?.('message', onMessage);
      swContainer.removeEventListener?.('controllerchange', recheck);
      window.removeEventListener('online', recheck);
    };
  }, [activity, refresh]);

  async function prepare() {
    const id = ++checkId.current;
    preparing.current = true;
    setStatus('preparing');
    const report = await prepareCosmosActivity(activity);
    preparing.current = false;
    if (id === checkId.current) setStatus(cosmosOfflineState(report));
  }

  if (status === 'idle') return null;
  const labels = COSMOS_OFFLINE_LABELS[activity];
  return (
    <div className="flex flex-wrap items-center gap-2 text-[0.88rem] text-ink-soft">
      <div role="status" aria-label={labels.name} aria-live="polite">
        <Chip tone={status === 'ready' ? 'kelp' : 'plain'} wrap>
          {COSMOS_OFFLINE_STATUS[status]}
        </Chip>
      </div>
      {status === 'unavailable' || status === 'update-needed' || status === 'preparing' ? (
        <button
          type="button"
          onClick={() => void prepare()}
          disabled={status === 'preparing'}
          aria-label={status === 'update-needed' ? `Mettre à jour · ${labels.name}` : labels.prepare}
          className="tap inline-flex min-h-11 cursor-pointer items-center rounded-btn border border-line bg-surface px-3 py-1.5 font-semibold text-ink transition-colors hover:border-accent disabled:cursor-wait"
        >
          {status === 'update-needed' ? 'Mettre à jour' : 'Préparer'}
        </button>
      ) : null}
    </div>
  );
}

export function HubHorsPiste() {
  const router = useRouter();
  const byAge = useByAge();
  const { band } = useAgeUi();
  const univers = useUnivers();
  const t = useTexte();
  const play = useUiSound();
  const resolus = useHorsPiste((s) => s.resolus);
  const cartes = usePrecepteurStore((s) => s.studioPostcards);
  const pepites = usePrecepteurStore((s) => s.divergentNuggetsArchive);

  const dossiers = dossiersPourAge(band);
  const nbResolus = dossiers.filter((d) => resolus[d.id]).length;
  const derniere = cartes[0];
  const dernierePepite = pepites[0];

  const questions = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (questions.current && window.location.hash === '#activite-questions-du-ciel') {
      questions.current.open = true;
    }
  }, []);
  useReturnToCard('activite-');
  useTouchesChiffres(PORTES.length, i => {
    rememberDoor(PORTES[i].id);
    router.push(PORTES[i].href);
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={univers.id === 'horizon' ? undefined : `Ton univers · ${univers.name}`}
        title="Loisirs"
        action={
          <div className="hidden w-64 overflow-hidden rounded-card border border-line/70 md:block" aria-hidden="true">
            <ScenePiste univers={univers.id} className="h-16" />
          </div>
        }
      />

      <PikoDoor entry="visit" />
      <nav className="activity-doors" aria-label="Accès direct aux activités">
        <ul className="grid grid-cols-1 gap-2 md:grid-cols-3 md:gap-4">
          <Porte destination={PORTES[0]} numero={1}
            texte={byAge({
              explorateur: 'Trouve ce qui est faux dans une histoire.',
              aventurier: 'Trouve une fausse information ou vérifie d’où vient une image.',
              pilote: 'Enquête sur les sources, les ordres de grandeur et l’IA.',
            })}
            art={<PorteDetective className="h-36 w-auto max-w-full" />}
            progression={nbResolus ? `${nbResolus} dossier${nbResolus > 1 ? 's' : ''} résolu${nbResolus > 1 ? 's' : ''} sur ${dossiers.length}` : undefined}
          />
          <Porte destination={PORTES[1]} numero={2}
            texte={byAge({
              explorateur: 'Dessine une idée et fais-en une carte postale.',
              aventurier: 'Dessine une invention ou crée un mini-jeu.',
              pilote: 'Passe du croquis au prototype et teste ta création.',
            })}
            art={<PorteStudio className="h-36 w-auto max-w-full" />}
            progression={cartes.length ? `${cartes.length} création${cartes.length > 1 ? 's' : ''}` : undefined}
          />
          <Porte destination={PORTES[2]} numero={3}
            texte="Suis la Lune, observe les planètes et voyage jusqu’aux galaxies."
            art={<img src="/cosmos/portraits/galileo-lune.webp" alt="" className="absolute inset-0 h-full w-full bg-black object-cover object-center" />}
          />
        </ul>
      </nav>
      <LastExploration origin="hors-piste" />

      {nbResolus > 0 ? <Bouclier /> : (
        <details className="child-options">
          <summary>Comment gagner mon bouclier de détective ?</summary>
          <Bouclier />
        </details>
      )}

      <section aria-label="Mes trouvailles" className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {band !== 'explorateur' ? (
          <Link
            href="/hors-piste/coffre"
            className="group flex flex-col gap-3 rounded-card border-2 border-line bg-raised p-5 shadow-soft transition-all hover:-translate-y-0.5 hover:border-accent hover:shadow-lift"
          >
            <div className="flex flex-wrap items-center gap-3">
              {/* Un coffre peint, comme les portes qui le dominent : plus d'icône d'interface à côté de la gouache (C-13) */}
              <span className="block w-[4.5rem] shrink-0" aria-hidden="true">
                <VignetteCoffre px={72} />
              </span>
              <div>
                <h2 className="text-[1.25rem] text-ink">Coffre à pépites</h2>
                <p className="text-[0.88rem] text-ink-soft">
                  {pepites.length} idée{pepites.length > 1 ? 's' : ''} gardée{pepites.length > 1 ? 's' : ''}
                </p>
              </div>
            </div>
            {dernierePepite ? (
              <p className="reading line-clamp-2 whitespace-pre-wrap break-words text-[0.95rem] italic text-ink-soft">
                « {dernierePepite.childRawDivergentIdea} »
              </p>
            ) : (
              <p className="text-[0.95rem] text-ink-soft">Ici se rangent les idées que tu écris dans l’atelier « Mon idée avec mes mots », au Studio.</p>
            )}
            <span className="inline-flex items-center gap-1.5 text-[0.9rem] font-semibold text-ink">
              Ouvrir le coffre <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </span>
          </Link>
        ) : null}

        <Link
          href="/hors-piste/carnet"
          className="group flex flex-col gap-3 rounded-card border-2 border-line bg-raised p-5 shadow-soft transition-all hover:-translate-y-0.5 hover:border-accent hover:shadow-lift"
        >
          <div className="flex flex-wrap items-center gap-3">
            <span className="block w-[4.5rem] shrink-0" aria-hidden="true">
              <VignetteCarnet px={72} />
            </span>
            <div>
              <h2 className="text-[1.25rem] text-ink">Carnet de créations</h2>
              <p className="text-[0.88rem] text-ink-soft">
                {cartes.length} carte{cartes.length > 1 ? 's' : ''} postale{cartes.length > 1 ? 's' : ''}
              </p>
            </div>
          </div>
          {derniere ? (
            <p className="reading line-clamp-2 text-[0.95rem] text-ink-soft">
              Dernière : {t(sansEtiquette(derniere.workshopTitleFr))}
            </p>
          ) : (
            <p className="text-[0.95rem] text-ink-soft">Tes cartes postales du Studio se rangent ici.</p>
          )}
          <span className="inline-flex items-center gap-1.5 text-[0.9rem] font-semibold text-ink">
            Ouvrir le carnet <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </span>
        </Link>
      </section>

      <section aria-label="Observatoire cosmique">
        <details ref={questions} className="rounded-card border border-line bg-surface px-4 py-2">
          <summary className="tap flex min-h-11 cursor-pointer items-center justify-between gap-2 font-display text-[1.05rem] text-ink">
            <span>Questions rapides du ciel</span>
            <span className="text-xs font-sans font-normal text-ink-soft">Ateliers guidés, même sans Internet</span>
          </summary>
          <div className="space-y-3 pb-2 pt-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Link
                href={PORTES[2].href}
                onClick={() => play('whoosh')}
                className="tap inline-flex min-h-11 items-center gap-1.5 rounded-btn border border-line bg-raised px-3 py-1.5 font-semibold text-ink hover:border-accent"
              >
                Explorer librement <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/observatoire?depuis=hors-piste&mode=libre&scene=vol-planetaire"
                className="tap inline-flex min-h-11 items-center rounded-btn border border-line bg-raised px-3 py-1.5 font-medium text-ink hover:border-accent"
              >
                Voyage dans le cosmos
              </Link>
              <Link
                href={solarHref('hors-piste', 'systeme-solaire')}
                className="tap inline-flex min-h-11 items-center rounded-btn border border-line bg-raised px-3 py-1.5 font-medium text-ink hover:border-accent"
              >
                Explorer le Système solaire
              </Link>
              <Link
                href={galaxyHref('hors-piste', 'galaxies')}
                className="tap inline-flex min-h-11 items-center rounded-btn border border-line bg-raised px-3 py-1.5 font-medium text-ink hover:border-accent"
              >
                Explorer les galaxies
              </Link>
            </div>
            <SkyQuestions origin="hors-piste" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col items-start gap-2 rounded-btn border border-line bg-raised p-2.5">
                <Link
                  href="/observatoire?depuis=hors-piste&mode=guide&atelier=phases-lune"
                  onClick={() => play('whoosh')}
                  className="tap inline-flex min-h-11 items-center rounded-btn px-1.5 py-1 font-semibold text-ink hover:text-accent"
                >
                  <QuestionPainting subject="lunation-2026-05" sizes="52px" className="sky-menu-painting mr-2" />
                  Atelier guidé · Phases de la Lune
                </Link>
                <CosmosOfflineStatus activity="lunation" />
              </div>
              <div className="flex flex-col items-start gap-2 rounded-btn border border-line bg-raised p-2.5">
                <Link
                  href="/observatoire?depuis=hors-piste&mode=guide&atelier=eclipses"
                  onClick={() => play('whoosh')}
                  className="tap inline-flex min-h-11 items-center rounded-btn px-1.5 py-1 font-semibold text-ink hover:text-accent"
                >
                  <QuestionPainting subject="eclipse-solaire-2026-08-12" sizes="52px" className="sky-menu-painting mr-2" />
                  Atelier guidé · Éclipses
                </Link>
                <CosmosOfflineStatus activity="eclipses" />
              </div>
              <Link href={solarHref('hors-piste', 'systeme-solaire', true)}
                className="tap min-h-11 rounded-btn border border-line bg-raised p-3 font-semibold text-ink hover:border-accent sm:col-span-2">
                <QuestionPainting subject="marees" sizes="52px" className="sky-menu-painting float-left mr-3" />
                Ateliers guidés · Marées, coucher du Soleil, fuseaux horaires, comètes, saisons et orbites
                <span className="mt-1 block text-sm font-normal text-ink-soft">Pour les garder sans Internet, prépare d’abord « Phases de la Lune », juste au-dessus.</span>
              </Link>
              <Link href={galaxyHref('hors-piste', 'galaxies', true)}
                className="tap min-h-11 rounded-btn border border-line bg-raised p-3 font-semibold text-ink hover:border-accent sm:col-span-2">
                <QuestionPainting subject="m31" sizes="52px" className="sky-menu-painting float-left mr-3" />
                Ateliers guidés · Matière noire et Andromède
              </Link>
            </div>
          </div>
        </details>
      </section>
    </div>
  );
}
