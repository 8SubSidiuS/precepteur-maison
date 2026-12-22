'use client';

// Sortie exclusivement par les enregistrements ElevenLabs. La dictée
// (reconnaissance vocale) est une fonction d’entrée indépendante.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMascotBus } from '@/ui/mascotte/contract';
import { clearSpokenWord, reportSpokenWord } from '@/ui/reading/spokenWord';
import { useReadingSettings } from '@/ui/reading/useReadingSettings';
import { VOICE_RATE } from '@/ui/reading/settings';
import { isAudioManifestReady, preloadAudioManifest, whenAudioManifestReady } from './audioClips';
import { canPlayVoice, playVoice, stopVoice } from './voicePlayer';
import { clearVoice } from './voiceLevel';

function setMascotSpeaking(on: boolean): void {
  if (!on) clearVoice();
  if (useMascotBus.getState().speaking !== on) useMascotBus.getState().setSpeaking(on);
}

export const canSpeak = canPlayVoice;

/**
 * Une lecture demandée à `speak`. Une seule est « en cours » à la fois (`currentRequest`) ; son `onEnd` est appelé
 * EXACTEMENT une fois : à la fin normale, à une erreur, quand une autre lecture la remplace ou quand on l'arrête.
 * Ainsi un bouton « Stop » ne reste jamais allumé pour une lecture qui n'existe plus.
 */
export interface SpeechRequest {
  readonly onStart?: () => void;
  readonly onEnd?: () => void;
  readonly rate: number;
  started: boolean;
  ended: boolean;
}

/** Lecture en cours : une fin tardive d'une lecture remplacée n'éteint pas la suivante. */
let currentRequest: SpeechRequest | null = null;

/**
 * Prévient l'appelant que sa lecture commence vraiment (le son part), une seule fois, et jamais pour une lecture déjà
 * finie ou remplacée. Un suivi qui doit coller à la voix (le mot à mot) part de là, pas du clic : la voix peut tarder
 * (table des voix enregistrées qu'on attend, fichier à télécharger, génération en cours).
 */
function notifyStart(request: SpeechRequest): void {
  if (request.started || request.ended || currentRequest !== request) return;
  request.started = true;
  request.onStart?.();
}

/** Prévient l'appelant que sa lecture est finie, une seule fois. */
function notifyEnd(request: SpeechRequest): void {
  if (request.ended) return;
  request.ended = true;
  clearSpokenWord(request);
  request.onEnd?.();
}

/** Fin de LA lecture en cours (normale, en erreur ou sans voix) : la bouche se referme, l'appelant est prévenu. */
function finishRequest(request: SpeechRequest): void {
  if (currentRequest === request) {
    currentRequest = null;
    setMascotSpeaking(false);
  }
  notifyEnd(request);
}

export type SpeechContent = string | readonly string[];

interface SpeechOptions {
  rate?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
  onComplete?: () => void;
  onWord?: (index: number, length: number) => void;
  lang?: string;
  partLanguages?: readonly (string|undefined)[];
  localOnly?: boolean;
  recordedOnly?: boolean;
}

/** Attendre le manifeste sans jamais relancer une demande remplacée. */
export function speak(content: SpeechContent, options: SpeechOptions = {}): SpeechRequest | null {
  if (!canSpeak()) return null;
  const text = typeof content === 'string' ? content : content.join(' ');
  const previous = currentRequest;
  clearSpokenWord();
  stopVoice();
  const request: SpeechRequest = {
    onStart: options.onStart,
    onEnd: options.onEnd,
    rate: options.rate ?? 0.95,
    started: false,
    ended: false,
  };
  currentRequest = request;
  if (previous) notifyEnd(previous);
  const start = () => {
    if (currentRequest !== request) return;
    setMascotSpeaking(true);
    playVoice(text, {
      recordedOnly: options.recordedOnly,
      ...(options.partLanguages && {partLanguages:options.partLanguages}),
      parts: typeof content === 'string' ? undefined : content,
      rate: request.rate, language: options.lang ?? 'fr-FR', localOnly: options.localOnly,
      detectLanguage: !options.lang && !options.localOnly,
      onStart: () => notifyStart(request),
      onEnd: () => {
        if (currentRequest !== request) return;
        options.onComplete?.();
        finishRequest(request);
      },
      onWord: (index, length) => {
        if (currentRequest !== request) return;
        reportSpokenWord(request, text, index, length);
        options.onWord?.(index, length);
      },
      onFail: () => {
        if (currentRequest !== request) return;
        options.onError?.();
        finishRequest(request);
      },
    });
  };
  if (options.localOnly || isAudioManifestReady()) start();
  else void whenAudioManifestReady().then(start);
  return request;
}

