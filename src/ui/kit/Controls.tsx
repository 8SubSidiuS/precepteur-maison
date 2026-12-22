'use client';

import { AnimatePresence, motion, useIsPresent } from 'framer-motion';
import { X } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MutableRefObject,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import { cn } from '@/ui/cn';
import { useMotionTokens, useUiSound } from '@/ui/hooks';

/** Interrupteur accessible (role=switch). */
export function Toggle({
  checked,
  onChange,
  label,
  description,
  className,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  className?: string;
  /** Interrupteur grisé (par exemple parce qu'une condition manque) : à expliquer à côté. */
  disabled?: boolean;
}) {
  const play = useUiSound();
  const id = useId();
  const descriptionId = `${id}-description`;
  return (
    // L'interrupteur passe sous le libellé quand celui-ci aurait moins de 10 rem (320 px, texte agrandi : l'interrupteur grandit
    // avec le texte et ne laissait que 82 px au libellé, un mot par ligne).
    <div className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-2', className)}>
      <div className="min-w-0 flex-[1_1_10rem]">
        <label htmlFor={id} className="block cursor-pointer font-medium text-ink">
          {label}
        </label>
        {description ? (
          <p id={descriptionId} className="text-[0.85rem] text-ink-soft">
            {description}
          </p>
        ) : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        // L'explication sous le libellé est lue avec l'interrupteur : sans elle, « Soirée houleuse, interrupteur » ne dit pas ce qu'il change.
        aria-describedby={description ? descriptionId : undefined}
        disabled={disabled}
        onClick={() => {
          play('tap');
          onChange(!checked);
        }}
        className={cn(
          // La piste fait 32 px : un voile transparent (before:) porte la zone de toucher à 56 px sans changer le dessin (spec 08 : ≥ 44 px).
          'relative ml-auto h-8 w-14 shrink-0 cursor-pointer rounded-full border-2 transition-colors before:absolute before:-inset-x-1 before:-inset-y-3 before:content-[""]',
          'disabled:cursor-not-allowed disabled:opacity-50',
          checked ? 'border-accent bg-accent' : 'border-line bg-bg-deep'
        )}
      >
        <span
          className={cn(
            'absolute top-1/2 size-6 -translate-y-1/2 rounded-full bg-raised shadow-soft transition-[left] duration-200',
            checked ? 'left-[calc(100%-1.6rem)]' : 'left-0.5'
          )}
        />
      </button>
    </div>
  );
}

/**
 * Groupe radio au clavier (modèle ARIA) : l'indice du choix visé par la touche (flèches, Début, Fin), ou -1 si la touche n'en est pas une.
 * Partagé par `Segmented` et par les groupes écrits à la main (« Style de l'interface »).
 */
export function radioTargetIndex(key: string, index: number, count: number): number {
  if (count <= 0) return -1;
  const last = count - 1;
  if (key === 'ArrowRight' || key === 'ArrowDown') return index === last ? 0 : index + 1;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return index === 0 ? last : index - 1;
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  return -1;
}

/** Groupe de boutons radio individuels. Le clic clavier suit le même chemin
 * que le choix tactile et ne doit pas déclencher les raccourcis de la page. */
export function navigateRadios(event: ReactKeyboardEvent<HTMLElement>) {
  if (event.defaultPrevented || event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button[role="radio"]:enabled'));
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  if (index < 0) return;
  const next = radioTargetIndex(event.key, index, buttons.length);
  if (next < 0) return;
  event.preventDefault();
  event.stopPropagation();
  buttons[next].focus();
  if (buttons[next].getAttribute('aria-checked') !== 'true') buttons[next].click();
}

/** Choix exclusif en pastilles (2 à 5 options). */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: Array<{ value: T; label: ReactNode; icon?: ReactNode }>;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  const play = useUiSound();
  // Groupe radio au clavier (modèle ARIA) : les flèches et Début / Fin changent le choix et suivent le focus. La touche
  // est consommée, pour qu'un écran qui écoute aussi les flèches (le Lecteur avance d'une ligne) ne la reçoive pas.
  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.ctrlKey || event.metaKey || event.altKey || options.length === 0) return;
    const target = radioTargetIndex(event.key, index, options.length);
    if (target < 0) return;
    event.preventDefault();
    event.stopPropagation();
    const radios = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(':scope > [role="radio"]');
    radios?.[target]?.focus();
    if (options[target].value !== value) {
      play('tap');
      onChange(options[target].value);
    }
  };
  // Tabindex itinérant (modèle ARIA) : Tab entre dans le groupe sur le choix fait (le premier s'il n'y en a pas) et en sort au Tab
  // suivant ; les flèches font le tour. Sans cela, cinq choix voulaient cinq Tab, et le groupe ne se distinguait pas d'une rangée de boutons.
  const hasSelection = options.some((option) => option.value === value);
  return (
    <div role="radiogroup" data-options="" aria-label={label} className={cn('flex flex-wrap gap-2', className)}>
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (!hasSelection && index === 0) ? 0 : -1}
            onKeyDown={(event) => onKeyDown(event, index)}
            onClick={() => {
              play('tap');
              onChange(option.value);
            }}
            className={cn(
              // px-3 sur téléphone : avec px-4, un mot long (« Perpendiculaire ») dépassait de 8 px à 320 px, texte très grand ;
              // `max-w-full` + `break-words` : un mot encore plus long se coupe au lieu d'élargir la page.
              'press tap inline-flex max-w-full cursor-pointer items-center gap-2 break-words rounded-btn border-2 px-3 text-[0.92rem] font-medium transition-colors sm:px-4',
              selected
                ? 'border-accent bg-accent-soft text-ink'
                : 'border-line bg-raised text-ink-soft hover:border-ink-faint hover:text-ink'
            )}
          >
            {option.icon ? <span className="[&>svg]:size-[1.15em]">{option.icon}</span> : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** `useLayoutEffect` dans le navigateur ; côté serveur, un effet ordinaire (qui ne s'y exécute pas). */
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Filet de sécurité du focus : si l'élément qui avait le focus dans `root` disparaît (le bouton « Continuer »
 * d'une étape remplacé par l'étape suivante), le focus ne retombe pas sur la page : il va à `root`, qui doit
 * porter `tabIndex={-1}`. Un focus que l'écran a déjà placé ailleurs n'est jamais déplacé.
 */
export function useFocusRescue(root: RefObject<HTMLElement | null>, enabled = true) {
  useEffect(() => {
    const element = root.current;
    if (!enabled || !element || typeof MutationObserver === 'undefined') return;
    let last: Element | null = null;
    const onFocusIn = (event: FocusEvent) => {
      last = event.target as Element | null;
    };
    element.addEventListener('focusin', onFocusIn);
    const observer = new MutationObserver(() => {
      if (!last || last.isConnected) return;
      last = null;
      const active = document.activeElement;
      if (active && active !== document.body) return;
      if (element.isConnected) element.focus({ preventScroll: true });
    });
    observer.observe(element, { childList: true, subtree: true });
    return () => {
      element.removeEventListener('focusin', onFocusIn);
      observer.disconnect();
    };
  }, [root, enabled]);
}

/** Les barres de l’exercice et les parents animés peuvent recouvrir une feuille même en z-50.
 * La couche supérieure du navigateur conserve l’arbre DOM, les formulaires et les styles de lecture.
 * Sans prise en charge, on garde la superposition CSS habituelle. */
function raiseSheet(node: HTMLDivElement | null) {
  if (!node?.isConnected || !node.showPopover || node.matches(':popover-open')) return;
  node.popover = 'manual';
  node.showPopover();
}

/**
 * Retient l'élément qui avait le focus au moment où la feuille s'ouvre. Il doit passer AVANT le contenu de la
 * feuille dans l'arbre : à l'ouverture, un champ `autoFocus` du contenu prend le focus pendant la même mise à
 * jour, et les effets d'un composant s'exécutent après ceux de ses enfants. Les effets de ses frères, eux,
 * s'exécutent dans l'ordre : celui-ci voit encore le vrai « ouvreur ».
 */
function RememberOpener({ open, opener }: { open: boolean; opener: MutableRefObject<HTMLElement | null> }) {
  useBrowserLayoutEffect(() => {
    if (open) opener.current = document.activeElement as HTMLElement | null;
  }, [open, opener]);
  return null;
}

/** Ce qu'on atteint à la touche Tab (hors éléments retirés de l'ordre de tabulation par `tabIndex={-1}`). */
const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * Garde la touche Tab dans la feuille : depuis le dernier élément on revient au premier (et inversement avec Maj+Tab),
 * au lieu de partir dans la page qui reste visible derrière le fond assombri.
 */
function keepTabInside(event: ReactKeyboardEvent<HTMLElement>, panel: HTMLElement | null): void {
  if (event.key !== 'Tab' || !panel) return;
  // Un bouton masqué (formulaire, volet fermé, variante mobile) ne termine pas le cycle de Tab.
  const layout = panel.getClientRects().length > 0;
  const items = Array.from(panel.querySelectorAll<HTMLElement>(TABBABLE)).filter(item =>
    !item.matches('[tabindex="-1"]') && !item.closest('[inert], [hidden]') && (!layout || (item.getClientRects().length && getComputedStyle(item).visibility === 'visible'))
  );
  const active = document.activeElement;
  if (items.length === 0) {
    event.preventDefault();
    panel.focus();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const inside = Boolean(active && panel.contains(active));
  if (event.shiftKey) {
    // Depuis la feuille elle-même ou son premier élément, « en arrière » passe à la fin.
    if (!inside || active === panel || active === first) {
      event.preventDefault();
      last.focus();
    }
  } else if (!inside || active === last) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * Verrou de défilement de la page, partagé par les feuilles ouvertes en même temps : la première le pose, la dernière le lève. Sans lui,
 * la molette ou le doigt qui dépasse le bout de la feuille fait défiler la mission derrière le fond assombri. La barre de défilement qui
 * disparaît est remplacée par une marge de même largeur (la page ne saute pas de côté).
 */
let scrollLocks = 0;
let scrollBefore: { overflow: string; paddingRight: string } | null = null;

function lockPageScroll(): () => void {
  const root = document.documentElement;
  if (scrollLocks === 0) {
    scrollBefore = { overflow: root.style.overflow, paddingRight: root.style.paddingRight };
    const scrollbar = window.innerWidth - root.clientWidth;
    root.style.overflow = 'hidden';
    if (scrollbar > 0) root.style.paddingRight = `${scrollbar}px`;
  }
  scrollLocks += 1;
  return () => {
    scrollLocks -= 1;
    if (scrollLocks === 0 && scrollBefore) {
      root.style.overflow = scrollBefore.overflow;
      root.style.paddingRight = scrollBefore.paddingRight;
      scrollBefore = null;
    }
  };
}

/** Ce qui reste actif quand une feuille est ouverte : les zones d'annonce (le lecteur d'écran y entend la page) et ce qui n'est pas du contenu. */
const KEEPS_ACTIVE = 'script, style, template, link, noscript, next-route-announcer, [aria-live], [role="status"], [role="alert"]';

/**
 * Tout ce qui entoure la feuille devient inerte (`inert`) : ni focus, ni clic, ni lecteur d'écran derrière elle, comme le promet
 * `aria-modal`. On remonte de la feuille jusqu'à `<body>` en rendant inertes les frères de chaque ancêtre ; on rend ensuite exactement
 * ce qu'on a changé (un élément déjà inerte le reste).
 */
function makeBackgroundInert(overlay: HTMLElement): () => void {
  const changed: Element[] = [];
  for (let node: HTMLElement = overlay; node.parentElement; node = node.parentElement) {
    for (const sibling of Array.from(node.parentElement.children)) {
      if (sibling === node || sibling.hasAttribute('inert') || sibling.matches(KEEPS_ACTIVE)) continue;
      sibling.setAttribute('inert', '');
      changed.push(sibling);
    }
    if (node.parentElement === document.body) break;
  }
  return () => {
    for (const element of changed) element.removeAttribute('inert');
  };
}

/**
 * Le clavier virtuel recouvre le bas de l'écran sans changer la fenêtre de mise en page (iOS, et Chrome sur Android par défaut) : une
 * feuille ancrée en bas passait dessous. `visualViewport` dit la place réellement visible ; la feuille se relève d'autant et ne dépasse
 * pas la hauteur visible. Pas de pincement-zoom (échelle ≠ 1) : la fenêtre visible rétrécit alors sans clavier.
 */
const NO_KEYBOARD = { inset: 0, height: 0 };

function useKeyboardInset(open: boolean): { inset: number; height: number } {
  const [keyboard, setKeyboard] = useState(NO_KEYBOARD);
  useEffect(() => {
    const viewport = typeof window === 'undefined' ? null : window.visualViewport;
    if (!open || !viewport) return undefined;
    const measure = () => {
      const zoomed = Math.abs(viewport.scale - 1) > 0.01;
      const inset = zoomed ? 0 : Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
      const next = inset > 0 ? { inset, height: Math.round(viewport.height) } : NO_KEYBOARD;
      setKeyboard((previous) => (previous.inset === next.inset && previous.height === next.height ? previous : next));
    };
    measure();
    viewport.addEventListener('resize', measure);
    viewport.addEventListener('scroll', measure);
    return () => {
      viewport.removeEventListener('resize', measure);
      viewport.removeEventListener('scroll', measure);
      setKeyboard(NO_KEYBOARD);
    };
  }, [open]);
  return keyboard;
}

/**
 * Pendant son animation de sortie, la feuille est encore à l'écran mais n'est plus à l'enfant : un deuxième tap sur
 * « Ajouter » ou « Voir ma copie » (doigt qui rebondit, double clic) rejouerait l'action de la feuille déjà fermée.
 * Tout ce qui la traverse est donc arrêté tant qu'elle n'est plus « présente ».
 */
function ExitGuard({ children }: { children: ReactNode }) {
  const present = useIsPresent();
  const stop = (event: SyntheticEvent) => {
    if (present) return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <div className="contents" inert={!present} onClickCapture={stop} onKeyDownCapture={stop} onSubmitCapture={stop}>
      {children}
    </div>
  );
}

/**
 * Feuille modale (centrée sur grand écran, en bas sur petit écran).
 * - Échap ou la croix ferment ; le fond est assombri sans flou agressif.
 * - Tab et Maj+Tab restent dans la feuille tant qu'elle est ouverte.
 * - À l'ouverture, le focus entre dans la feuille (sur le champ `autoFocus` s'il y en a un, sinon sur la feuille).
 * - À la fermeture, le focus revient à l'élément qui l'avait ouverte, même si un champ de la feuille avait le focus.
 * - Elle ne dépend pas de l'identité de `onClose` : un parent qui recrée sa fonction à chaque rendu ne fait
 *   pas sauter le focus pendant la frappe.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  stableHeight = false,
  instantOpen = false,
  dismissable = true,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** Garde le champ de recherche en place lorsque la liste filtrée change de longueur. */
  stableHeight?: boolean;
  /** Commencer directement la lecture sans attendre le fondu d’ouverture. */
  instantOpen?: boolean;
  dismissable?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const motionTokens = useMotionTokens();
  const titleId = useId();
  const keyboard = useKeyboardInset(open);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // La page derrière ne défile pas et n'est plus atteignable. Cet effet est AVANT celui du focus : à la fermeture, sa remise en état
  // passe d'abord, puis le focus revient à l'ouvreur (un élément inerte ne le reçoit pas).
  useEffect(() => {
    if (!open) return undefined;
    const unlock = lockPageScroll();
    const overlay = panelRef.current?.closest<HTMLElement>('[data-sheet-overlay]');
    const restore = overlay ? makeBackgroundInert(overlay) : null;
    return () => {
      restore?.();
      unlock();
    };
  }, [open]);

  // Échap ferme la feuille.
  useEffect(() => {
    if (!open || !dismissable) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || panelRef.current?.closest('[inert]')) return;
      e.preventDefault();
      onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, dismissable]);

  // Le focus entre dans la feuille à l'ouverture et revient à l'ouvreur à la fermeture.
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const overlay = panel?.parentElement ?? null;
    if (panel && !panel.contains(document.activeElement)) panel.focus();
    return () => {
      const opener = openerRef.current;
      const active = document.activeElement;
      // Le focus est « à rendre » s'il est dans la feuille ou sur son fond (un clic sur le fond le prend),
      // ou nulle part. Si l'écran l'a lui-même placé ailleurs, on n'y touche pas.
      const lost = !active || active === document.body || Boolean(overlay?.contains(active));
      if (lost && opener && opener !== document.body && opener.isConnected) {
        // Le navigateur peut recentrer un bouton collé en haut de page, même
        // déjà visible. Après une rotation, laisser revenir un bouton hors cadre.
        const rect = opener.getBoundingClientRect();
        const visible = rect.top >= 0 && rect.bottom <= window.innerHeight
          && rect.left >= 0 && rect.right <= window.innerWidth;
        opener.focus({ preventScroll: visible });
      }
    };
  }, [open]);

  // Une étape qui remplace le bouton focalisé de la feuille ne doit pas faire retomber le focus sur la page.
  useFocusRescue(panelRef, open);

  const widths = { sm: 'sm:max-w-md', md: 'sm:max-w-xl', lg: 'sm:max-w-3xl' };

  return (
    <>
      <RememberOpener open={open} opener={openerRef} />
      <AnimatePresence>
        {open ? (
          <motion.div
            className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6"
            ref={raiseSheet}
            data-sheet-overlay=""
            // Clavier virtuel ouvert : la feuille se relève au-dessus de lui.
            style={keyboard.inset > 0 ? { paddingBottom: keyboard.inset } : undefined}
            onKeyDown={(event) => keepTabInside(event, panelRef.current)}
            initial={instantOpen ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: motionTokens.fast }}
          >
            <ExitGuard>
              <button
                type="button"
                aria-label="Fermer"
                tabIndex={-1}
                className="absolute inset-0 cursor-default bg-scrim"
                onClick={() => dismissable && onClose()}
              />
              <motion.div
                ref={panelRef}
                role="dialog"
                data-small-viewport={(keyboard.inset > 0 && keyboard.height < 550) || undefined}
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
                style={keyboard.inset > 0 ? { maxHeight: `min(92dvh, ${keyboard.height}px)` } : undefined}
                initial={instantOpen ? false : { y: motionTokens.calm ? 0 : 24, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: motionTokens.calm ? 0 : 16, opacity: 0 }}
                transition={motionTokens.spring}
                className={cn(
                  'sheet-panel relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden break-words rounded-t-[var(--r-card)] border border-line bg-surface shadow-lift outline-none sm:rounded-card',
                  stableHeight && 'h-[min(85dvh,35rem)]',
                  widths[size]
                )}
              >
                <div className="sheet-heading flex items-start justify-between gap-3 px-6 pt-5">
                  <h2 id={titleId} className="text-[1.35rem] text-ink">
                    {title}
                  </h2>
                  {dismissable ? (
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Fermer"
                      className="tap -mr-2 -mt-1 inline-flex cursor-pointer items-center justify-center rounded-full text-ink-soft hover:bg-ink/5 hover:text-ink"
                    >
                      <X className="size-5" />
                    </button>
                  ) : null}
                </div>
                {/* `overscroll-contain` : faire défiler la feuille jusqu'au bout ne fait pas défiler la mission derrière. */}
                <div className="sheet-frame">
                  <div className="sheet-content overflow-y-auto overscroll-contain px-6 pb-6 pt-3">{children}</div>
                  {footer ? <div className="sheet-footer border-t border-line/70 bg-bg/40 px-6 py-4">{footer}</div> : null}
                </div>
              </motion.div>
            </ExitGuard>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}

/** Jauge horizontale douce (progression d'une compétence, préparation d'un contrôle…). */
export function Meter({
  value,
  max = 100,
  tone = 'accent',
  label,
  valueText,
  className,
}: {
  value: number;
  max?: number;
  tone?: 'accent' | 'kelp' | 'wax' | 'lilac' | 'cap';
  label: string;
  /** Ce que le lecteur d'écran dit à la place du nombre, quand le nombre n'est pas une mesure à annoncer (« Bouclier solide »). */
  valueText?: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const colors = {
    accent: 'var(--c-accent)',
    kelp: 'var(--c-kelp)',
    wax: 'var(--c-wax)',
    lilac: 'var(--c-lilac)',
    cap: 'var(--c-cap)',
  };
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      aria-valuetext={valueText}
      className={cn('h-2.5 w-full overflow-hidden rounded-full bg-bg-deep', className)}
    >
      <div
        className="h-full rounded-full transition-[width] duration-500 ease-out"
        style={{ width: `${pct}%`, background: colors[tone] }}
      />
    </div>
  );
}
