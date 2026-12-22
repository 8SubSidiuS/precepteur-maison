'use client';
import { ProfileCleanupNotice } from '@/ui/backup/ProfileCleanupNotice';

/**
 * Espace Parents : point de vue adulte, sobre, informatif. Protégé par un code à 4 chiffres
 * (stocké seulement sur cet appareil, commun à tous les enfants). Verrouillage automatique après
 * 20 min d'inactivité, et dès que l'espace de l'enfant s'affiche (voir `@/ui/lib/parentLock`). Avec plusieurs
 * enfants, l'en-tête indique et change l'enfant suivi.
 */

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { fetchFamilyMe } from '@/ui/famille/client';
import {
  BookOpenCheck,
  BookOpenText,
  CalendarClock,
  ChevronDown,
  ClipboardList,
  FileCheck2,
  FlaskConical,
  LayoutDashboard,
  Lock,
  NotebookPen,
  Plug,
  Settings,
  ArrowLeft,
  UserPlus,
} from 'lucide-react';
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { activateProfile, forgetSessionChoice, useChildProfiles } from '@/stores/profiles';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useStoresHydrated } from '@/ui/lib/hydration';
import { cn } from '@/ui/cn';
import { Button, ButtonLink, Card, Companion } from '@/ui/kit';
import { CalmSplash } from './ChildGate';
import { ParentCodeCreation, PinPad } from './ParentPin';
import { useActiveNavigation } from './useActiveNavigation';
import { PageIndex } from './PageIndex';
import { ReturnLink } from './ReturnLink';
import { SkipLink } from './SkipLink';
import { ParentLookup } from '@/ui/parents/ParentLookup';
import { MobilePageMenu } from './MobilePageMenu';
import { useChromeInsets } from './chromeInsets';
import { de } from '@/ui/text';
import { RENCONTRE_DUREE, RENCONTRE_PARENT_DUREE } from '@/ui/bienvenue/duree';
import { useFocusSafetyNet } from '@/ui/lib/focusSafety';
import { judgeParentCode, remainingWaitMs } from '@/ui/lib/parentAttempts';
import {
  PARENT_LOCK_KEY,
  forgetParentUnlock,
  markParentActive,
  readParentActivitySession,
  type ParentActivitySession,
} from '@/ui/lib/parentLock';

/**
 * `label` : le nom complet (barre latérale d'ordinateur, raccourcis de la vue d'ensemble).
 * `short` : la rubrique actuelle dans la barre compacte du téléphone.
 */
export const PARENT_NAV = [
  { href: '/parents', label: 'Vue d’ensemble', short: 'Ensemble', icon: <LayoutDashboard /> },
  { href: '/parents/devoirs', label: 'Devoirs à préparer', short: 'Devoirs', icon: <ClipboardList /> },
  { href: '/parents/controles', label: 'Contrôles à venir', short: 'Contrôles', icon: <CalendarClock /> },
  { href: '/parents/journal', label: 'Journal de découvertes', short: 'Journal', icon: <NotebookPen /> },
  // Une copie corrigée, et non un livre : « Cours et devoirs à relire » et « Copies corrigées » avaient la même icône.
  { href: '/parents/copies', label: 'Copies corrigées', short: 'Copies', icon: <FileCheck2 /> },
  { href: '/parents/labo', label: 'Laboratoire', short: 'Labo', icon: <FlaskConical /> },
  { href: '/parents/guide', label: 'Guide des parents', short: 'Guide', icon: <BookOpenText /> },
  { href: '/parents/reglages', label: 'Réglages', short: 'Réglages', icon: <Settings /> },
];

// `press` : au doigt (iPad en paysage), le lien s'enfonce et se teinte dès l'appui ; `hover:` ne s'applique qu'à une souris.
const NAV_LINK =
  'press flex min-h-11 min-w-0 items-center gap-3 rounded-btn px-3 text-left text-[0.92rem] font-medium leading-tight [&>svg]:size-[1.15rem]';

