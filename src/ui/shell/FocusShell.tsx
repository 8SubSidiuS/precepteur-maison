'use client';

/**
 * Mode Bulle : pendant une mission / une leçon, la navigation disparaît.
 * Restent : sortir (sans perdre la progression), le chemin, les outils de calme, la télécommande.
 *
 * Sur un portable 1366×768, l'en-tête collant et la télécommande ne doivent pas manger le tiers de l'écran :
 * l'en-tête tient sur UNE ligne (sortir · titre · chemin compact · outils de calme, environ 65 px) et la télécommande
 * sur une ligne aussi (environ 60 px). Les écrans qui collent un bouton au bas de l'écran lisent la hauteur de la
 * télécommande dans `--focus-dock-h`, et ceux qui collent un retour sous l'en-tête dans `--focus-header-h`.
 *
 * Ces deux hauteurs sont MESURÉES (ResizeObserver) et non écrites en dur : sur un téléphone, la télécommande est une
 * grille de deux rangées de trois touches qui fait 150 à 350 px selon la taille du texte (jusqu'à plus de la moitié d'un
 * écran de 640 px), et le bas de la page lui laisse exactement cette place, jamais moins (le dernier bouton passait
 * dessous). Avant la première mesure, les valeurs de repli (`var(--focus-dock-h, …)`) de chaque usage s'appliquent.
 */

import Link from 'next/link';
import { ChevronLeft, Headphones, Wind } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { FollowReadingButton } from '@/ui/reading/FollowReadingButton';
import { StudyReading } from '@/ui/reading/StudyReading';
import { cn } from '@/ui/cn';
import { IconButton } from '@/ui/kit';
import { MascotSceneProvider } from '@/ui/mascotte/contract';
import type { RemoteKeyId } from '@/engines/hardware-ergonomics/remote-f1-f6';
import { AmbientSheet, ambientButtonLabel, BreatheSheet } from './CalmTools';
import { useChromeInsets } from './chromeInsets';
import { REMOTE_KEYS_ALL, RemoteDock } from './RemoteDock';
import { PageIndex } from './PageIndex';
import { SkipLink } from './SkipLink';

/**
 * Où va le chemin quand la barre est étroite : sur sa propre ligne sous le lien et les outils (`order-last basis-full`), ou entre eux
 * sur la même ligne dès que la barre mesure `compact` ou `wide` (requête de conteneur en rem : elle suit la taille du texte).
 * - `compact` : un chemin qui se réduit avec la place (la carte `RouteMap` d'une mission ou d'un dossier, un dessin qui garde ses
 *   proportions) : sur la ligne dès 16,5 rem, soit le lien, les outils (≈ 12,4 rem) et 4 rem pour le chemin ;
 * - `wide` : un chemin qui ne se réduit pas (les pastilles du Permis PC : une par compétence, 11 rem pour cinq) : dès 26 rem.
 * Les classes sont écrites en entier : Tailwind ne repère que les noms qu'il lit tels quels dans le source.
 */
const ROUTE_ROOM = {
  compact: 'order-last min-w-0 basis-full @min-[16.5rem]:order-none @min-[16.5rem]:flex-1',
  wide: 'order-last min-w-0 basis-full @min-[26rem]:order-none @min-[26rem]:flex-1',
} as const;

/**
 * La largeur de barre (en rem) sous laquelle un chemin `compact` ne tient plus sur la ligne du lien et des outils : le même seuil que
 * `@min-[16.5rem]` de `ROUTE_ROOM.compact`. Alors le dessin ne reste pas collé en haut : il passe hors de l'en-tête collant, sur sa
 * propre ligne, et défile avec la page ; seule la rangée du lien et des outils reste collée (à 320 px, texte à 125 %, style 6-8 ans,
 * l'en-tête prenait environ 184 px, dont 105 pour le dessin). Une requête de conteneur ne peut pas déplacer le chemin hors de son
 * propre conteneur (l'en-tête) : la bascule se décide donc sur la largeur mesurée.
 */
const ROUTE_BELOW_REM = 16.5;

