'use client';

/**
 * Briques de mise en page de l'Espace Parents : sobres, denses, lisibles sur téléphone.
 * Elles n'utilisent que les jetons du kit (aucune couleur en dur).
 */

import { ChevronDown, Info, TriangleAlert } from 'lucide-react';
import {
  Component,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ContextType,
  type DetailsHTMLAttributes,
  type ErrorInfo,
  type ReactNode,
  type Ref,
} from 'react';
import { SectionIcon } from './SectionIcon';
import { revealCurrentLink } from '@/ui/shell/useActiveNavigation';
import { cn } from '@/ui/cn';
import { Card, Chip, type CardTone } from '@/ui/kit';

/**
 * Liste groupée en cours (`FoldGroup`) : ses sections s'y rangent en lignes repliables, et chacune peut y trouver la phrase courte
 * qui dit ce qu'elle contient (par son `id`). Hors d'une liste groupée, la valeur est `null` et une section reste une carte.
 */
const FoldContext = createContext<Readonly<Record<string, ReactNode>> | null>(null);

/** Le niveau des sous-titres d'une section : un cran sous son titre (h2 pour une carte, h3 pour une ligne d'une liste groupée). */
export function useSubheadTag(): 'h3' | 'h4' {
  return useContext(FoldContext) ? 'h4' : 'h3';
}

/**
 * Isole une section : si elle plante à l'affichage (un enregistrement d'une autre version, que les filtres n'ont pas écarté), elle est
 * remplacée par une phrase posée et le reste de la page reste là. Sans cela, une seule section tombée remplaçait toute la page par
 * « Cette page n'a pas pu s'afficher » (le Laboratoire entier, garde-fous et niveau d'aide compris), et « Réessayer » ne changeait rien :
 * la donnée est enregistrée sur l'appareil. Le journal garde le nom de l'erreur, jamais son message (il pourrait citer des données).
 * Pour qu'elle se rouvre quand la donnée change, la poser avec un `key` qui en dépend.
 */
export class SectionBoundary extends Component<{ title: string; children: ReactNode }, { failed: boolean }> {
  static contextType = FoldContext;
  declare context: ContextType<typeof FoldContext>;
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    console.error('[écran parents] une section n’a pas pu s’afficher :', error.name);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const callout = (
      <Callout tone="care" title={`${this.props.title} : cette partie n’a pas pu s’afficher`}>
        <p>Le reste de la page fonctionne, et rien n’est effacé. Rechargez la page. Si cela recommence, vous pouvez restaurer une sauvegarde (Réglages, « Sauvegarde ») : ce qui a été fait depuis sera alors perdu.</p>
      </Callout>
    );
    // Dans une liste groupée, l'encadré prend la place de la ligne : il garde la marge d'une ligne au lieu de toucher les filets.
    return this.context ? <div className="p-3">{callout}</div> : callout;
  }
}

interface SectionProps {
  id?: string;
  title: ReactNode;
  lead?: ReactNode;
  action?: ReactNode;
  tone?: CardTone;
  className?: string;
  children: ReactNode;
}

/**
 * Bloc titré : un titre, une phrase d'explication, une action, puis le contenu. Seul, c'est une carte ; dans une liste groupée
 * (`FoldGroup`), une section ancrée devient une ligne repliable de la liste, sans rien changer au composant qui l'appelle.
 */
export function Section(props: SectionProps) {
  const hints = useContext(FoldContext);
  return hints && props.id ? <FoldedSection {...props} id={props.id} hint={hints[props.id]} /> : <CardSection {...props} />;
}

