'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { canSpeak, speak as play, stopSpeaking, type SpeechRequest } from '@/ui/lib/speech';
import { hasLocalVoice } from '@/ui/lib/voicePlayer';
import { preloadAudioManifest } from '@/ui/lib/audioClips';

export type SpeakEnd = 'fin' | 'erreur';
export interface SpeakOptions {
  lang: 'fr' | 'en';
  rate?: number;
  onWord?: (charIndex: number, charLength?: number) => void;
  onEnd?: (reason: SpeakEnd) => void;
}

/** Texte saisi ou collé : seulement les fichiers publics déjà au catalogue.
 * La recherche est locale. Aucune demande de génération, même par empreinte. */
export function useSynthese() {
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState(false);
  const [, refresh] = useState(false);
  const mine = useRef<SpeechRequest | null>(null);
  const stop = useCallback(() => {
    const current = mine.current;
    mine.current = null;
    if (current) stopSpeaking(current);
    setSpeaking(false);
    setError(false);
  }, []);
  useEffect(() => {
    let alive = true;
    void preloadAudioManifest().then(() => { if (alive) refresh(true); });
    return () => { alive = false; stop(); };
  }, [stop]);

  const speak = useCallback((text: string, options: SpeakOptions) => {
    stop();
    const lang = options.lang === 'en' ? 'en-GB' : 'fr-FR';
    if (!hasLocalVoice(text, lang)) {
      setError(true);
      options.onEnd?.('erreur');
      return;
    }
    let completed = false;
    let request: SpeechRequest | null = null;
    request = play(text, {
      lang, localOnly: true, rate: options.rate, onWord: options.onWord,
      onComplete: () => { completed = true; },
      onError: () => setError(true),
      onEnd: () => {
        if (mine.current !== request) return;
        mine.current = null;
        setSpeaking(false);
        options.onEnd?.(completed ? 'fin' : 'erreur');
      },
    });
    if (request && !request.ended) {
      mine.current = request;
      setSpeaking(true);
    }
  }, [stop]);
  return { speak, stop, speaking, supported: canSpeak(), error };
}
