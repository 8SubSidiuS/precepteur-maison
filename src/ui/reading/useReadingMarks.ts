'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ReadingMark } from '@/engines/french/lecture';

type Analyzer = typeof import('@/engines/french/lecture').readingMarks;

// Un seul bouton de nouvelle tentative relance aussi les textes déjà montés dans la séance.
let revision = 0;
const retries = new Set<() => void>();
const subscribeRetry = (listener: () => void) => { retries.add(listener); return () => { retries.delete(listener); }; };
const retrySnapshot = () => revision;
const serverSnapshot = () => 0;
const retryAll = () => { revision += 1; retries.forEach((listener) => listener()); };

/** Chargement différé et local ; les textes sans aide phonologique ne téléchargent pas le lexique. */
export function useReadingMarks(text: string, enabled = true) {
  const [analyze, setAnalyze] = useState<Analyzer | null>(null);
  const [failed, setFailed] = useState(false);
  const attempt = useSyncExternalStore(subscribeRetry, retrySnapshot, serverSnapshot);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    import('@/engines/french/lecture').then((module) => {
      if (!cancelled) { setAnalyze(() => module.readingMarks); setFailed(false); }
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [attempt, enabled]);
  const marks: ReadingMark[] = useMemo(() => enabled && analyze ? analyze(text) : [], [analyze, text, enabled]);
  return { marks, ready: analyze !== null, failed: enabled && failed, retry: retryAll };
}