function CardSection({ id, title, lead, action, tone = 'plain', className, children }: SectionProps) {
  const titleId = useId();
  return (
    <Card
      as="section"
      tone={tone}
      id={id}
      aria-labelledby={titleId}
      // Une section ancrée (`id`) reçoit le focus d'un lien « #ancre » de Next (« Voir quoi faire », « Ouvrir les garde-fous ») : sans cela,
      // l'appel `focus()` de Next n'avait aucun effet et le lecteur d'écran restait sur le lien, en haut de la page.
      tabIndex={id ? -1 : undefined}
      // Le titre est l'endroit où le focus revient si le bouton qu'on vient d'activer disparaît (voir `useFocusSafetyNet`).
      data-focus-home={titleId}
      className={cn('parent-section scroll-mt-4 space-y-4 p-4 sm:p-5', className)}
    >
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 space-y-1">
          <h2 id={titleId} tabIndex={-1} className="text-[1.15rem] text-ink">
            <SectionIcon id={id} />{title}
          </h2>
          {lead ? <p className="reading text-[0.9rem] text-ink-soft">{lead}</p> : null}
        </div>
        {/* `max-w-full` : à 320 px avec le texte agrandi, un bouton d'une seule ligne (« Lancer une simulation », 336 px) ne
            peut pas rester entier sous le titre : il rétrécit et passe son libellé à la ligne au lieu d'élargir la page. */}
        {action ? <div className="max-w-full shrink-0">{action}</div> : null}
      </header>
      {children}
    </Card>
  );
}

/** L'ancre de l'adresse (« #sauvegarde »), décodée ; vide si elle est absente ou illisible. */
function currentAnchor(): string {
  try {
    return decodeURIComponent(window.location.hash.slice(1));
  } catch {
    return '';
  }
}

/**
 * Une section rangée dans une liste groupée : son titre et la phrase courte de la liste forment la ligne ; la phrase d'explication
 * et le contenu apparaissent à l'ouverture. La ligne garde l'`id` de la section : un lien « …#sauvegarde » (écran d'erreur, vue
 * d'ensemble, lien d'une autre section) l'ouvre, à l'arrivée sur la page comme à un changement d'ancre.
 */