export function ParentGate({ children, shared = false }: { children: ReactNode; shared?: boolean }) {
  const pathname = usePathname();
  const agentRoute = shared || /^(?:\/parents\/(?:a-valider|reglages\/agent|famille|rappels)|\/oauth\/authorize)(?:\/|$)/.test(pathname);
  // Le laboratoire de délégation fictif (essai réservé à l'adulte) ne dépend d'aucune donnée d'enfant : il s'ouvre sans enfant
  // inscrit, mais seulement à cette adresse exacte, et toujours derrière le code parent et le verrouillage d'inactivité.
  const fictionalLab = pathname === '/parents/labo/delegation';
  const hydrated = useStoresHydrated();
  const parentPin = useFamilyStore((s) => s.parentPin);
  const setParentPin = useFamilyStore((s) => s.setParentPin);
  const hasProfiles = useFamilyStore((s) => s.profiles.length > 0);
  // Aucun profil suivi, ou un identifiant qui ne désigne aucun profil de la liste (un registre reconstruit) : dans les deux cas, rien n'est suivi.
  const followsNobody = useFamilyStore((s) => s.activeProfileId === null || !s.profiles.some((p) => p.id === s.activeProfileId));
  const firstProfileId = useFamilyStore((s) => (s.profiles.find((p) => !p.demo) ?? s.profiles[0])?.id ?? null);
  // `null` : l'ouverture gardée n'a pas encore été relue. On n'affiche alors ni le pavé ni la page : un parent dont
  // l'espace est encore ouvert ne doit pas voir passer le pavé du code le temps d'un rechargement.
  const [unlocked, setUnlocked] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Trop de codes faux de suite : l'instant jusqu'où le pavé attend (gardé dans le stockage, donc encore là après un rechargement).
  const [waitUntil, setWaitUntil] = useState<number | null>(null);
  const parentSession = useRef<ParentActivitySession | null>(null);

  useEffect(() => {
    if (!hydrated) return;
    // Récent (moins de 20 minutes) ET postérieur au dernier affichage de l'espace de l'enfant, dans cet onglet ou un autre.
    parentSession.current = readParentActivitySession();
    setUnlocked(parentSession.current !== null);
    const wait = remainingWaitMs();
    setWaitUntil(wait > 0 ? Date.now() + wait : null);
  }, [hydrated]);

  useEffect(() => {
    if (!unlocked) return;
    const watchedSession = parentSession.current;
    // Plus de 20 minutes sans geste : l'espace se referme sur-le-champ. Un ordinateur en veille, ou un onglet resté en
    // arrière-plan, ne reprend pas ses minuteurs tout de suite : sans cette vérification à chaque geste et au retour sur
    // la page, un premier clic dans l'espace oublié le garderait ouvert au lieu de demander le code.
    // Même chose quand l'espace de l'enfant s'est affiché depuis : dans un autre onglet de l'appareil (événement `storage`, ou, pour un
    // onglet endormi qui n'en a reçu aucun, la vérification au réveil et à chaque geste), `parentLockedAt()` est alors plus récent
    // que le dernier geste du parent ici. La durée est ancrée dans la session, pas dans ce marqueur d’ordre.
    const lockIfExpired = (): boolean => {
      if (watchedSession?.isCurrent()) return false;
      if (watchedSession) forgetParentUnlock(watchedSession);
      setUnlocked(false);
      return true;
    };
    const touch = () => {
      if (lockIfExpired()) return;
      if (!watchedSession?.touch()) { if (watchedSession) forgetParentUnlock(watchedSession); setUnlocked(false); }
    };
    // Lire, défiler, faire glisser un doigt : c'est de l'activité. Seuls le clic et le clavier comptaient, et un parent qui lit
    // une longue page (le journal, un cours à relire) retrouvait le pavé au bout de 20 minutes de lecture. Ces gestes se répètent
    // à chaque pixel : on ne les traite qu'une fois par seconde.
    let lastContinuous = Number.NEGATIVE_INFINITY;
    const touchContinuous = () => {
      if (lockIfExpired()) return;
      const stamp = performance.now();
      if (stamp - lastContinuous < 1000) return;
      lastContinuous = stamp;
      touch();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') lockIfExpired();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === PARENT_LOCK_KEY) lockIfExpired();
    };
    const id = window.setInterval(lockIfExpired, 30_000);
    window.addEventListener('pointerdown', touch);
    window.addEventListener('keydown', touch);
    window.addEventListener('wheel', touchContinuous, { passive: true });
    window.addEventListener('touchstart', touch, { passive: true });
    window.addEventListener('touchmove', touchContinuous, { passive: true });
    // `scroll` ne remonte pas : seule la capture l'attrape, d'où qu'il vienne (la page, un tableau, une liste défilante).
    window.addEventListener('scroll', touchContinuous, { passive: true, capture: true });
    window.addEventListener('focus', onVisible);
    window.addEventListener('pageshow', lockIfExpired);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
      window.removeEventListener('wheel', touchContinuous);
      window.removeEventListener('touchstart', touch);
      window.removeEventListener('touchmove', touchContinuous);
      window.removeEventListener('scroll', touchContinuous, { capture: true });
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('pageshow', lockIfExpired);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
      watchedSession?.release();
    };
  }, [unlocked]);

  // Une adresse avec ancre (« …/reglages#sauvegarde », lien de l'écran d'erreur de l'enfant) arrive d'abord sur l'écran d'attente
  // ou sur le pavé : la section n'existe pas encore quand le navigateur la cherche, et la page s'ouvrait en haut. Une fois
  // l'espace ouvert, on va à la section demandée, une seule fois par chargement de la page.
  const anchorDone = useRef(false);
  useEffect(() => {
    if (!unlocked || anchorDone.current) return;
    const hash = window.location.hash;
    let id = '';
    try {
      id = decodeURIComponent(hash.slice(1));
    } catch {
      return;
    }
    if (!id) return;
    const frame = window.requestAnimationFrame(() => {
      anchorDone.current = true;
      // Un geste dans le contenu a priorité sur une ancienne destination encore en attente.
      const content = document.getElementById('contenu');
      const active = document.activeElement;
      if (window.location.hash !== hash || (active !== content && content?.contains(active))) return;
      const target = document.getElementById(id);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [unlocked]);

  // Le code vient d'être saisi : le pavé (et la touche qui avait le focus) disparaît, l'espace s'ouvre. Le focus va au contenu,
  // comme pour une nouvelle page, au lieu de tomber sur la page. (Un espace déjà ouvert, relu au chargement, n'y touche pas.)
  const focusContentAfterUnlock = useRef(false);
  useEffect(() => {
    if (!unlocked || !focusContentAfterUnlock.current) return;
    focusContentAfterUnlock.current = false;
    const active = document.activeElement;
    if (!active || active === document.body) document.getElementById('contenu')?.focus({ preventScroll: true });
  }, [unlocked]);

  // Des profils mais aucun suivi (un profil supprimé dans un autre onglet, un registre reconstruit) : les pages se lisaient sur des stores
  // vides, le sélecteur affichait « Suivi de » le premier enfant sans l'être, et les réglages ou devoirs ajoutés n'étaient écrits nulle part.
  // L'espace de l'enfant le répare déjà (`ChildGate`) ; ici, le premier profil est suivi, et « Qui travaille ce soir ? » reste à demander.
  useEffect(() => {
    if (!hydrated || !unlocked || !followsNobody || !firstProfileId) return;
    activateProfile(firstProfileId);
    forgetSessionChoice();
  }, [hydrated, unlocked, followsNobody, firstProfileId]);

  // Un code faux de plus. Cinq de suite, et le pavé attend (30 s, doublées à chaque nouveau code faux, 5 min au plus) : un enfant qui
  // devine n'a plus qu'un essai toutes les quelques minutes. L'attente est dite par le pavé lui-même (`waitUntil`).
  const judgeCode = (pin: string) => {
    // Une attente posée par un autre onglet de l'appareil (le compte est partagé) : ce pavé-ci ne la connaissait pas. Il l'affiche au
    // lieu de laisser le code tapé sans aucune réponse (`judgeParentCode` la rend avant de juger le code).
    const verdict = judgeParentCode(pin, parentPin);
    if (verdict.kind === 'wait') {
      setError(null);
      setWaitUntil(Date.now() + verdict.waitMs);
      return;
    }
    if (verdict.kind === 'accepted') {
      setWaitUntil(null);
      unlock();
      return;
    }
    setError('Code incorrect.');
  };

  const unlock = () => {
    focusContentAfterUnlock.current = true;
    markParentActive();
    parentSession.current = readParentActivitySession();
    setError(null);
    setUnlocked(parentSession.current !== null);
  };

  if (!hydrated || unlocked === null) return <CalmSplash />;

  if (!parentPin) {
    return (
      <ParentCodeCreation
        onCreated={(pin) => {
          setParentPin(pin);
          unlock();
        }}
      />
    );
  }

  if (!unlocked) {
    return (
      <PinPad
        title="Espace Parents"
        lead="Saisissez votre code à 4 chiffres."
        error={error}
        waitUntil={waitUntil}
        onComplete={judgeCode}
      />
    );
  }

  // Le guide est aussi utile avant d’inscrire un premier enfant. Il reste derrière le code parent.
  if (!hasProfiles && !agentRoute && !fictionalLab && pathname !== '/parents/guide') return <NoChildYet />;

  // Le point famille concerne potentiellement plusieurs enfants, indépendamment du sélecteur local.
  const familyPoint = pathname === '/parents/rappels';
  if (shared || familyPoint) return <div className="mx-auto min-h-dvh max-w-5xl space-y-6 px-4 py-6 sm:px-6">
    <SkipLink />
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
      <p className="font-display text-xl">Précepteur · Espace Parents{familyPoint ? '' : ' partagé'}</p>
      <Button variant="ghost" icon={<Lock />} onClick={() => { forgetParentUnlock(); setUnlocked(false); }}>Verrouiller</Button>
    </header>
    <main id="contenu" tabIndex={-1}>
      {familyPoint ? null : pathname === '/devoirs-famille' ? <ReturnLink href="/devoirs-famille">Devoirs de ma famille</ReturnLink> : <ReturnLink href="/?base=1">Espace enfant</ReturnLink>}
      {children}
    </main>
  </div>;

  return (
    <ParentShell
      onLock={() => {
        forgetParentUnlock();
        setUnlocked(false);
      }}
    >
      {children}
    </ParentShell>
  );
}

/** Appareil sans aucun profil : l'Espace Parents n'a encore rien à montrer. */
function NoChildYet() {
  // Le dernier profil vient d'être retiré (« Retirer la démonstration » quand elle était seule) : la page de réglages est remplacée
  // par celle-ci, et le focus va à son titre au lieu de tomber sur la page. C'est aussi la seule page de l'espace à tenir lieu de
  // repère « main » (elle n'en avait pas).
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);
  return (
    <main id="contenu" className="flex min-h-dvh items-center justify-center bg-bg px-4">
      <Card tone="raised" className="w-full max-w-md space-y-4 p-7 text-center">
        <Companion mood="calme" size={64} title="Précepteur" className="mx-auto" />
        <h1 ref={title} tabIndex={-1} className="text-[1.5rem] text-ink">
          Aucun enfant inscrit sur cet appareil
        </h1>
        <ReturnLink href="/?base=1">Espace enfant</ReturnLink>
        <ProfileCleanupNotice />
        <ButtonLink href="/parents/guide" variant="secondary" icon={<BookOpenText />}>
          Guide des parents
        </ButtonLink>
        <p className="text-[0.95rem] text-ink-soft">
          Commencez par les premiers réglages : {RENCONTRE_PARENT_DUREE} pour vous, puis {RENCONTRE_DUREE} avec votre enfant.
        </p>
        <ButtonLink href="/bienvenue" variant="primary" icon={<UserPlus />}>
          Inscrire un enfant
        </ButtonLink>
      </Card>
    </main>
  );
}

/** Enfant suivi : affiché seul, ou choisi dans une liste quand plusieurs enfants partagent l'appareil. */
function FollowedChild() {
  const pathname = usePathname();
  const id = useId();
  const profiles = useChildProfiles();
  const active = profiles.find((p) => p.active);
  const name = active?.childName || 'votre enfant';
  if (profiles.length === 0) return <p className="font-display text-[1.25rem] text-ink">{pathname === '/parents/labo/delegation' ? 'Laboratoire fictif · aucun profil enfant' : 'Gestion de la famille'}</p>;
  if (profiles.length < 2) {
    // `break-words` : un prénom long d'un seul tenant (jusqu'à 24 lettres) passe à la ligne au lieu d'élargir toute la page (320 px, texte à 125 %).
    return <p className="break-words font-display text-[1.25rem] text-ink">Suivi {de(name)}</p>;
  }
  return (
    <div className="followed-child">
      <label htmlFor={id} className="sr-only">
        Enfant suivi
      </label>
      {/* La valeur native d’un select ne passe pas à la ligne. Conserver
          le sélecteur système et montrer le nom entier, y compris en gros texte. */}
      <span className="followed-name tap" aria-hidden="true">
        <span>Suivi {de(active?.childName || 'un nouveau profil')}{active?.demo ? ' (démo)' : ''}</span>
        <ChevronDown size={18} />
      </span>
      <select
        id={id}
        value={active?.id ?? ''}
        onChange={(event) => {
          activateProfile(event.target.value);
          // Suivre un enfant ici n'est pas choisir qui travaille : l'espace de l'enfant redemande « Qui travaille ce soir ? » (sinon
          // l'enfant suivant reprenait l'appareil dans le profil suivi, et ses séances s'écrivaient chez l'autre).
          forgetSessionChoice();
        }}
        className="tap w-full cursor-pointer rounded-btn border border-line bg-raised px-3 font-display text-[1.1rem] text-ink focus:border-accent focus:outline-none"
      >
        {profiles.map((p) => (
          <option key={p.id} value={p.id}>
            Suivi {de(p.childName || 'un nouveau profil')}
            {p.demo ? ' (démo)' : ''}
          </option>
        ))}
      </select>
    </div>
  );
}

function ParentShell({ children, onLock }: { children: ReactNode; onLock: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sharedAccount, setSharedAccount] = useState(false);
  useEffect(() => {
    // Consent has its own account-bound authorization; do not add unrelated requests to that flow.
    if (pathname === '/oauth/authorize') return;
    let active = true;
    void fetchFamilyMe().then(me => { if (active) {
      setSharedAccount(me?.sharing === true);
    } });
    return () => { active = false; };
  }, [pathname, router]);
  const navigation = sharedAccount ? [
    { href: '/famille', label: 'Espace Parents partagé', short: 'Famille', icon: <UserPlus /> },
    ...PARENT_NAV,
  ] : PARENT_NAV;
  // Ces pages sont aussi accessibles par un lien partagé hors de leur rubrique.
  const sectionPath = pathname === '/parents/famille' ? '/parents/reglages'
    : pathname === '/oauth/authorize' ? '/parents/reglages/agent'
    : pathname === '/parents/relire-selection' ? '/parents' : pathname;
  const sections = navigation.filter(item => item.href.startsWith('/parents'));
  const returnSection = sections.filter(item => sectionPath === pathname
    ? pathname.startsWith(item.href + '/') : item.href === sectionPath)
    .sort((a, b) => b.href.length - a.href.length)[0];
  const pageHasReturn = ['/parents/devoirs/preparer', '/parents/labo/delegation', '/parents/reglages/atelier-codex'].includes(pathname);
  const activeHref = navigation
    .filter(({ href }) => sectionPath === href || (href !== '/parents' && sectionPath.startsWith(`${href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const rail = useActiveNavigation(activeHref);
  const childName = useProfileStore((s) => s.childName) || 'votre enfant';
  const activeId = useFamilyStore((s) => s.activeProfileId);
  const mobileNav = useRef<HTMLDivElement>(null);
  const noBottomBar = useRef<HTMLElement>(null);
  useChromeInsets(mobileNav, noBottomBar);
  const lookup = (close: () => void, links?: ReactNode) =>
    <ParentLookup pages={navigation} close={close}>{links}</ParentLookup>;
  const childSpace = { href: '/?base=1', label: `Espace ${de(childName)}`, icon: <ArrowLeft /> };
  // Le bouton qu'on vient d'activer disparaît ou devient inactif : le focus va au titre de sa section, pas à la page.
  const mainRef = useRef<HTMLElement>(null);
  useFocusSafetyNet(mainRef);
  // Suivre un autre enfant remonte toute la page (clé de `Fragment`) : sa zone d'état serait perdue avec elle. Celle-ci reste, et dit qui
  // est suivi maintenant (le focus tombe sur le repère « main » sans autre indication).
  const followed = useRef(activeId);
  const [switched, setSwitched] = useState(false);
  useEffect(() => {
    if (followed.current === activeId) return;
    followed.current = activeId;
    setSwitched(true);
    // L'annonce dit un changement : elle s'efface (renommer l'enfant ensuite ne doit pas la redire).
    const timer = window.setTimeout(() => setSwitched(false), 5000);
    return () => window.clearTimeout(timer);
  }, [activeId]);
  const followedName = useProfileStore((s) => s.childName).trim();
  return (
    <div className="family-shell relative z-[1] min-h-dvh lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <SkipLink />
      {/* Fixe et pleine hauteur à partir de 1 024 px : sa liste mesure ~810 px, elle défile donc d'elle-même sur un écran moins haut
          (portable, iPad en paysage), sinon « Réglages » ou « Espace de … » dépassent de l'écran sans qu'on puisse les atteindre. */}
      <aside className="contents border-line/70 bg-surface lg:block lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:border-b-0 lg:border-r">
        {/* Texte agrandi sur téléphone : le bouton « Verrouiller » passe sous le prénom au lieu de le réduire à « Suivi d… ». */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-surface px-5 py-4 lg:block">
          <div className="min-w-[10rem] flex-1">
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-ink-faint">Espace Parents</p>
            <FollowedChild />
          </div>
          <div className="flex flex-wrap gap-2 lg:mt-3">
            <Button size="sm" variant="ghost" icon={<Lock />} onClick={onLock}>
              Verrouiller
            </Button>
            <div className="hidden lg:block"><PageIndex key={pathname+activeId}/></div>
          </div>
        </div>
        <MobilePageMenu key={'search-' + activeId} title="Chercher dans l’Espace Parents" variant="finder"
          destinations={navigation} lookup={lookup} />
        <div ref={mobileNav} data-barre="haut" className="sticky top-0 z-30 border-y border-line/70 bg-surface px-3 lg:hidden">
          <div className="family-menu"><MobilePageMenu key={activeId} title="Espace Parents" variant="parent" lookup={lookup}
            destinations={[...navigation, childSpace]} currentHref={activeHref} />
          <PageIndex key={pathname+activeId}/></div>
        </div>
        <nav ref={rail} aria-label="Espace Parents" className="nav-sans-menu hidden gap-1 px-3 pb-3 lg:flex lg:flex-col">
          {navigation.map((item) => {
            const active = item.href === activeHref;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                aria-label={item.label}
                title={item.label}
                className={cn(NAV_LINK, active ? 'bg-accent-soft text-ink' : 'text-ink-soft hover:bg-ink/5 hover:text-ink')}
              >
                {item.icon}
                <span>{item.label}</span>
                <span className="short-destination" aria-hidden="true">{item.short}</span>
              </Link>
            );
          })}
          <Link href="/" className={cn(NAV_LINK, 'text-ink-soft hover:bg-ink/5 hover:text-ink lg:mt-6')}>
            <ArrowLeft />
            <span>{childSpace.label}</span>
          </Link>
        </nav>
      </aside>
      {/* `min-w-0` : la colonne peut rétrécir, les barres défilantes (sommaire d'ancres) défilent au lieu d'élargir la page.
          Remonté à chaque changement d'enfant : aucun brouillon de formulaire ne passe d'un profil à l'autre. */}
      <main
        ref={mainRef}
        id="contenu"
        tabIndex={-1}
        aria-label="Contenu de l’Espace Parents"
        className="mx-auto w-full min-w-0 max-w-5xl px-4 py-6 sm:px-8 lg:py-10"
      >
        <p role="status" aria-live="polite" className="sr-only">
          {switched && activeId && followedName ? `Vous suivez maintenant ${followedName}.` : ''}
        </p>
        <ProfileCleanupNotice />
        {pathname === '/parents' ? <ReturnLink href="/?base=1">Espace enfant</ReturnLink>
          : returnSection && !pageHasReturn ? <ReturnLink href={returnSection.href}>{returnSection.label}</ReturnLink> : null}
        <Fragment key={activeId ?? 'aucun'}>{children}</Fragment>
      </main>
    </div>
  );
}
