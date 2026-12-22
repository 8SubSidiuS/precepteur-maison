'use client';

import { ArrowUp, ChevronRight, ListTree, MapPin, Search, Undo2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Sheet } from '@/ui/kit';

type Place = { target: HTMLElement; label: string; terms: string; number: number; current?: boolean };
type ReadingPoint = { target: HTMLElement; top: number; scrollY: number };
const clean = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr').trim();

/** Lecture à l'ouverture seulement. Ni état du formulaire, ni copie du texte de la page. */
function scrollArea(root: HTMLElement): HTMLElement | Window {
  // La leçon peut défiler entre les deux barres ou avec la fenêtre en paysage.
  return root.scrollHeight > root.clientHeight && /^(auto|scroll)$/.test(getComputedStyle(root).overflowY) ? root : window;
}
const offset = (area: HTMLElement | Window) => 'scrollY' in area ? area.scrollY : area.scrollTop;

function places(root: HTMLElement, study: boolean, scrollY: number): Place[] {
  const result: Place[] = [];
  // N’utiliser que les libellés de navigation écrits pour la page, jamais le contenu des champs.
  const shortcuts = new Map(Array.from(root.querySelectorAll<HTMLAnchorElement>('a[data-section-terms][href^="#"]'),
    link => [link.hash.slice(1), link.dataset.sectionTerms ?? '']));
  // En exercice seuls les repères choisis par l’interface sont proposés.
  // Une consigne, une correction ou une réponse ne devient jamais un titre du plan.
  const selector = study ? '[data-study-stop]' : 'h2, h3, [data-page-stop]';
  for (const target of root.querySelectorAll<HTMLElement>(selector)) {
    if (target.closest('[hidden], [inert], [aria-hidden="true"], [role="dialog"], .sr-only')) continue;
    const fold = target.closest<HTMLElement>('details.parent-fold > summary')?.parentElement;
    const closed = target.closest('details:not([open])');
    if (closed && closed !== fold) continue;
    if (target.offsetWidth === 0 || target.offsetHeight === 0) continue;
    const name = study ? target.dataset.studyStop : target.dataset.pageStop || target.innerText || target.textContent;
    const label = (name ?? '').replace(/\s+/gu, ' ').trim();
    const section = fold ?? (target.tagName === 'H2' ? target.closest('section[id]') : null);
    const terms = clean([label, section && shortcuts.get(section.id)].join(' '));
    if (label) result.push({ target: fold ?? target, label, terms, number: result.length + 1 });
  }
  if (study) {
    // La colonne des commandes précède le texte dans le DOM. La prochaine
    // étape reste le dernier choix du plan, même lorsque ce volet est épinglé.
    result.sort((a,b) => Number(a.target.hasAttribute('data-study-end')) - Number(b.target.hasAttribute('data-study-end')));
    result.forEach((item, index) => { item.number = index + 1; });
  }
  // Photographier la position avant que la feuille bloque le défilement.
  if (scrollY > 24) {
    const header = document.querySelector('[data-barre="haut"]')?.getBoundingClientRect().bottom ?? 0;
    const line = Math.max(header + 16, window.innerHeight * .2);
    let current: Place | undefined;
    let nearest = -Infinity;
    for (const item of result) {
      const top = item.target.getBoundingClientRect().top;
      if (top <= line && top > nearest) {
        current = item;
        nearest = top;
      }
    }
    if (current) current.current = true;
  }
  return result;
}