function FoldedSection({ id, title, lead, action, hint, children }: SectionProps & { id: string; hint?: ReactNode }) {
  const titleId = useId();
  const summaryId = useId();
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLDetailsElement>(null);
  // Chaque ouverture par l'ancre : le navigateur a défilé vers la ligne encore repliée, souvent en bas d'une page devenue courte
  // (il ne pouvait pas aller plus loin). Une fois la ligne ouverte, on la ramène en haut de l'écran.
  const [revealed, setRevealed] = useState(0);
  useEffect(() => {
    const openOnAnchor = () => {
      const anchor = currentAnchor();
      const target = anchor ? document.getElementById(anchor) : null;
      if (!target || !row.current?.contains(target)) return;
      setOpen(true);
      setRevealed((n) => n + 1);
    };
    openOnAnchor();
    window.addEventListener('hashchange', openOnAnchor);
    return () => window.removeEventListener('hashchange', openOnAnchor);
  }, []);
  useEffect(() => {
    if (!revealed) return;
    const anchor = currentAnchor();
    const previous = document.activeElement;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(anchor);
      if (!target || !row.current?.contains(target) || currentAnchor() !== anchor) return;
      const active = document.activeElement;
      if (active !== previous && active !== target && active !== document.body && active?.id !== 'contenu') return;
      target.scrollIntoView({ block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [revealed]);

  return (
    <Disclosure
      ref={row}
      onFocus={event => {
        // Next peut rejoindre une ancre avec pushState sans émettre hashchange.
        // Un clic sur le titre peut aussi donner le focus au volet avant sa bascule native.
        if (event.target === event.currentTarget && currentAnchor() === id) setOpen(true);
      }}
      variant="row"
      id={id}
      open={open}
      onOpenChange={setOpen}
      aria-labelledby={titleId}
      // Comme une carte ancrée : le lien « #ancre » de Next et l'arrivée après le code y posent le focus.
      tabIndex={-1}
      // Si le bouton qu'on vient d'activer disparaît, le focus revient à la ligne elle-même (« Sauvegarde, développé ») : elle dit
      // où l'on est et reste activable au clavier. Le titre, lui, ne prend pas le focus : un clic dessus doit le laisser à la ligne.
      summaryId={summaryId}
      data-focus-home={summaryId}
      summary={
        <span className="block space-y-0.5">
          <h3 id={titleId} className="flex items-center gap-2 text-[1.05rem] font-semibold leading-snug text-ink">
            <SectionIcon id={id} />{title}
          </h3>
          {hint ? <span className="block text-[0.85rem] leading-snug text-ink-soft">{hint}</span> : null}
        </span>
      }
    >
      {lead ? <p className="reading text-[0.9rem] text-ink-soft">{lead}</p> : null}
      {action ? <div className="max-w-full">{action}</div> : null}
      {children}
    </Disclosure>
  );
}

/**
 * Liste groupée, à la manière des réglages d'un téléphone : un titre de groupe, puis une ligne par section, séparées par un
 * filet, dans un seul cadre (au lieu d'une carte par section, chacune ouverte, qui faisaient du téléphone un rouleau de
 * plusieurs mètres). `hints` donne la phrase courte de chaque ligne, par `id` de section. Une ligne s'ouvre au doigt, au
 * clavier, et par l'ancre de l'adresse.
 */
export function FoldGroup({
  title,
  hints,
  children,
  className,
}: {
  title: ReactNode;
  hints?: Readonly<Record<string, ReactNode>>;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-2', className)}>
      <h2 className="px-1 text-[0.95rem] font-semibold text-ink-soft">{title}</h2>
      <FoldContext.Provider value={hints ?? NO_HINTS}>
        <div className="divide-y divide-line/60 rounded-card border border-line/70 bg-surface">{children}</div>
      </FoldContext.Provider>
    </div>
  );
}

const NO_HINTS: Readonly<Record<string, ReactNode>> = {};

/** Sous-titre à l'intérieur d'une section (un cran sous le titre de la section, carte ou ligne repliable). */
export function Subhead({ children, className }: { children: ReactNode; className?: string }) {
  const Tag = useSubheadTag();
  return <Tag className={cn('text-[0.95rem] font-semibold text-ink', className)}>{children}</Tag>;
}

/** Encadré d'information ou de vigilance (jamais d'alarme rouge). */
export function Callout({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: 'info' | 'care';
  title?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const Icon = tone === 'care' ? TriangleAlert : Info;
  return (
    <div
      className={cn(
        'parent-callout flex gap-3 rounded-card border p-3.5 text-[0.9rem]',
        tone === 'care' ? 'border-wax/40 bg-hint-soft' : 'border-cap/15 bg-cap-soft',
        className
      )}
    >
      <Icon aria-hidden="true" className={cn('mt-0.5 size-[1.1rem] shrink-0', tone === 'care' ? 'text-hint' : 'text-cap')} />
      <div className="min-w-0 space-y-1 text-ink">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className="text-ink-soft [&>p+p]:mt-1.5">{children}</div>
      </div>
    </div>
  );
}

/** Pastille « Exemple » : toute donnée de démonstration doit la porter. */
export function ExampleBadge({ className }: { className?: string }) {
  return (
    <Chip tone="wax" className={className}>
      Exemple
    </Chip>
  );
}

/** Chiffre clé : valeur en gros, libellé en dessous. */
export function Stat({
  label,
  value,
  hint,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0 rounded-card border border-line/70 bg-raised p-3.5', className)}>
      <p className="text-[0.78rem] font-medium text-ink-soft">{label}</p>
      <p className="mt-0.5 font-display text-[1.45rem] leading-tight text-ink">{value}</p>
      {hint ? <p className="mt-0.5 text-[0.78rem] text-ink-soft">{hint}</p> : null}
    </div>
  );
}

/**
 * Zone repliable (details natif : clavier, lecteurs d'écran et recherche dans la page gratuits).
 * - `boxed` (défaut) : un encadré dans une carte.
 * - `row` : une ligne d'une liste groupée (`FoldGroup`) : pas de cadre propre (la liste porte le cadre et les filets), une ligne
 *   haute et pleine largeur, qui se teinte dès l'appui, et un contour de focus tracé à l'intérieur (la ligne touche ses voisines).
 *   Au téléphone, une ligne visée par une ancre s'arrête sous la barre « Rubriques » fixée en haut de l'écran (`scroll-mt-20`).
 * `open` et `onOpenChange` laissent la page ouvrir la zone (une ancre) ; sans eux, elle s'ouvre seule au geste.
 */
export function Disclosure({
  summary,
  summaryLabel,
  summaryId,
  children,
  defaultOpen,
  open,
  onOpenChange,
  variant = 'boxed',
  className,
  ...details
}: {
  summary: ReactNode;
  /** Nom accessible du titre quand le même texte revient d'une carte à l'autre : il commence par le texte visible et dit sur quoi il porte. */
  summaryLabel?: string;
  /** `id` de la ligne de titre (le `summary`), pour qu'on puisse y ramener le focus. */
  summaryId?: string;
  children: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  variant?: 'boxed' | 'row';
  className?: string;
  ref?: Ref<HTMLDetailsElement>;
  'data-focus-home'?: string;
} & Omit<DetailsHTMLAttributes<HTMLDetailsElement>, 'open' | 'onToggle' | 'children' | 'className'>) {
  const row = variant === 'row';
  return (
    <details
      {...details}
      open={open ?? defaultOpen}
      onToggle={onOpenChange ? (event) => onOpenChange(event.currentTarget.open) : undefined}
      className={cn(
        row ? 'parent-fold group/fold scroll-mt-2 first:rounded-t-card last:rounded-b-card' : 'parent-disclosure group rounded-card border border-line/70 bg-raised/60',
        className
      )}
    >
      <summary
        id={summaryId}
        aria-label={summaryLabel}
        className={cn(
          'flex cursor-pointer list-none items-center justify-between gap-3 text-ink [&::-webkit-details-marker]:hidden',
          row
            ? 'press-row min-h-14 rounded-[inherit] px-4 py-3 group-open/fold:rounded-b-none hover:bg-raised/70 sm:px-5'
            : 'min-h-11 rounded-card px-3.5 py-2 text-[0.9rem] font-medium'
        )}
      >
        <span className="min-w-0">{summary}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'size-4 shrink-0 text-ink-soft transition-transform',
            row ? 'group-open/fold:rotate-180' : 'group-open:rotate-180'
          )}
        />
      </summary>
      <div
        className={cn(
          'text-[0.9rem]',
          row ? 'space-y-4 px-4 pb-5 pt-1 sm:px-5' : 'space-y-3 border-t border-line/60 px-3.5 py-3'
        )}
      >
        {children}
      </div>
    </details>
  );
}

export function EmptyState({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn('parent-empty text-[0.9rem] text-ink-soft', className)}>
      <Info size={17} aria-hidden="true" /><span>{children}</span>
    </p>
  );
}

/** Ligne « étiquette : valeur » alignée, pour les listes de mesures. */
export function KeyValue({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-line/50 py-1.5 text-[0.9rem] last:border-b-0">
      <dt className="text-ink-soft">{label}</dt>
      <dd className="font-medium text-ink">{children}</dd>
    </div>
  );
}

/** Sommaire repliable sur téléphone, avec les mêmes destinations au clavier et sur grand écran. */
export function AnchorNav({ items, label }: { items: Array<{ id: string; label: string; keywords?: string }>; label: string }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [current, setCurrent] = useState('');
  const contents = useRef<HTMLElement>(null);

  // La liste latérale des réglages peut dépasser la hauteur du portable.
  // Garder le lien actif visible sans interrompre une navigation au clavier.
  useEffect(() => {
    const nav = contents.current;
    if (current && nav && !nav.contains(document.activeElement)) revealCurrentLink(nav, 'location');
  }, [current]);
  const ids = items.map(item => item.id).join(' ');

  // L’indicateur de lecture ne touche ni au défilement ni au focus de la page.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const sections = ids.split(' ').map(id => document.getElementById(id))
      .filter((node): node is HTMLElement => node !== null);
    let observer: IntersectionObserver | undefined;
    function observe() {
      observer?.disconnect();
      const top = Math.round(window.innerHeight * 0.26);
      observer = new IntersectionObserver(() => {
        const visible = sections.filter(node => node.getClientRects().length);
        const here = visible.filter(node => node.getBoundingClientRect().top <= top).at(-1) ?? visible[0];
        setCurrent(here?.id ?? '');
      }, { rootMargin: '0px 0px -' + (window.innerHeight - top) + 'px 0px' });
      sections.forEach(section => observer?.observe(section));
    }
    observe();
    window.addEventListener('resize', observe);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', observe);
    };
  }, [ids]);
  return (
    <nav ref={contents} className="parent-anchors" aria-label={label} onKeyDown={event => {
      if (event.key === 'Escape' && open && trigger.current?.offsetWidth) {
        setOpen(false);
        trigger.current.focus();
      }
    }}>
      <p className="guide-label" aria-hidden="true">{label}</p>
      <button ref={trigger} type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}
        className="tap flex w-full items-center justify-between gap-2 rounded-btn border border-line bg-raised px-3 py-2 text-left font-semibold sm:hidden">
        {label}<ChevronDown aria-hidden="true" className={cn('size-4 shrink-0', open && 'rotate-180')} />
      </button>
      <div id={listId} className={cn('gap-2 sm:flex sm:flex-wrap', open ? 'mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] sm:mt-0' : 'hidden')}>
        {items.map((item) => (
          <a
            key={item.id}
            aria-current={current === item.id ? 'location' : undefined}
            href={`#${item.id}`}
            data-section-terms={[item.label, item.keywords].filter(Boolean).join(' ')}
            onClick={event => {
              if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                const target = document.getElementById(item.id);
                if (target instanceof HTMLDetailsElement) target.open = true;
                setOpen(false);
              }
            }}
            className="tap inline-flex min-w-0 items-center rounded-btn border border-line bg-raised px-3 py-1.5 text-[0.85rem] font-medium text-ink-soft hover:border-ink-faint hover:text-ink sm:rounded-chip"
          >
            <SectionIcon id={item.id} />{item.label}
          </a>
        ))}
      </div>
    </nav>
  );
}

