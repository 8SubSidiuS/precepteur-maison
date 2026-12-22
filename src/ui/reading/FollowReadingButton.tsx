'use client';

import { Volume2, Square } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useProfileStore } from '@/stores/useProfileStore';
import { isSheetOpen } from '@/ui/bienvenue/keys';
import { cn } from '@/ui/cn';
import { useSpeaker } from '@/ui/lib/speech';
import { sourceOfPassage, visiblePassage } from './followPassage';

const SCROLL_PAUSE = 700;
const help = 'Écoute le passage encadré. Fais défiler la page ou touche un autre passage pour l’écouter.';

/** Le défilement seul ne prend jamais la parole. Le choix reste local à la page. */
export function FollowReadingButton() {
  const enabled = useProfileStore(s => s.readAloudOn);
  const { supported, say, stop, unavailable, speaking } = useSpeaker();
  const button = useRef<HTMLButtonElement>(null);
  const current = useRef<HTMLElement | null>(null);
  const playing = useRef(speaking);
  useEffect(() => { playing.current = speaking; }, [speaking]);
  const [following, setFollowing] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const active = following && enabled && supported;

  const read = useCallback((element: HTMLElement | null) => {
    const source = element && sourceOfPassage(element);
    current.current?.removeAttribute('data-follow-active');
    if (!element || !source) {
      stop();
      current.current = null;
      setWaiting(true);
      return;
    }
    setWaiting(false);
    current.current = element;
    element.dataset.followActive = '';
    say(source.text, undefined, source.lang);
  }, [say, stop]);

  useEffect(() => {
    if (!active) {
      if (following) setFollowing(false);
      return;
    }
    const control = button.current;
    const main = control?.closest('[data-study]')?.querySelector('main');
    if (!control || !main) return;
    let timer: number | undefined;
    const cancel = () => {
      window.clearTimeout(timer);
      stop();
      setFollowing(false);
    };
    const scroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (document.hidden || isSheetOpen()) return cancel();
        const next = visiblePassage(main);
        if (next !== current.current) read(next);
      }, SCROLL_PAUSE);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel();
      if (event.target instanceof Element && event.target.closest('[data-reading-content], [data-reading-navigation]') &&
          ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) window.clearTimeout(timer);
    };
    const focus = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable=true]')) cancel();
    };
    const click = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || control.contains(target)) return;
      // Les flèches déplacent seulement la règle, y compris au clavier ou au toucher.
      if (target.closest('[data-reading-navigation]')) {
        window.clearTimeout(timer);
        return;
      }
      if (target.closest('a[href^="#fiche-escale-"]')) return;
      if (target.closest('button, input, textarea, select, a, summary, [role=button], [contenteditable=true]')) return cancel();
      const passage = target.closest<HTMLElement>('[data-follow-passage]');
      if (passage && main.contains(passage) && !window.getSelection()?.toString()) {
        window.clearTimeout(timer);
        if (passage !== current.current || !playing.current) read(passage);
      }
    };
    // Échap, raccourcis vers une autre étape et fenêtres ouvertes sans clic.
    const observer = new MutationObserver(() => {
      if (isSheetOpen() || (current.current && !main.contains(current.current))) cancel();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('scroll', scroll, { passive: true });
    main.addEventListener('scroll', scroll, { passive: true });
    document.addEventListener('click', click, true);
    document.addEventListener('keydown', key, true);
    document.addEventListener('focusin', focus, true);
    document.addEventListener('input', cancel, true);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener('scroll', scroll);
      main.removeEventListener('scroll', scroll);
      document.removeEventListener('click', click, true);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('focusin', focus, true);
      document.removeEventListener('input', cancel, true);
      document.removeEventListener('visibilitychange', cancel);
      current.current?.removeAttribute('data-follow-active');
      current.current = null;
      stop();
    };
  }, [active, following, read, stop]);

  if (!enabled || !supported) return null;
  return (
    <button ref={button} type="button" data-read-label={active ? 'Arrêter' : 'Écouter'} aria-pressed={active} aria-label={active ? 'Arrêter le suivi' : 'Écouter en défilant'} title={help} aria-description={help}
      className={cn('tap press inline-flex items-center justify-center gap-2 rounded-btn border px-2 text-[0.85rem] font-semibold',
        active ? 'border-accent bg-accent text-on-accent' : 'border-line bg-raised text-ink hover:border-accent')}
      onClick={event => {
        if (active) { setFollowing(false); return; }
        const main = event.currentTarget.closest('[data-study]')?.querySelector('main');
        if (!main || document.hidden || isSheetOpen()) return;
        // Premier départ dans le geste utilisateur, y compris sur tablette.
        read(visiblePassage(main));
        setFollowing(true);
      }}>
      {active ? <Square aria-hidden="true" className="size-4" fill="currentColor" /> : <Volume2 aria-hidden="true" className="size-5" />}
      <span className="sr-only @min-[34rem]:not-sr-only">{active ? 'Arrêter le suivi' : 'Écouter en défilant'}</span>
      {active && <span role="status" className={cn('text-[.75rem] font-normal @min-[58rem]:inline',
          waiting || unavailable ? 'absolute right-2 top-full mt-1 rounded-btn bg-accent px-3 py-1 shadow-soft @min-[58rem]:static @min-[58rem]:m-0 @min-[58rem]:p-0 @min-[58rem]:shadow-none' : 'hidden')}>
        {unavailable ? 'Voix indisponible ici' : waiting ? 'Fais défiler jusqu’au texte' : 'Fais défiler ou touche le texte'}
      </span>}
    </button>
  );
}
