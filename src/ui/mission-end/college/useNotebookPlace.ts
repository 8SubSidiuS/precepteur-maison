import { useLayoutEffect, useMemo, useState } from 'react';
import { contentFingerprint } from '@/stores/backupFormat';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { readDraft, writeDraft } from '@/ui/mission/stepDraft';
import type { SeyesNotebookGuide } from '@/engines/hardware-ergonomics/college-output-engine';

type Place = {cursor:number; version:string; marks:string[]};

export function notebookVersion(guide: SeyesNotebookGuide) {
  const groups = guide.allFlatChunks.map(c => contentFingerprint([c.lineIndex + '/', c.wordsText]));
  // Borner la place du signet, même pour une très longue rédaction.
  return {version:contentFingerprint(groups), marks:groups.length <= 3000 ? groups : []};
}

export function resumeNotebook(saved: unknown, next: Omit<Place,'cursor'>, total: number) {
  const old = saved as Partial<Place> | undefined;
  if (!old || !Number.isInteger(old.cursor) || !Array.isArray(old.marks) || typeof old.version !== 'string')
    return {cursor:0, changed:null};
  const cursor = Math.max(0, Math.min(old.cursor!, total));
  if (old.version === next.version) return {cursor, changed:null};
  const first = next.marks.findIndex((mark, i) => old.marks?.[i] !== mark);
  const changed = Math.max(0, first < 0 ? (next.marks.length ? total - 1 : 0) : first);
  return {cursor:Math.min(cursor, changed), changed};
}

export function useNotebookPlace(id: string, guide: SeyesNotebookGuide) {
  const owner = useFamilyStore(s => s.activeProfileId);
  const stamp = useMemo(() => notebookVersion(guide), [guide]);
  const total = guide.allFlatChunks.length;
  const [changed, setChanged] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!owner || owner !== useFamilyStore.getState().activeProfileId) return;
    const key = 'devoir/' + id + '/recopie';
    let current: unknown;
    try { current = JSON.parse(readDraft(key) || 'null'); } catch { current = null; }
    const place = resumeNotebook(current, stamp, total);
    setChanged(place.changed);
    const store = usePrecepteurStore.getState();
    if (store.visualSpanCursorIndex !== place.cursor) store.setVisualSpanCursorIndex(place.cursor);
    // Le changement de mode remet le curseur partagé à zéro. Seul un
    // déplacement dans ce cahier doit remplacer le signet de l'enfant.
    return usePrecepteurStore.subscribe((next, prev) => {
      if (next.activeCollegeOutputMode !== 'MODE_1_SEYES_MINIMAL_COPY' ||
          next.visualSpanCursorIndex === prev.visualSpanCursorIndex ||
          next.activeMissionId !== prev.activeMissionId || owner !== useFamilyStore.getState().activeProfileId) return;
      writeDraft(key, JSON.stringify({ ...stamp, cursor:next.visualSpanCursorIndex }));
      setChanged(null);
    });
  }, [id, owner, stamp, total]);
  return changed;
}
