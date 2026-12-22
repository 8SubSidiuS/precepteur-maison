'use client';

/**
 * Lecture « mot à mot » d'une consigne : la voix lit, le mot en cours se met en évidence.
 * Le temps de lecture réel du fichier prime sur les durées estimées du moteur.
 * Le suivi part au démarrage effectif du son (`onStart` de `speak`). À la toute
 * première lecture, sans copie des voix enregistrées, la voix peut tarder jusqu'à ~1,5 s, et le premier mot serait
 * resté allumé pendant ce temps, puis tous les mots suivants en avance sur elle.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { tokenizeTextForKaraokeTts } from '@/engines/hardware-ergonomics/writing-copilot';
import { speak, stopSpeaking, type SpeechRequest } from '@/ui/lib/speech';
import { useReadingSettings } from '@/ui/reading/useReadingSettings';
import { VOICE_RATE } from '@/ui/reading/settings';
import { getServerSpokenWord, getSpokenWord, subscribeSpokenWord } from '@/ui/reading/spokenWord';

export function useKaraoke(text: string) {
  const [settings] = useReadingSettings();
  const rate = VOICE_RATE[settings.vitesse];
  const tokens = useMemo(() => tokenizeTextForKaraokeTts(text, rate), [text, rate]);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  // La lecture est demandée (le bouton dit « Arrêter ») ; `activeIndex` n'est posé qu'une fois la voix partie.
  const [unavailable, setUnavailable] = useState(false);
  const [running, setRunning] = useState(false);
  const timers = useRef<number[]>([]);
  const mineRequest = useRef<SpeechRequest | null>(null);
  const spoken = useSyncExternalStore(subscribeSpokenWord, getSpokenWord, getServerSpokenWord);
  // Numéro de la lecture en cours : la fin tardive d'une lecture remplacée ou arrêtée n'éteint pas la suivante.
  const run = useRef(0);

  const clear = useCallback(() => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  }, []);

  const stop = useCallback(() => {
    run.current += 1;
    setUnavailable(false);
    clear();
    if (mineRequest.current) stopSpeaking(mineRequest.current);
    mineRequest.current = null;
    setActiveIndex(null);
    setRunning(false);
  }, [clear]);

  const play = useCallback(() => {
    clear();
    const mine = (run.current += 1);
    setRunning(true);
    setUnavailable(false);
    // Le suivi des mots, à partir du moment où la voix parle.
    const follow = () => {
      if (run.current !== mine) return;
      setActiveIndex(0);
      for (const token of tokens) {
        timers.current.push(window.setTimeout(() => setActiveIndex(token.index), token.estimatedStartMs));
      }
      const last = tokens[tokens.length - 1];
      if (last) {
        timers.current.push(
          window.setTimeout(() => {
            // Une estimation ne doit jamais retirer « Arrêter » alors que la voix parle encore.
            if (!mineRequest.current) {
              setActiveIndex(null);
              setRunning(false);
            }
          }, last.estimatedStartMs + last.estimatedDurationMs + 250)
        );
      }
    };
    const request = speak(text, {
      rate,
      onStart: follow,
      onError: () => { if (run.current === mine) setUnavailable(true); },
      // La voix a fini (parfois avant la durée estimée) : plus aucun mot ne doit se rallumer ensuite.
      onEnd: () => {
        if (run.current !== mine) return;
        mineRequest.current = null;
        clear();
        setActiveIndex(null);
        setRunning(false);
      },
    });
    mineRequest.current = request?.ended ? null : request;
    // Pas de voix du tout (navigateur muet) : le suivi silencieux part tout de suite, comme avant.
    if (!request) follow();
  }, [clear, text, tokens, rate]);

  // On coupe tout quand la consigne change ou que l'écran se ferme.
  useEffect(() => stop, [text, stop]);

  const actual = spoken?.owner === mineRequest.current && spoken?.text === text ? spoken : null;
  const active = activeIndex === null ? null : tokens[activeIndex] ?? null;
  return {
    playing: running, unavailable,
    active: actual ? { start: actual.start, end: actual.end } : active ? { start: active.startCharIndex, end: active.endCharIndex } : null,
    toggle: () => (running ? stop() : play()),
  };
}