/**
 * Arrête la lecture. Avec une lecture précise (celle que `speak` a renvoyée), n'arrête que celle-là : si une autre a
 * pris la parole depuis, rien n'est coupé. Sans argument, arrête tout ce qui est en cours.
 */
export function stopSpeaking(request?: SpeechRequest | null): void {
  if (request && currentRequest !== request) return;
  clearSpokenWord();
  const previous = currentRequest;
  stopVoice();
  currentRequest = null;
  setMascotSpeaking(false);
  if (previous) notifyEnd(previous);
}

export function useSpeaker({ privateText = false }: { privateText?: boolean } = {}) {
  const [readingSettings] = useReadingSettings();
  const preferredRate = VOICE_RATE[readingSettings.vitesse];
  const [speaking, setSpeaking] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  // La lecture lancée par CE composant : lui seul la coupe (démontage, « Stop »), jamais celle d'un autre.
  const mine = useRef<SpeechRequest | null>(null);
  useEffect(() => {
    // Le manifeste des voix enregistrées est petit : on le rafraîchit dès qu'un écran peut parler
    // (la copie gardée est déjà reprise à l'import ; `speak()` attend le réseau s'il n'y en a aucune).
    if (!privateText) void preloadAudioManifest();
    return () => {
      if (mine.current) stopSpeaking(mine.current);
    };
  }, [privateText]);
  const say = useCallback((text: SpeechContent, rate?: number, lang?: string, recordedOnly = false, partLanguages?:SpeechOptions['partLanguages']) => {
    setUnavailable(false);
    let started: SpeechRequest | null = null;
    const request = speak(text, {
      rate: rate ?? preferredRate,
      lang, partLanguages,
      localOnly: privateText,
      recordedOnly,
      onError: () => setUnavailable(true),
      onEnd: () => {
        if (started !== null && mine.current === started) {
          mine.current = null;
          setSpeaking(false);
        }
      },
    });
    started = request;
    const alive = request !== null && !request.ended;
    mine.current = alive ? request : null;
    setSpeaking(alive);
  }, [preferredRate, privateText]);
  const stop = useCallback(() => {
    if (mine.current) stopSpeaking(mine.current);
    mine.current = null;
    setSpeaking(false);
    setUnavailable(false);
  }, []);
  return { speaking, say, stop, unavailable, supported: !privateText && canSpeak() };
}

interface MinimalRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
}

/**
 * Pourquoi la dictée n'a rien donné, quand l'enfant a bien appuyé : le micro est refusé (`denied`, à autoriser par un
 * adulte dans les réglages du navigateur) ou la dictée ne marche pas ici (`unavailable` : pas de micro, pas de réseau pour
 * le service de reconnaissance, langue non prise en charge, démarrage refusé). Une écoute où personne n'a parlé
 * (`no-speech`) ou que l'enfant a coupée (`aborted`) n'est pas une erreur.
 */
export type DictationError = 'denied' | 'unavailable';

/** Ce que l'écran peut dire à l'enfant (tutoiement, sans reproche), selon l'erreur. */
export const DICTATION_ERROR_TEXT: Record<DictationError, string> = {
  denied: 'Le micro n’est pas autorisé. Un adulte peut l’autoriser dans les réglages du navigateur. En attendant, tu peux écrire.',
  unavailable: 'La dictée ne marche pas pour l’instant. Tu peux écrire à la place.',
};

/** Le code d'erreur du navigateur (`SpeechRecognitionErrorEvent.error`), ramené à ce que l'enfant a besoin de savoir. */
export function dictationErrorOf(code: string | undefined): DictationError | null {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'denied';
    case 'audio-capture':
    case 'network':
    case 'language-not-supported':
    case 'bad-grammar':
      return 'unavailable';
    default:
      return null;
  }
}

function createRecognition(): MinimalRecognition | null {
  if (process.env.NEXT_PUBLIC_DICTEE !== 'oui') return null;
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => MinimalRecognition;
    webkitSpeechRecognition?: new () => MinimalRecognition;
  };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