/**
 * Éléments d'une liste enregistrée que la page ne peut pas lire (un enregistrement d'une autre version, un fichier modifié) :
 * ils ne sont pas montrés, et la page le dit au lieu de les passer sous silence. Rien quand tous sont lisibles.
 */
export function UnreadableNote({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <p className={cn('text-[0.8rem] text-ink-soft', className)}>
      {count > 1
        ? `${count} éléments enregistrés sur cet appareil sont illisibles et ne sont pas montrés.`
        : '1 élément enregistré sur cet appareil est illisible et n’est pas montré.'}
    </p>
  );
}

export { BusyButton } from '@/ui/lib/BusyButton';

/**
 * Le ton d'un message de retour : `ok` (c'est fait), `neutral` (une information : un geste annulé), `trouble` (l'action n'a pas
 * abouti). Un échec n'a pas la couleur d'une réussite, mais reste doux : l'ambre des erreurs de l'Espace Parents, jamais de rouge vif.
 */
export type NoteTone = 'ok' | 'neutral' | 'trouble';

/** Un message de retour : son texte, son ton, et son rang (chaque message est un nouveau message, même texte). */
export interface LiveMessage {
  target?: string;
  text: string;
  tone: NoteTone;
  n: number;
}

/**
 * Le message de retour d'une action : `say(texte, ton)` le remplace. Deux messages au même texte (un second envoi réussi, un
 * second refus) restent deux messages : `LiveNote` recrée alors son contenu, donc un lecteur d'écran l'annonce chaque fois.
 */
