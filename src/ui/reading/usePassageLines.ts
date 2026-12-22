'use client';

import { getSpokenWord } from './spokenWord';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

export interface PassageLine { top: number; bottom: number }

/** Mesure uniquement ce qui est visible : aucun mot caché du brouillard ni libellé réservé au lecteur d'écran. */
export function measurePassageLines(root: HTMLElement): PassageLine[] {
  if (typeof document.createRange !== 'function') return [];
  const range = document.createRange();
  if (typeof range.getClientRects !== 'function') return [];
  const origin = root.getBoundingClientRect().top;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const rects: Array<{ top: number; bottom: number }> = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.textContent?.trim() || node.parentElement?.closest('.sr-only, [hidden]')) continue;
    range.selectNodeContents(node);
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width > 0 && rect.height > 0) rects.push({ top: rect.top - origin, bottom: rect.bottom - origin });
    }
  }
  const lines: PassageLine[] = [];
  for (const rect of rects.sort((a, b) => a.top - b.top)) {
    const last = lines[lines.length - 1];
    if (last && rect.top < last.bottom - 2) last.bottom = Math.max(last.bottom, rect.bottom);
    else lines.push({ ...rect });
  }
  return lines;
}

export function usePassageLines(root: RefObject<HTMLElement | null>, layoutKey: string, contentKey: string, enabled = true) {
  const [measured, setMeasured] = useState<{ key: string; lines: PassageLine[] }>({ key: '', lines: [] });
  const [position, setPosition] = useState({ key: '', index: 0 });
  const [spoken, setSpoken] = useState<PassageLine | null>(null);
  const lastVoice = useRef<{ owner: object; index: number } | null>(null);
  const measure = useCallback(() => {
    const element = root.current;
    if (!element) return;
    // Sans règle, seul le mot courant a besoin d'une mesure, même sur une fiche très longue.
    const lines = enabled ? measurePassageLines(element) : [];
    if (enabled) setMeasured(previous => previous.key === contentKey && JSON.stringify(previous.lines) === JSON.stringify(lines)
      ? previous : { key: contentKey, lines });
    const mark = element.querySelector('[data-reading-spoken="true"]');
    const owner = getSpokenWord()?.owner;
    const rect = mark?.getClientRects()[0] ?? mark?.getBoundingClientRect();
    if (!rect?.height) {
      lastVoice.current = null;
      setSpoken(null);
      return;
    }
    const origin = element.getBoundingClientRect().top;
    const top = rect.top - origin;
    const index = lines.findIndex(line => top >= line.top - 2 && top < line.bottom);
    const line = lines[index] ?? { top, bottom: rect.bottom - origin };
    setSpoken(previous => previous?.top === line.top && previous.bottom === line.bottom ? previous : line);
    // Une flèche garde la main jusqu'au changement de ligne, pas seulement jusqu'au mot suivant.
    if (owner && index >= 0 && (lastVoice.current?.owner !== owner || lastVoice.current.index !== index)) {
      lastVoice.current = { owner, index };
      setPosition(previous => previous.key === contentKey && previous.index === index ? previous : { key: contentKey, index });
    }
  }, [root, contentKey, enabled]);
  useLayoutEffect(measure, [measure, layoutKey]);
  const trackLayout = enabled || spoken !== null;
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const mutation = new MutationObserver(measure);
    mutation.observe(element, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-reading-spoken'] });
    if (!trackLayout) return () => mutation.disconnect();
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    resize?.observe(element);
    window.addEventListener('resize', measure);
    let cancelled = false;
    document.fonts?.ready.then(() => { if (!cancelled) measure(); });
    document.fonts?.addEventListener?.('loadingdone', measure);
    return () => {
      cancelled = true;
      resize?.disconnect(); mutation.disconnect(); window.removeEventListener('resize', measure);
      document.fonts?.removeEventListener?.('loadingdone', measure);
    };
  }, [root, measure, trackLayout]);
  const lines = enabled && measured.key === contentKey ? measured.lines : [];
  const index = Math.min(position.key === contentKey ? position.index : 0, Math.max(0, lines.length - 1));
  const go = (next: number) => setPosition({ key: contentKey, index: Math.max(0, Math.min(lines.length - 1, next)) });
  return { lines, index, go, spoken };
}