/** `useLayoutEffect` dans le navigateur (la bascule se fait avant la première peinture) ; côté serveur, un effet ordinaire. */
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function FocusShell({
  children,
  exitHref = '/',
  exitLabel = 'Pause',
  onExitIntent,
  title,
  route,
  routeRoom = 'compact',
  showRemote = true,
  disabledRemoteKeys,
  study = false,
  className,
}: {
  children: ReactNode;
  exitHref?: string;
  exitLabel?: string;
  /** Called by Next only for a navigation of this page, before its dispatch. */
  onExitIntent?: (event: { preventDefault(): void }) => void;
  /** Petit titre (matière, référence) affiché en haut. */
  title?: ReactNode;
  /** Le chemin de progression (RouteMap compact) affiché sous la barre. */
  route?: ReactNode;
  /** La place dont le chemin a besoin pour rester sur la ligne du lien et des outils (voir `ROUTE_ROOM`). */
  routeRoom?: keyof typeof ROUTE_ROOM;
  showRemote?: boolean;
  disabledRemoteKeys?: RemoteKeyId[];
  /** Espace de travail des leçons et devoirs, avec lecture continue sur ordinateur. */
  study?: boolean;
  className?: string;
}) {
  const ambient = useProfileStore((s) => s.ambient);
  const textScale = useProfileStore((s) => s.textScale);
  const lastRemoteKey = usePrecepteurStore((s) => s.lastRemoteTrigger?.key);
  const [breathing, setBreathing] = useState(false);
  const [ambientOpen, setAmbientOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  const hasRemoteUndo = Boolean(lastRemoteKey && lastRemoteKey !== 'F6');
  const allRemoteKeysDisabled =
    Boolean(disabledRemoteKeys) &&
    REMOTE_KEYS_ALL.every((key) => disabledRemoteKeys!.includes(key)) &&
    !hasRemoteUndo;
  const remoteBarVisible = showRemote && !allRemoteKeysDisabled;

  // La coque publie la hauteur réelle de son en-tête et de la télécommande (voir l'en-tête du fichier).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const measured: Array<[HTMLElement | null, string]> = [
      [headerRef.current, '--focus-header-h'],
      [dockRef.current, '--focus-dock-h'],
    ];
    const apply = () => {
      for (const [element, name] of measured) {
        if (element) root.style.setProperty(name, `${Math.ceil(element.getBoundingClientRect().height)}px`);
        else root.style.removeProperty(name);
      }
    };
    apply();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(apply);
    for (const [element] of measured) if (element) observer.observe(element);
    return () => observer.disconnect();
  }, [remoteBarVisible]);

  // Un chemin `compact` sur une barre plus étroite que sa place : hors de l'en-tête collant (voir `ROUTE_BELOW_REM`). La taille du texte
  // (`textScale`) change la valeur du rem sans changer la largeur de la barre : elle relance la mesure.
  const routeCanLeave = Boolean(route) && routeRoom === 'compact';
  const [barTooNarrow, setBarTooNarrow] = useState(false);
  useBrowserLayoutEffect(() => {
    const header = headerRef.current;
    if (!routeCanLeave || !header) return undefined;
    const measure = () => {
      const width = header.getBoundingClientRect().width;
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      // Largeur 0 : pas de mise en page (onglet caché, jsdom) ; on ne sait rien, le chemin reste sur la ligne que prévoient les classes.
      setBarTooNarrow(width > 0 && width < (ROUTE_BELOW_REM + (study ? 6.5 : 0)) * rem);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, [routeCanLeave, textScale, study]);
  const routeBelow = routeCanLeave && barTooNarrow;

  // Le focus clavier ne se cache pas sous l'en-tête collé ni sous la télécommande fixe (voir `chromeInsets.ts`).
  useChromeInsets(headerRef, dockRef, remoteBarVisible);

  // Écran toujours allumé pendant le travail (ex. recopie sur le cahier, mains loin du clavier).
  useEffect(() => {
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const request = async () => {
      try {
        if (document.visibilityState === 'visible' && 'wakeLock' in navigator) {
          sentinel = await navigator.wakeLock.request('screen');
          if (cancelled) void sentinel.release();
        }
      } catch {
        // Refusé (batterie faible, navigateur) : aucun impact sur la mission.
      }
    };
    void request();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void request();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void sentinel?.release();
    };
  }, []);

  return (
    <div ref={rootRef} data-study={study || undefined} className="focus-shell relative z-[1] flex min-h-dvh flex-col">
      <SkipLink />
      <header ref={headerRef} data-barre="haut" className="nav-sans-menu @container sticky top-0 z-30 border-b border-line/50 bg-bg/90 backdrop-blur">
        {/* Avec un chemin : étroit, il passe sur sa propre ligne sous le lien et les outils (voir plus bas) ; la rangée peut aussi
            passer à la ligne si même le lien et les outils ne tiennent pas côte à côte (320 px, texte à 125 %, style 6-8 ans). */}
        <div
          className={cn(
            'mx-auto flex w-full max-w-5xl items-center gap-x-2 px-3 py-1 sm:gap-x-3 sm:px-6',
            route ? 'flex-wrap gap-y-1' : ''
          )}
        >
          <Link
            href={exitHref}
            onNavigate={onExitIntent}
            className={cn('press tap inline-flex items-center gap-1 rounded-btn px-2 font-medium text-ink-soft hover:bg-ink/5 hover:text-ink',
              route ? 'shrink-0' : 'min-w-0')}
          >
            <ChevronLeft className="size-5 shrink-0" />
            <span className="truncate">{exitLabel}</span>
          </Link>
          {/* Le chemin tient dans la ligne : il prend la place libre entre le titre et les outils de calme. */}
          {route ? (
            <>
              {title ? (
                <div className={cn('hidden min-w-0 max-w-[14rem] shrink truncate text-[0.85rem] font-medium text-ink-soft @min-[44rem]:block', study && '@min-[56rem]:max-w-[22rem]')}>
                  {title}
                </div>
              ) : null}
              {/* Assez large (voir `ROUTE_ROOM`) : le chemin prend la place libre entre le titre et les outils. Étroit : toute la
                  ligne du dessous. Les pastilles (une par compétence) se posaient sinon sur le lien et sur « Respire avec moi ». */}
              {routeBelow ? null : <div className={ROUTE_ROOM[routeRoom]}>{route}</div>}
            </>
          ) : (
            <div className="study-title min-w-0 flex-1 truncate text-center text-[0.9rem] font-medium text-ink-soft">{title}</div>
          )}
          <div className="ml-auto flex shrink-0 items-center">
            {study && <PageIndex study />}
            {study && <FollowReadingButton />}
            <IconButton data-caption="Respirer" label="Respire avec moi" icon={<Wind />} onClick={() => setBreathing(true)} />
            <IconButton
              label={ambientButtonLabel(ambient)}
              data-caption="Sons"
              icon={<Headphones />}
              active={ambient !== 'off'}
              onClick={() => setAmbientOpen(true)}
            />
          </div>
        </div>
      </header>
      {/* Barre trop étroite pour le chemin : il défile avec la page, sous l'en-tête (voir `ROUTE_BELOW_REM`). */}
      {routeBelow ? (
        <div data-route-below className="mx-auto w-full max-w-5xl px-3 pt-1 sm:px-6">
          {route}
        </div>
      ) : null}

      {/* Pendant le travail, la mascotte « travaille à côté » sans bouger ; les écrans de fin rendus ici
          (Moment fierté, Arrivée, fin de leçon) annoncent eux-mêmes `moment`.
          Le bas de page laisse sa place à la télécommande fixe, à sa hauteur mesurée plus une marge (13 rem avant la mesure : la
          grille de téléphone) ; sans elle (temps 2 et 3 d'une leçon, fin de mission, Permis PC), ce serait un grand vide. */}
      <main
        id="contenu"
        tabIndex={-1}
        className={cn(
          'mx-auto w-full max-w-3xl flex-1 px-4 pt-6 sm:px-6',
          remoteBarVisible ? 'pb-[calc(var(--focus-dock-h,13rem)_+_1.5rem)]' : 'pb-10',
          className
        )}
      >
        <StudyReading enabled={study}><MascotSceneProvider scene="focus">{children}</MascotSceneProvider></StudyReading>
      </main>

      {remoteBarVisible ? (
        // Marges latérales en pixels sur téléphone : en `rem`, elles grandissent avec le texte et mangent la largeur des libellés.
        <div ref={dockRef} data-barre="bas" className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-[10px] pb-[max(env(safe-area-inset-bottom),0.5rem)] sm:px-3">
          <div className="mx-auto max-w-4xl">
            <RemoteDock disabledKeys={disabledRemoteKeys} />
          </div>
        </div>
      ) : showRemote ? (
        <RemoteDock disabledKeys={disabledRemoteKeys} />
      ) : null}

      <BreatheSheet open={breathing} onClose={() => setBreathing(false)} />
      <AmbientSheet open={ambientOpen} onClose={() => setAmbientOpen(false)} />
    </div>
  );
}
