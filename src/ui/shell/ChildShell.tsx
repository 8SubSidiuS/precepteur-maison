'use client';

/**
 * Coquille de l'espace enfant : navigation stable (même place sur tous les écrans),
 * 7 destinations maximum, compagnon en repère, outils de calme toujours à portée.
 * Desktop/portable : rail vertical à gauche. Petit écran : barre en bas.
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, Eye, Headphones, Lock, Users } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { forgetSessionChoice } from '@/stores/profiles';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { Companion, IconButton } from '@/ui/kit';
import { preloadAudioManifest } from '@/ui/lib/audioClips';
import { startAudioPrecache } from '@/ui/lib/audioPrecache';
import { OfflineBadge } from '@/ui/pwa/OfflineBadge';
import { PIKO_HREF } from '@/ui/piko/PikoDoor';
import { PICTOS } from '@/ui/pictos';
import { useUnivers } from '@/ui/univers';
import { AmbientSheet, ambientButtonLabel, BreatheSheet } from './CalmTools';
import { useChromeInsets } from './chromeInsets';
import { SkipLink } from './SkipLink';
import { sectionMark } from './SectionMark';
import { FinderButton } from './ChildFinder';
import { useActiveNavigation } from './useActiveNavigation';
import { PageIndex } from './PageIndex';
import { MobilePageMenu } from './MobilePageMenu';

interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  hideForYoung?: boolean;
  inMoreMenu?: boolean;
}

export const CHILD_NAV: NavItem[] = [
  { href: '/', label: 'Accueil' },
  { href: '/missions', label: 'Devoirs' },
  { href: '/lecons', label: 'Leçons' },
  { href: '/outils', label: 'Outils' },
  { href: PIKO_HREF, label: 'Mon jeu', inMoreMenu: true },
  { href: '/dojo', label: 'Permis PC', inMoreMenu: true },
  { href: '/hors-piste', label: 'Loisirs', inMoreMenu: true },
  { href: '/moi', label: 'Mon espace', inMoreMenu: true },
].map(item => ({ ...item, icon: sectionMark(item.href) }));

function isActive(pathname: string, href: string) {
  if (href === '/hors-piste' && pathname === PIKO_HREF) return false;
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

/* ---------- Infobulle visible au survol ET au focus clavier ---------- */

type TipSide = 'right' | 'bottom';

interface TipState {
  label: string;
  side: TipSide;
  top: number;
  left: number;
}

/** Vrai quand le focus vient du clavier (pas d'un clic) ; en cas de doute, on montre l'infobulle. */
function isKeyboardFocus(element: HTMLElement): boolean {
  try {
    return element.matches(':focus-visible');
  } catch {
    return true;
  }
}

/**
 * Les icônes seules (palier Pilote, outils du rail) gardent un nom pour les lecteurs d'écran ET une infobulle
 * visible. Le `title` natif n'apparaît qu'à la souris, et le rail défile : l'infobulle est donc dessinée à part,
 * hors du rail (sinon son cadre qui défile la couperait). Échap la ferme ; elle se ferme aussi au défilement.
 */
function useTip() {
  const [tip, setTip] = useState<TipState | null>(null);

  const show = useCallback((element: HTMLElement, label: string, side: TipSide) => {
    const box = element.getBoundingClientRect();
    setTip(
      side === 'right'
        ? { label, side, top: box.top + box.height / 2, left: box.right + 10 }
        : { label, side, top: box.bottom + 8, left: box.left + box.width / 2 }
    );
  }, []);
  const hide = useCallback(() => setTip(null), []);

  useEffect(() => {
    if (!tip) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTip(null);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', hide, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', hide, true);
    };
  }, [tip, hide]);

  /** À étaler sur l'élément qui porte l'infobulle. */
  const bind = (label: string, side: TipSide = 'right') => ({
    onPointerEnter: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'touch') show(event.currentTarget, label, side);
    },
    onPointerLeave: hide,
    onFocus: (event: FocusEvent<HTMLElement>) => {
      if (isKeyboardFocus(event.currentTarget)) show(event.currentTarget, label, side);
    },
    onBlur: hide,
  });

  const bubble =
    tip && typeof document !== 'undefined'
      ? createPortal(
          <span
            role="tooltip"
            data-rail-tip=""
            className={cn(
              'pointer-events-none fixed z-50 max-w-[16rem] rounded-btn bg-ink px-3 py-1.5 text-[0.85rem] font-medium leading-snug text-bg shadow-lift',
              tip.side === 'right' ? '-translate-y-1/2' : '-translate-x-1/2'
            )}
            style={{ top: tip.top, left: tip.left }}
          >
            {tip.label}
          </span>,
          document.body
        )
      : null;

  return { bind, bubble };
}

