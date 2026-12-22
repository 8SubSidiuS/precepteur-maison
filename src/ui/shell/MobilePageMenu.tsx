'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Check, ChevronRight, Menu, Search } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/ui/cn';
import { Sheet } from '@/ui/kit';
import { ChildLookup } from './ChildFinder';
import { useFinderShortcut } from './finderKeys';

interface Destination {
  href: string;
  label: string;
  short?: string;
  icon: ReactNode;
}

export function MobilePageMenu({
  title,
  destinations,
  currentHref,
  variant,
  lookup,
}: {
  title: string;
  destinations: Destination[];
  currentHref?: string;
  variant: 'child' | 'parent' | 'landscape' | 'finder';
  lookup?: (close: () => void, links?: ReactNode) => ReactNode;
}) {
  const pathname = usePathname();
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const open = openedOn === pathname;
  const current = destinations.find((item) => item.href === currentHref);
  const parent = variant === 'parent';
  const finder = variant === 'finder';
  const landscape = variant === 'landscape';
  const close = () => setOpenedOn(null);
  useFinderShortcut(trigger, !!lookup);

  useEffect(() => {
    if (openedOn !== null && openedOn !== pathname) setOpenedOn(null);
    if (!open && pendingFocus.current === pathname) {
      document.getElementById('contenu')?.focus({ preventScroll: true });
      pendingFocus.current = null;
    }
  }, [pathname, open, openedOn]);

  useEffect(() => {
    const button = trigger.current;
    if (!open || !button || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!button.getClientRects().length) setOpenedOn(null);
    });
    observer.observe(button);
    return () => observer.disconnect();
  }, [open]);

  const triggerLabel = current ? `${title}, rubrique actuelle : ${current.label}` : title;

  const links = (
    <nav aria-label={title} className={cn('nav-sans-menu', landscape ? 'landscape-links' : 'divide-y divide-line/70 max-sm:-mx-3')}>
      {destinations.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          prefetch={false}
          aria-current={item.href === currentHref ? 'page' : undefined}
          onNavigate={() => {
            pendingFocus.current = item.href;
            setOpenedOn(null);
          }}
          className={cn(
            'press flex min-h-12 items-center gap-2 rounded-btn px-2 py-2 font-medium hover:bg-accent-soft sm:gap-3 sm:px-3',
            item.href === currentHref && 'bg-accent-soft'
          )}
        >
          <span className="shrink-0 text-ink-soft [&>svg]:size-5" aria-hidden="true">
            {item.icon}
          </span>
          <span className="min-w-0 flex-1 break-words">{item.label}</span>
          {item.href === currentHref ? (
            <Check className="size-5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="size-4 shrink-0 text-ink-faint" aria-hidden="true" />
          )}
        </Link>
      ))}
    </nav>
  );

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={parent ? undefined : finder ? title : triggerLabel}
        aria-keyshortcuts={lookup ? 'Control+k Meta+k' : undefined}
        title={finder ? 'Chercher (Ctrl K ou ⌘ K)' : undefined}
        aria-description={parent ? current?.label : undefined}
        className={
          finder ? 'parent-find tap press' :
          landscape ? 'landscape-open tap press' :
          parent
            ? 'press flex min-h-12 w-full flex-wrap items-center gap-x-3 rounded-btn px-2 py-1 text-left hover:bg-accent-soft'
            : 'press child-nav-item flex sm:hidden'
        }
        data-current={!parent && current ? 'true' : undefined}
        onClick={() => {
          pendingFocus.current = null;
          setOpenedOn(pathname);
        }}
      >
        {finder ? <><Search aria-hidden size={18}/> Chercher</>
          : landscape ? <><Menu aria-hidden size={20}/><span>Menu</span></> : parent ? (
          <>
            <span className="inline-flex items-center gap-2 font-semibold">
              <Menu className="size-5 shrink-0 text-ink-soft" aria-hidden="true" />
              Rubriques
            </span>
            <span className="ml-auto max-w-full break-words text-right text-sm text-ink-soft">
              {current?.short ?? current?.label}
            </span>
          </>
        ) : (
          <>
            <span className="child-nav-icon">
              <Menu className="size-5" aria-hidden="true" />
            </span>
            <span>Plus</span>
          </>
        )}
      </button>
      {typeof document !== 'undefined' &&
        createPortal(
          <Sheet open={open} title={title} size={landscape ? 'lg' : 'sm'} stableHeight={!landscape} onClose={close}>
            {open && (lookup ? lookup(close, finder ? undefined : links)
              : landscape ? links : <ChildLookup close={close}>{links}</ChildLookup>)}
          </Sheet>,
          document.body
        )}
    </>
  );
}
