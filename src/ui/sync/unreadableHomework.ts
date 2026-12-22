'use client';

/**
 * Devoirs reçus de la synchronisation qu'un appareil ne sait pas lire (envoyés par une version plus récente de l'application,
 * ou abîmés). Ils ne sont pas rangés dans la soute : sans trace, l'enfant ne les voit pas, le parent les voit « en attente » sans
 * fin, et personne ne sait pourquoi. Ce petit mémo local (`precepteur-devoirs-illisibles`, effacé avec les données de l'appareil)
 * garde, par enfant, les numéros d'envoi concernés (jamais leur contenu) ; Réglages › Appareils en parle au parent.
 *
 * Le rattrapage redonne un envoi illisible tant que le curseur de l'appareil ne l'a pas dépassé : « C'est noté » retient donc jusqu'à
 * quel numéro le parent a pris connaissance (`dismissedUpTo`), au lieu d'effacer, sinon le signalement reviendrait deux minutes après.
 */

import { useEffect, useState } from 'react';
import { browserLocalStorage } from '@/stores/storageKeys';

const KEY = 'precepteur-devoirs-illisibles';
const EVENT = 'precepteur:devoirs-illisibles';
/** Les derniers numéros gardés par enfant : de quoi dire « il y en a », pas un journal. */
const KEPT_PER_CHILD = 30;

interface ChildMemo {
  /** Numéros d'envoi reçus et illisibles. */
  seqs: number[];
  /** Le parent a pris connaissance de tout ce qui précède ce numéro (compris) : il ne compte plus. */
  dismissedUpTo: number;
}
type Memo = Record<string, ChildMemo>;

const isSeq = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

function readMemo(): Memo {
  try {
    const raw = browserLocalStorage()?.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const memo: Memo = {};
    for (const [childKey, value] of Object.entries(parsed)) {
      const item = value as Partial<ChildMemo> | null;
      if (!item || !Array.isArray(item.seqs)) continue;
      memo[childKey] = { seqs: item.seqs.filter(isSeq), dismissedUpTo: isSeq(item.dismissedUpTo) ? item.dismissedUpTo : 0 };
    }
    return memo;
  } catch {
    return {};
  }
}

function writeMemo(memo: Memo): void {
  try {
    browserLocalStorage()?.setItem(KEY, JSON.stringify(memo));
  } catch {
    // Stockage plein : le signalement est perdu, pas le reste.
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
}

const live = (item: ChildMemo) => item.seqs.filter((seq) => seq > item.dismissedUpTo);

/** Retient que ces envois (numéros) de cet enfant n'ont pas pu être lus ; un numéro déjà retenu, ou déjà pris en compte, ne compte pas deux fois. */
export function noteUnreadableHomework(childKey: string, seqs: readonly number[]): void {
  const memo = readMemo();
  const item = memo[childKey] ?? { seqs: [], dismissedUpTo: 0 };
  const known = new Set(item.seqs);
  const fresh = seqs.filter((seq) => isSeq(seq) && seq > item.dismissedUpTo && !known.has(seq));
  if (fresh.length === 0) return;
  memo[childKey] = { ...item, seqs: [...known, ...fresh].sort((a, b) => a - b).slice(-KEPT_PER_CHILD) };
  writeMemo(memo);
  console.warn(`[synchro] ${fresh.length} devoir(s) reçu(s) illisible(s) pour ${childKey} (numéros ${fresh.join(', ')}).`);
}

/** Nombre de devoirs retenus comme illisibles et pas encore pris en compte, tous enfants confondus. */
export function countUnreadableHomework(): number {
  return Object.values(readMemo()).reduce((total, item) => total + live(item).length, 0);
}

/** Le parent a pris connaissance (ou a fait renvoyer les devoirs) : ce qui est retenu ne compte plus, ce qui arrivera compte. */
export function dismissUnreadableHomework(): void {
  const memo = readMemo();
  for (const item of Object.values(memo)) item.dismissedUpTo = Math.max(item.dismissedUpTo, ...item.seqs);
  writeMemo(memo);
}

/** Nombre de devoirs illisibles, à jour dès que le pont de réception en ajoute un. */
export function useUnreadableHomeworkCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const update = () => setCount(countUnreadableHomework());
    update();
    window.addEventListener(EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return count;
}