export function ChildShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { band, navLabels } = useAgeUi();
  const companion = useProfileStore((s) => s.companion);
  const childName = useProfileStore(s => s.childName);
  const ambient = useProfileStore((s) => s.ambient);
  const univers = useUnivers();
  const play = useUiSound();
  const [breathing, setBreathing] = useState(false);
  const [ambientOpen, setAmbientOpen] = useState(false);
  const rail = useActiveNavigation(pathname);
  const longPage = [
    '/', '/moi', '/moi/exploits', '/moi/confort', '/moi/compagnon',
    '/hors-piste/detective', '/hors-piste/studio/microbit', '/hors-piste/studio/programmer',
    '/lecons', '/missions', '/dojo', '/moi/parents', '/moi/carnet', '/moi/projets',
    '/hors-piste', '/hors-piste/studio', '/hors-piste/studio/coder',
    '/hors-piste/studio/piko', '/hors-piste/studio/projets',
  ].includes(pathname);
  const items = CHILD_NAV.filter((item) => !(band === 'explorateur' && item.hideForYoung));
  const { bind, bubble } = useTip();
  // Sous 1024 px, l'en-tête collé et la barre du bas recouvrent le bord de la fenêtre : le focus clavier ne doit pas s'y cacher.
  const headerRef = useRef<HTMLElement>(null);
  const bottomNavRef = useRef<HTMLElement>(null);
  useChromeInsets(headerRef, bottomNavRef);
  // Voix enregistrées : le manifeste se rafraîchit dès que la coque est là (avant le premier écran qui parle),
  // puis, au repos et en ligne seulement, les fichiers vont dans le cache du worker pour le hors-ligne.
  useEffect(() => {
    void preloadAudioManifest();
    return startAudioPrecache();
  }, []);
  // Plusieurs enfants sur l'appareil : retour discret au « Qui travaille ce soir ? ».
  const sharedDevice = useFamilyStore((s) => s.profiles.length > 1);
  const switchChild =
    sharedDevice ? (
      <IconButton
        label="Changer d’enfant"
        data-caption="Changer"
        icon={<Users />}
        onClick={() => forgetSessionChoice()}
        {...bind('Changer d’enfant')}
        title={undefined}
      />
    ) : null;

  return (
    <div data-room={pathname.split('/')[1] || 'base'} data-labels={navLabels || undefined}
      data-place={pathname.split('/').slice(1, 3).join('/')}
      className="child-shell relative z-[1] min-h-dvh lg:pl-[6.5rem]">
      <SkipLink />
      {/* Rail latéral (≥ lg). Le compagnon et les outils restent en place ; seule la liste des pages défile
          quand l'écran est bas ou le texte agrandi (ombres en haut et en bas). Ainsi l'œil (ce que voient les
          parents) et le cadenas (Espace Parents) restent toujours atteignables. */}
      <aside className="child-rail nav-sans-menu fixed inset-y-0 left-0 z-30 hidden w-[6.5rem] flex-col items-center border-r border-line/60 bg-surface py-4 lg:flex">
        <div className="rail-head">
          <Link href="/" aria-label="Accueil" className="rail-brand press mb-2 shrink-0 rounded-full" onClick={() => play('tap')}>
            {companion.visible ? (
              <Companion mood="calme" size={54} univers={univers.id} />
            ) : (
              <span className="flex size-12 items-center justify-center rounded-2xl bg-accent font-display text-xl text-on-accent">P</span>
            )}
            <span className="rail-title" aria-hidden="true">Précepteur</span>
          </Link>
          <FinderButton key={'finder-' + pathname} />
        </div>
        <nav
          ref={rail}
          aria-label="Navigation principale"
          className="scroll-hint flex min-h-0 w-full flex-1 flex-col items-center gap-1.5 overflow-y-auto overflow-x-hidden px-1"
        >
          {items.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                onClick={() => play('tap')}
                // Palier Pilote : l'icône est seule, le nom passe en infobulle (survol et clavier).
                {...(navLabels ? {} : bind(item.label))}
                className={cn(
                  'press tap flex w-[5.2rem] shrink-0 flex-col items-center justify-center gap-1 rounded-btn px-1 py-1.5 text-center transition-colors',
                  active ? 'bg-accent-soft text-ink' : 'text-ink-soft hover:bg-ink/5 hover:text-ink'
                )}
              >
                <span className={cn('[&>svg]:size-6', active && 'text-accent-deep dark:text-accent')}>{item.icon}</span>
                {navLabels ? <span className="text-[0.72rem] font-semibold leading-tight">{item.label}</span> : <span className="sr-only">{item.label}</span>}
              </Link>
            );
          })}
        </nav>
        {longPage && <PageIndex key={pathname}/>}
        <div className="rail-actions grid shrink-0 grid-cols-2 place-items-center gap-0.5 pt-2">
          <IconButton
            label="Respire avec moi"
            data-caption="Respirer"
            icon={PICTOS.respiration}
            onClick={() => setBreathing(true)}
            {...bind('Respire avec moi')}
            title={undefined}
          />
          <IconButton
            label={ambientButtonLabel(ambient)}
            data-caption="Sons"
            icon={<Headphones />}
            active={ambient !== 'off'}
            onClick={() => setAmbientOpen(true)}
            {...bind('Sons et voix')}
            title={undefined}
          />
          {switchChild}
          {/* Indicateur permanent de suivi parental (transparence, ICO standard 11). */}
          <Link
            href="/moi/parents"
            aria-label="Ce que voient tes parents"
            data-caption="Suivi"
            {...bind('Ce que voient tes parents')}
            className="press tap inline-flex items-center justify-center rounded-full text-ink-faint hover:bg-ink/5 hover:text-ink"
          >
            <Eye className="size-4" />
          </Link>
          <Link
            href="/parents"
            aria-label="Espace Parents"
            data-caption="Parents"
            {...bind('Espace Parents')}
            className="press tap inline-flex items-center justify-center rounded-full text-ink-faint hover:bg-ink/5 hover:text-ink"
          >
            <Lock className="size-4" />
          </Link>
        </div>
      </aside>
      {bubble}

      {/* Barre supérieure compacte (< lg) */}
      <header ref={headerRef} data-shared={sharedDevice || undefined} data-barre="haut" className="nav-sans-menu sticky top-0 z-30 flex flex-wrap items-center justify-between gap-x-2 border-b border-line/60 bg-bg/85 px-[10px] py-2 backdrop-blur sm:px-4 lg:hidden">
        {sharedDevice ? (
          <button type="button" onClick={forgetSessionChoice} aria-label="Changer d’enfant" aria-describedby="profil-en-cours"
            className="press tap inline-flex min-w-[var(--target)] max-w-full flex-initial items-center gap-1 rounded-btn px-1 font-semibold text-ink hover:bg-accent-soft">
            {companion.visible && <span className="hidden shrink-0 min-[23rem]:inline-flex">
              <Companion mood="calme" size={32} univers={univers.id} />
            </span>}
            <span id="profil-en-cours" className="min-w-0 text-left [overflow-wrap:anywhere]">{childName.trim() || 'Mon profil'}</span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-ink-soft" />
          </button>
        ) : (
          <Link href="/" className="press tap flex min-w-0 items-center gap-2 rounded-btn" aria-label="Précepteur, accueil">
            {companion.visible ? <Companion mood="calme" size={40} univers={univers.id} /> : null}
            <span className={cn('truncate font-display text-[1.1rem] text-ink', companion.visible && 'max-sm:hidden')}>
              Précepteur
            </span>
          </Link>
        )}
        <MobilePageMenu variant="landscape" title="Menu des rubriques" destinations={items}
          currentHref={items.find(item => isActive(pathname, item.href))?.href} />
        <FinderButton key={'finder-' + pathname} />
        {longPage && <PageIndex key={pathname}/>}
        <div className="mobile-tools ml-auto flex shrink-0 items-center">
          <IconButton data-caption="Respirer" label="Respire avec moi" icon={PICTOS.respiration} onClick={() => setBreathing(true)} />
          <IconButton
            label={ambientButtonLabel(ambient)}
            data-caption="Sons"
            icon={<Headphones />}
            active={ambient !== 'off'}
            onClick={() => setAmbientOpen(true)}
          />
          <Link href="/moi/parents" data-caption="Suivi" aria-label="Ce que voient tes parents" className="press tap inline-flex items-center justify-center rounded-full text-ink-faint">
            <Eye className="size-4" />
          </Link>
          <Link href="/parents" data-caption="Parents" aria-label="Espace Parents" className="press tap inline-flex items-center justify-center rounded-full text-ink-faint">
            <Lock className="size-4" />
          </Link>
        </div>
      </header>

      <main id="contenu" tabIndex={-1} className="relative mx-auto w-full max-w-6xl px-4 pb-[max(7rem,var(--chrome-bottom,0px))] pt-5 sm:px-6 lg:px-10 lg:pb-12 lg:pt-7">
        <OfflineBadge />
        {children}
      </main>

      {/* Barre de navigation basse (< lg) */}
      <nav
        ref={bottomNavRef}
        aria-label="Navigation principale"
        data-barre="bas"
        className="nav-sans-menu fixed inset-x-0 bottom-0 z-30 flex flex-wrap justify-around border-t border-line/60 bg-surface/95 px-1 pb-[max(env(safe-area-inset-bottom),0.4rem)] pt-1.5 backdrop-blur lg:hidden"
      >
        {items.map((item) => (
          <Link key={item.href} href={item.href} aria-current={isActive(pathname, item.href) ? 'page' : undefined}
            className={cn('press child-nav-item flex', item.inMoreMenu && 'max-sm:hidden')}>
            <span className="child-nav-icon" aria-hidden="true">{item.icon}</span>
            <span>{item.label}</span>
          </Link>
        ))}
        <MobilePageMenu title="Plus de rubriques" variant="child" destinations={items.filter(item => item.inMoreMenu)}
          currentHref={items.find(item => isActive(pathname, item.href))?.href} />
      </nav>

      <BreatheSheet open={breathing} onClose={() => setBreathing(false)} />
      <AmbientSheet open={ambientOpen} onClose={() => setAmbientOpen(false)} />
    </div>
  );
}
