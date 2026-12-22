'use client';

/**
 * Les lignes du texte, telles que l'écran les affiche.
 *
 * Pourquoi des lignes VISUELLES (et pas des phrases) : la règle de lecture sert à ne pas perdre sa ligne sur la
 * page, comme un cache en carton posé sur le cahier. Les lignes dépendent de la largeur de la colonne, de la
 * police et de la taille choisies : on les relit donc dans la mise en page réelle (la position verticale de
 * chaque mot), à chaque changement de taille, de largeur ou de police, et quand la fenêtre change de taille.
 *
 * Quand la mise en page ne peut pas être mesurée (écran pas encore affiché, tests sans navigateur), on retombe
 * sur un découpage régulier par paquets de mots, qui garde les mêmes gestes (ligne suivante, précédente, clic).
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type RefObject } from 'react';
import { fallbackLineStarts, type ReaderText } from '@/engines/french/texte';

/** Nombre de mots par ligne quand on ne peut pas mesurer. */
export const FALLBACK_WORDS_PER_LINE = 8;

/**
 * Rang du premier mot de chaque ligne affichée, ou `null` si la mise en page n'est pas mesurable.
 * Les mots portent `data-w` (leur rang) ; deux mots sont sur la même ligne s'ils ont la même position verticale.
 */
export function measureLineStarts(container: HTMLElement): number[] | null {
  const nodes = container.querySelectorAll<HTMLElement>('[data-w]');
  if (nodes.length === 0) return [];
  if (container.clientWidth === 0 && container.getBoundingClientRect().width === 0) return null;

  const lineHeight = parseFloat(getComputedStyle(container).lineHeight);
  const threshold = Math.max(4, (Number.isFinite(lineHeight) ? lineHeight : 24) * 0.5);
  const starts: number[] = [];
  let lineTop = Number.NEGATIVE_INFINITY;
  nodes.forEach((node, i) => {
    const top = node.offsetTop;
    if (i === 0 || top - lineTop > threshold) {
      starts.push(Number(node.dataset.w));
      lineTop = top;
    }
  });
  return starts;
}

function sameNumbers(a: readonly number[] | undefined, b: readonly number[]): boolean {
  return a !== undefined && a.length === b.length && a.every((value, i) => value === b[i]);
}

/**
 * @param layoutKey une chaîne qui change quand la mise en page change (taille, interligne, largeur, syllabes…).
 */
export function useLineStarts(
  container: RefObject<HTMLElement | null>,
  text: ReaderText,
  layoutKey: string
): { starts: number[]; measured: boolean } {
  const fallback = useMemo(() => fallbackLineStarts(text, FALLBACK_WORDS_PER_LINE), [text]);
  const [measured, setMeasured] = useState<{ text: ReaderText; starts: number[] } | null>(null);

  const measure = useCallback(() => {
    const element = container.current;
    if (!element) return;
    const starts = measureLineStarts(element);
    setMeasured((previous) => {
      if (starts === null) return null;
      if (previous && previous.text === text && sameNumbers(previous.starts, starts)) return previous;
      return { text, starts };
    });
  }, [container, text]);

  useLayoutEffect(() => {
    measure();
  }, [measure, layoutKey]);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measure()) : null;
    observer?.observe(element);
    window.addEventListener('resize', measure);
    // Les polices du site peuvent arriver après le premier affichage : les lignes changent alors de place.
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    let cancelled = false;
    fonts?.ready.then(() => {
      if (!cancelled) measure();
    });
    fonts?.addEventListener?.('loadingdone', measure);
    return () => {
      cancelled = true;
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      fonts?.removeEventListener?.('loadingdone', measure);
    };
  }, [container, measure]);

  if (measured && measured.text === text && measured.starts.length > 0) return { starts: measured.starts, measured: true };
  return { starts: fallback, measured: false };
}