export function useLiveMessage(): {
  message: LiveMessage | null;
  say: (text: string, tone?: NoteTone, target?: string) => void;
  clear: () => void;
} {
  const [message, setMessage] = useState<LiveMessage | null>(null);
  const rank = useRef(0);
  const say = useCallback((text: string, tone: NoteTone = 'ok', target?: string) => {
    rank.current += 1;
    setMessage({ text, tone, n: rank.current, target });
  }, []);
  const clear = useCallback(() => setMessage(null), []);
  return { message, say, clear };
}

const NOTE_TONE_CLASS: Record<NoteTone, string> = {
  ok: 'text-kelp',
  neutral: 'text-ink-soft',
  trouble: 'font-medium text-hint',
};

/**
 * Message de retour d'une action, annoncé aux lecteurs d'écran. La zone reste en place (une zone vive doit exister avant son
 * contenu) ; le message est un enfant recréé à chaque `say`. Un échec porte un pictogramme (il se lit sans la couleur).
 * `children` : un texte qui se déduit de l'état (« Simulation : 7 essais. ») plutôt qu'il ne répond à un geste.
 */
export function LiveNote({
  message,
  children,
  className,
}: {
  message?: LiveMessage | null;
  children?: ReactNode;
  className?: string;
}) {
  const tone: NoteTone = message?.tone ?? 'ok';
  return (
    <p
      role="status"
      aria-live="polite"
      data-tone={message ? tone : undefined}
      className={cn('min-h-[1.25rem] text-[0.85rem]', NOTE_TONE_CLASS[tone], className)}
    >
      {message ? (
        <span key={message.n} className="inline-flex items-start gap-1.5">
          {tone === 'trouble' ? <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> : null}
          <span>{message.text}</span>
        </span>
      ) : (
        children
      )}
    </p>
  );
}