/** Sommaire de la page courante. Aucun écouteur de défilement, aucune barre par-dessus les activités. */
export function PageIndex({ study = false }: { study?: boolean }) {
  const [items, setItems] = useState<Place[] | null>(null);
  const [query, setQuery] = useState('');
  // Une seule position, pour cette page et ce profil uniquement. La capturer avant
  // de bloquer le document afin que le clavier tactile ne décale pas la mesure.
  const source = useRef<ReadingPoint | null>(null);
  const [previous, setPrevious] = useState<ReadingPoint | null>(null);
  const pending = useRef<{ target: HTMLElement; restore?: ReadingPoint } | null>(null);
  // En bas de page, la rubrique demandée peut rester sous la ligne de lecture.
  const landed = useRef<{ target: HTMLElement; scrollY: number } | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  // Les sommaires de la fiche et des pages parents ont aussi leurs liens directs.
  // Ne garder que l’emplacement, sans intercepter la navigation ni l’historique.
  useEffect(() => {
    const root = document.getElementById('contenu');
    if (!root) return;
    function remember(event: MouseEvent) {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest('a[data-section-terms], #fiche-sommaire a');
      if (!(link instanceof HTMLAnchorElement) || !link.hash || !root?.contains(document.getElementById(link.hash.slice(1)))) return;
      const scrollY = offset(scrollArea(root));
      landed.current = null;
      // Sur téléphone, le sommaire se replie au clic et la liste disparaît.
      const trigger = link.closest('.parent-anchors, .fiche-index')?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]');
      if (trigger?.offsetWidth) {
        const top = (document.querySelector('[data-barre="haut"]')?.getBoundingClientRect().bottom ?? 0) + 12;
        setPrevious({ target: trigger, top, scrollY });
        return;
      }
      const target = places(root, study, scrollY).find(item => item.current)?.target ?? root;
      setPrevious({ target, top: target.getBoundingClientRect().top, scrollY });
    }
    root.addEventListener('click', remember, true);
    return () => root.removeEventListener('click', remember, true);
  }, [study]);

  // La recherche reste en haut des longues listes. Rouvrir le sommaire autour
  // du titre courant, sans déplacer le document ni ouvrir le clavier tactile.
  useEffect(() => {
    const results = list.current;
    const frame = results?.closest<HTMLElement>('.sheet-content');
    if (!items || !results || !frame || !frame.clientHeight) return;
    frame.scrollTop = 0;
    const current = results.querySelector<HTMLElement>('[aria-current="location"]');
    const tools = frame.querySelector<HTMLElement>('.page-index-tools');
    if (query || !current || !tools || getComputedStyle(tools).position !== 'sticky') return;
    const top = frame.getBoundingClientRect().top + tools.offsetHeight;
    const bottom = frame.getBoundingClientRect().bottom;
    const rect = current.getBoundingClientRect();
    if (rect.bottom > bottom) {
      frame.scrollTop = rect.top - top - Math.max(0, (bottom - top - rect.height) / 2);
    }
  }, [items, query]);

  useEffect(() => {
    if (items || !pending.current) return;
    // Attendre que la feuille ait rendu le focus et levé inert sur la page.
    const frame = requestAnimationFrame(() => {
      const point = pending.current;
      pending.current = null;
      const root = document.getElementById('contenu');
      if (!point || !root) return;
      const { target, restore } = point;
      const dest = root.contains(target) ? target : root;
      if (dest instanceof HTMLDetailsElement && dest.classList.contains('parent-fold')) dest.open = true;
      if (!dest.hasAttribute('tabindex') && dest.tabIndex < 0) {
        dest.tabIndex = -1;
        dest.addEventListener('blur', () => dest.removeAttribute('tabindex'), { once:true });
      }
      dest.focus({ preventScroll: true });
      const area = scrollArea(root);
      if (restore) {
        const top = dest === root ? restore.scrollY : offset(area) + dest.getBoundingClientRect().top - restore.top;
        area.scrollTo({ top: Math.max(0, top) });
      } else if (dest === root) area.scrollTo({ top: 0 });
      else dest.scrollIntoView({ block: 'start' });
      landed.current = dest === root ? null : { target: dest, scrollY: offset(area) };
    });
    return () => cancelAnimationFrame(frame);
  }, [items]);

  function jump(target: HTMLElement | null, restore?: ReadingPoint) {
    if (target) {
      pending.current = { target, restore };
      setPrevious(restore ? null : source.current);
    }
    setItems(null);
  }
  const term = clean(query);
  const words = term.split(/\s+/u);
  const matches = items?.filter(item => words.every(word => item.terms.includes(word)));
  const exact = matches?.filter(item => clean(item.label) === term);
  const choice = exact?.length === 1 ? exact[0] : matches?.length === 1 ? matches[0] : null;
  return <>
    <button data-caption="Plan" className="page-index-trigger tap press" type="button" aria-label="Plan de la page"
      aria-haspopup="dialog" aria-expanded={!!items}
      onClick={() => {
        const main = document.getElementById('contenu');
        if (main) {
          setQuery('');
          const scrollY = offset(scrollArea(main));
          const positions = places(main, study, scrollY);
          const last = landed.current;
          const selected = last && Math.abs(last.scrollY - scrollY) < 4
            ? positions.find(item => item.target === last.target) : undefined;
          if (selected) {
            for (const item of positions) item.current = item === selected;
          } else landed.current = null;
          const target = positions.find(item => item.current)?.target ?? main;
          source.current = { target, top: target.getBoundingClientRect().top, scrollY };
          if (previous && (!main.contains(previous.target) || !previous.target.offsetWidth
            || Math.abs(previous.scrollY - scrollY) < 24)) setPrevious(null);
          setItems(positions);
        }
      }}>
      <ListTree aria-hidden="true" size={20}/><span>Plan de la page</span>
    </button>
    {items && createPortal(
      <Sheet open stableHeight={items.length > 5} title="Plan de la page" size="sm" onClose={() => jump(null)}>
        <div className={items.length > 5 ? 'sheet-search page-index-tools' : undefined}>
          {items.length > 5 && <div className="finder-field">
            <Search aria-hidden="true" className="size-5 shrink-0 text-ink-soft"/>
            <input ref={search} type="search" aria-label="Chercher un titre" placeholder="Chercher un titre" autoComplete="off"
              className="tap w-full min-w-0 bg-transparent py-2 focus-visible:outline-offset-0" value={query} onChange={event => setQuery(event.target.value)}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  const results = list.current?.querySelectorAll('button');
                  if (results?.length) {
                    event.preventDefault();
                    results[event.key === 'ArrowDown' ? 0 : results.length - 1].focus();
                  }
                  return;
                }
                if (event.key !== 'Enter') return;
                // Le focus revient au bouton à la fermeture. Entrée ne doit pas le réactiver.
                event.preventDefault();
                event.stopPropagation();
                if (choice) jump(choice.target);
              }}/>
            {query && <button className="tap" type="button" aria-label="Effacer la recherche" onClick={() => {
              setQuery('');
              search.current?.focus();
            }}><X size={18} aria-hidden /></button>}
          </div>}
          <div className="index-returns">
            {previous && <button type="button" className="tap" onClick={() => jump(previous.target, previous)}>
              <Undo2 aria-hidden size={17} />Revenir à ma place
            </button>}
            <button type="button" className="tap" aria-current={items.some(item => item.current) ? undefined : 'location'}
              onClick={() => jump(document.getElementById('contenu'))}>
              <ArrowUp className="size-4" aria-hidden="true"/> Haut de page
            </button>
          </div>
        </div>
        {query && <p role="status" className="px-2 py-1 text-sm text-ink-soft">
          {matches?.length ? matches.length === 1 ? 'Un titre trouvé' : matches.length + ' titres trouvés' : 'Aucun titre trouvé.'}
        </p>}
        {!items.length && <p className="p-2 text-sm text-ink-soft">Cette page n’a qu’une partie.</p>}
        <ul ref={list} className="page-places" onKeyDown={event => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent.isComposing) return;
          const row = (event.target as Element).closest('li');
          const next = event.key === 'ArrowUp' ? row?.previousElementSibling : row?.nextElementSibling;
          event.preventDefault();
          (next?.querySelector('button') ?? search.current)?.focus();
        }}>
          {matches?.map(({ label, target, current, number }, i) => <li key={i}>
            <button type="button" aria-current={current ? 'location' : undefined} onClick={() => jump(target)}
              className={'tap flex w-full items-center justify-between gap-2 rounded-btn py-2 pr-2 text-left [overflow-wrap:anywhere] hover:bg-accent-soft '+
                (target.tagName === 'H3' && !study ? 'text-ink-soft' : 'font-semibold')}>
              <span className="place-symbol" aria-hidden="true">{current ? <MapPin size={18} /> : number}</span>
              <span>{label}</span>{current ? <span className="text-sm" aria-hidden="true">Ici</span>
                : <ChevronRight aria-hidden="true" className="size-4 shrink-0"/>}
            </button>
          </li>)}
        </ul>
      </Sheet>, document.body)}
  </>;
}