/** Dictée qui « tient » l'écoute de la mascotte : seule elle peut l'éteindre (plusieurs micros peuvent coexister). */
let listeningOwner: object | null = null;
let activeDictation: { recognition: MinimalRecognition; cancel: () => void } | null = null;

function claimMascotListening(owner: object): void {
  listeningOwner = owner;
  if (!useMascotBus.getState().listening) useMascotBus.getState().setListening(true);
}

function releaseMascotListening(owner: object): void {
  if (listeningOwner !== owner) return;
  listeningOwner = null;
  if (useMascotBus.getState().listening) useMascotBus.getState().setListening(false);
}

/**
 * Dictée « talkie-walkie » : `start()` au maintien, `stop()` au relâchement.
 * `transcript` se met à jour en direct ; repli silencieux si le navigateur ne supporte pas la dictée (`supported` faux :
 * l'écran cache alors son bouton). Quand le navigateur la supporte mais que l'écoute échoue (micro refusé, pas de micro,
 * service injoignable), `error` le dit (voir `DictationError` et `DICTATION_ERROR_TEXT`) jusqu'au prochain `start()`.
 */
export function useDictation(language:'en'|'fr'='fr') {
  const recognitionRef = useRef<MinimalRecognition | null>(null);
  // Jeton propre à cette instance, pour le bus de la mascotte.
  const ownerRef = useRef<object>({});
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [supported, setSupported] = useState(false);
  const [error, setError] = useState<DictationError | null>(null);

  useEffect(() => {
    const owner = ownerRef.current;
    setSupported(createRecognition() !== null);
    return () => {
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      if (activeDictation?.recognition === recognition) activeDictation = null;
      recognition?.abort();
      releaseMascotListening(owner);
    };
  }, []);

  const start = useCallback(() => {
    const recognition = createRecognition();
    if (!recognition) return;
    // Cap se tait quand le micro s'ouvre : sa voix (haut-parleurs d'une tablette) serait transcrite comme la réponse de l'enfant, et
    // un 6-8 ans qui appuie pendant la lecture automatique de la consigne n'a pas à parler par-dessus.
    stopSpeaking();
    const owner = ownerRef.current;
    // Seule l'écoute en cours parle à l'écran et à la mascotte : une écoute précédente, relâchée mais pas encore
    // terminée côté navigateur, signale sa fin et ses derniers résultats en retard sans rien écraser.
    const isCurrent = () => recognitionRef.current === recognition;
    recognition.lang = language==='en' ? 'en-US' : 'fr-FR';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      if (!isCurrent()) return;
      let text = '';
      for (let i = 0; i < event.results.length; i += 1) {
        text += event.results[i][0].transcript;
      }
      setTranscript(text.trim());
    };
    const finish = () => {
      if (!isCurrent()) return;
      recognitionRef.current = null;
      if (activeDictation?.recognition === recognition) activeDictation = null;
      setListening(false);
      releaseMascotListening(owner);
    };
    recognition.onend = finish;
    recognition.onerror = (event) => {
      // Une écoute remplacée ou coupée à la main n'a rien à dire ; une écoute refusée ou impossible, si.
      if (isCurrent()) {
        const problem = dictationErrorOf(event?.error);
        if (problem) setError(problem);
      }
      finish();
    };
    activeDictation?.cancel();
    recognitionRef.current = recognition;
    activeDictation = { recognition, cancel: () => {
      finish();
      try { recognition.abort(); } catch { /* Le navigateur a déjà fermé le micro. */ }
    } };
    setTranscript('');
    setError(null);
    setListening(true);
    claimMascotListening(owner);
    try {
      recognition.start();
    } catch {
      // Le navigateur refuse de démarrer : l'indicateur ne reste pas allumé, et l'écran peut le dire.
      setError('unavailable');
      finish();
    }
  }, [language]);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    setListening(false);
    releaseMascotListening(ownerRef.current);
  }, []);

  const acceptTranscript = useCallback(() => {
    if (recognitionRef.current && activeDictation?.recognition === recognitionRef.current) activeDictation.cancel();
    setTranscript('');
  }, []);
  return { supported, listening, transcript, setTranscript, acceptTranscript, start, stop, error };
}
