'use client';

/**
 * Le moteur d'animation de Cap. Il applique `motionPolicyFor(scène, allure, { calmCompanion, reducedMotion })` :
 *
 * - respiration (échelle, ancrée en bas) et clignement à intervalle aléatoire dans la plage de la scène ;
 * - petits gestes spontanés (oreille, queue, regard de côté), seulement quand la scène en permet (jamais en `focus`) ;
 * - geste d'arrivée joué une seule fois quand l'humeur change ;
 * - si la mascotte est `reactive` : réactions aux signaux du bus, d'amplitude × `policy.reaction`, avec des
 *   étincelles seulement si `policy.particles` ;
 * - si elle porte la voix (`voice`) : bouche qui bouge doucement pendant `speaking`, humeur `ecoute` pendant `listening` ;
 * - `entrance` : la loutre sort de l'eau au premier affichage ;
 * - mouvement réduit : AUCUNE valeur animée (le dessin est une image fixe) ;
 * - rendu serveur et premier rendu du client : toujours l'image fixe (identique des deux côtés, sans écart
 *   d'hydratation si l'enfant a demandé moins de mouvement) ; le mouvement s'installe juste après le montage,
 *   avant la première peinture ;
 * - onglet caché : minuteries et animations suspendues.
 *
 * Seuls `transform` et `opacity` de groupes SVG bougent. Aucun suivi du curseur, aucun focus.
 */

import { animate, type AnimationPlaybackControls, type MotionValue } from 'framer-motion';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useProfileStore } from '@/stores/useProfileStore';
import { useCalmMotion } from '@/ui/hooks';
import {
  MASCOT_DURATIONS,
  motionPolicyFor,
  useMascotBus,
  type MascotMood,
  type MascotScene,
  type MascotSignalKind,
  type MascotStage,
  type MotionPolicy,
} from './contract';
import {
  eyesClosed,
  fidgetGesture,
  fidgetsFor,
  moodGesture,
  signalGesture,
  type Fidget,
  type Gesture,
} from './gestures';
import { createCapValues, REST, resetCapValues, type CapChannel, type CapValues } from './motionValues';
import { genericVoiceLevel, voiceLevel } from '@/ui/lib/voiceLevel';
import { playCapSound, type CapSoundContext } from './sounds';
import { observationGesture, type ObservationRequest } from './observation';
import { gameGesture, type GameRequest } from './games';

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Ouverture de la bouche au repos pendant une lecture (0 = fermée, 1 = grande ouverte). */
const MOUTH_CLOSED = 0.12;

const hasRaf = () => typeof window.requestAnimationFrame === 'function';

function requestFrame(callback: (time: number) => void): number {
  if (hasRaf()) return window.requestAnimationFrame(callback);
  return window.setTimeout(() => callback(performance.now()), 16);
}

function cancelFrame(id: number): void {
  if (hasRaf()) window.cancelAnimationFrame(id);
  else window.clearTimeout(id);
}

export interface MascotMotionInput {
  game?: GameRequest;
  observation?: ObservationRequest;
  mood: MascotMood;
  stage: MascotStage;
  scene: MascotScene;
  /** Réagit aux signaux du bus (seule la mascotte de `CompanionSays`). */
  reactive: boolean;
  /** Porte la voix : sa bouche suit la lecture, `listening` donne l'humeur `ecoute`. */
  voice: boolean;
  /** Sort de l'eau au premier affichage. */
  entrance: boolean;
  /** Scène `focus` + humeur `calme` : le carnet est en main, le regard reste sur lui. */
  notebook: boolean;
  /** Pour le labo seulement : force « Compagnon calme » (sinon, le réglage du profil). */
  calm?: boolean;
  /** Pour le labo seulement : force l'image fixe (jamais l'inverse : le réglage système l'emporte toujours). */
  still?: boolean;
}

export interface MascotMotion {
  /** Faux = image fixe : `values` est `null` et rien ne bouge. */
  animated: boolean;
  values: CapValues | null;
  policy: MotionPolicy;
  /** Humeur affichée (`ecoute` pendant une dictée pour la mascotte qui porte la voix). */
  mood: MascotMood;
  /** La bouche bouge (lecture à voix haute en cours). */
  speaking: boolean;
  /** Numéro de la dernière rafale d'étincelles (0 = aucune). */
  burst: number;
  /** La sortie de l'eau est en cours (le dessin est coupé à la ligne d'eau). */
  entering: boolean;
}

/** Durée d'un geste, bornée par le plafond absolu de toute animation non ambiante. */
function capped(seconds: number): number {
  return Math.min(seconds, MASCOT_DURATIONS.max);
}

/* -------------------------------------------------------------------------- */
/* Le moteur impératif (une instance par mascotte animée)                      */
/* -------------------------------------------------------------------------- */

export interface EngineState {
  policy: MotionPolicy;
  mood: MascotMood;
  stage: MascotStage;
  notebook: boolean;
}

export interface Engine {
  play: (gesture: Gesture, amplitude: number) => () => void;
  restart: () => void;
  speak: (on: boolean) => void;
  enter: (onDone: () => void) => void;
  dispose: () => void;
}

export function createEngine(v: CapValues, latest: { current: EngineState }): Engine {
  const running = new Map<MotionValue<number>, AnimationPlaybackControls>();
  let hidden = typeof document !== 'undefined' && document.hidden;
  let blinkTimer: number | undefined;
  let fidgetTimer: number | undefined;
  let breath: AnimationPlaybackControls[] = [];
  let mouthFrame: number | undefined;
  let mouthLevel = 0;
  let mouthTick: ((time: number) => void) | undefined;
  let mouthVisibility: ((paused: boolean) => void) | undefined;
  let lookTimer: number | undefined;

  const run = (
    value: MotionValue<number>,
    keyframes: number[],
    { onDone, ...options }: { duration: number; times?: number[]; delay?: number; ease?: 'easeInOut' | 'easeOut' | 'linear'; repeat?: number; onDone?: () => void }
  ) => {
    running.get(value)?.stop();
    const controls: AnimationPlaybackControls = animate(value, keyframes, {
      ease: 'easeInOut',
      ...options,
      onComplete: () => {
        if (running.get(value) === controls) running.delete(value);
        onDone?.();
      },
    });
    running.set(value, controls);
    if (hidden) controls.pause();
    return controls;
  };

  const play = (gesture: Gesture, amplitude: number) => {
    const owned = new Map<CapChannel, AnimationPlaybackControls>();
    for (const [channel, track] of Object.entries(gesture.tracks) as [CapChannel, NonNullable<Gesture['tracks'][CapChannel]>][]) {
      const rest = REST[channel];
      const frames = track.abs
        ? track.v
        : track.v.map((d) => rest + d * amplitude);
      owned.set(channel, run(v[channel], frames, {
        duration: capped(track.duration ?? gesture.duration),
        times: track.times && track.times.length === frames.length ? track.times : undefined,
        delay: track.delay,
        ease: track.ease ?? 'easeInOut',
      }));
    }
    return () => {
      for (const [channel, controls] of owned) {
        const value = v[channel];
        if (running.get(value) !== controls) continue;
        controls.stop();
        running.delete(value);
        value.set(REST[channel]);
      }
    };
  };

  const clearTimers = () => {
    window.clearTimeout(blinkTimer);
    window.clearTimeout(fidgetTimer);
    window.clearTimeout(lookTimer);
    blinkTimer = undefined;
    fidgetTimer = undefined;
    lookTimer = undefined;
  };

  const between = (range: [number, number]) => (range[0] + Math.random() * (range[1] - range[0])) * 1000;

  const scheduleBlink = () => {
    window.clearTimeout(blinkTimer);
    const { policy } = latest.current;
    if (!policy.blink || hidden) return;
    blinkTimer = window.setTimeout(() => {
      const now = latest.current;
      if (!eyesClosed(now.mood)) {
        run(v.blink, [1, 0.1, 1], { duration: 0.16, times: [0, 0.45, 1] });
        // Carnet en main : un clignement sur deux, elle lève un instant les yeux de ses notes (regard seulement).
        if (now.notebook && Math.random() < 0.5) {
          run(v.gazeY, [0, -2.2, -2.2, 0], { duration: 1.5, times: [0, 0.15, 0.8, 1] });
        }
      }
      scheduleBlink();
    }, between(policy.blink));
  };

  const scheduleFidget = () => {
    window.clearTimeout(fidgetTimer);
    const { policy } = latest.current;
    if (!policy.fidget || hidden) return;
    fidgetTimer = window.setTimeout(() => {
      const now = latest.current;
      if (running.has(v.gameProgress)) { scheduleFidget(); return; }
      const choices: Fidget[] = fidgetsFor(now.stage, now.mood);
      const pick = choices[Math.floor(Math.random() * choices.length)];
      play(fidgetGesture(pick, Math.random() < 0.5 ? 1 : -1), now.policy.reaction);
      scheduleFidget();
    }, between(policy.fidget));
  };

  const startBreath = () => {
    for (const controls of breath) controls.stop();
    running.delete(v.breathSx);
    running.delete(v.breathSy);
    breath = [];
    const { policy } = latest.current;
    v.breathSx.set(1);
    v.breathSy.set(1);
    if (!policy.breathe || !policy.breathePeriod) return;
    const common = { duration: policy.breathePeriod, repeat: Infinity } as const;
    breath = [
      run(v.breathSy, [1, 1 + policy.breathe, 1], common),
      run(v.breathSx, [1, 1 + policy.breathe * 0.35, 1], common),
    ];
  };

  const restart = () => {
    startBreath();
    scheduleBlink();
    scheduleFidget();
  };

  const speak = (on: boolean) => {
    if (mouthFrame !== undefined) cancelFrame(mouthFrame);
    mouthFrame = undefined;
    mouthTick = undefined;
    mouthVisibility = undefined;
    mouthLevel = 0;
    if (!on || latest.current.stage === 'hublot') {
      v.mouth.set(REST.mouth);
      return;
    }
    // La bouche suit la voix image par image : l'enveloppe du fichier ElevenLabs, les syllabes de la voix du
    // navigateur, ou à défaut un rythme de parole générique. Attaque rapide, relâche plus douce (lisible, pas nerveux).
    let startedAt: number | undefined, pausedAt: number | undefined, pausedFor = 0;
    mouthVisibility = paused => {
      if (paused) {
        if (startedAt !== undefined && pausedAt === undefined) pausedAt = window.performance.now();
      } else if (pausedAt !== undefined) {
        // Only durations cross clocks; the fallback's origin is the first RAF.
        pausedFor += Math.max(0, window.performance.now() - pausedAt);
        pausedAt = undefined;
      }
    };
    const tick = (time: number) => {
      if (mouthTick !== tick || hidden) return;
      mouthFrame = undefined;
      if (latest.current.stage === 'hublot') { speak(false); return; }
      startedAt ??= time;
      const target = voiceLevel() ?? genericVoiceLevel(Math.max(0, time - startedAt - pausedFor));
      mouthLevel += (target - mouthLevel) * (target > mouthLevel ? 0.6 : 0.28);
      v.mouth.set(MOUTH_CLOSED + (1 - MOUTH_CLOSED) * mouthLevel);
      mouthFrame = requestFrame(tick);
    };
    mouthTick = tick;
    if (!hidden) mouthFrame = requestFrame(tick);
  };

  const enter = (onDone: () => void) => {
    // Sortie de l'eau : la loutre monte derrière la ligne d'eau, l'eau s'ouvre en cercles, puis le calque se retire.
    v.enterOp.set(0);
    v.rootY.set(46);
    v.clipY.set(0);
    v.rippleOp.set(0);
    v.rippleSx.set(0.6);
    run(v.enterOp, [0, 1], { duration: 0.22, ease: 'easeOut' });
    // Seule la ligne d’eau termine l’entrée. Un coucou peut déjà emprunter le mouvement du corps.
    run(v.rootY, [46, -3, 0], { duration: 0.85, times: [0, 0.72, 1], ease: 'easeOut' });
    run(v.clipY, [0, 0, 40], { duration: 0.9, times: [0, 0.6, 1], ease: 'easeInOut', onDone });
    run(v.rippleOp, [0, 0.9, 0], { duration: 0.9, times: [0, 0.25, 1], ease: 'easeOut' });
    run(v.rippleSx, [0.6, 1.3], { duration: 0.9, ease: 'easeOut' });
  };

  const onVisibility = () => {
    hidden = document.hidden;
    if (hidden) {
      mouthVisibility?.(true);
      if (mouthFrame !== undefined) cancelFrame(mouthFrame);
      mouthFrame = undefined;
      clearTimers();
      for (const controls of running.values()) controls.pause();
    } else {
      mouthVisibility?.(false);
      if (latest.current.stage === 'hublot') speak(false);
      else if (mouthTick && mouthFrame === undefined) mouthFrame = requestFrame(mouthTick);
      for (const controls of running.values()) controls.play();
      scheduleBlink();
      scheduleFidget();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    play,
    restart,
    speak,
    enter,
    dispose: () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearTimers();
      if (mouthFrame !== undefined) cancelFrame(mouthFrame);
      mouthFrame = undefined;
      mouthTick = undefined;
      mouthVisibility = undefined;
      for (const controls of running.values()) controls.stop();
      running.clear();
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Le hook                                                                    */
/* -------------------------------------------------------------------------- */

export function useMascotMotion(input: MascotMotionInput): MascotMotion {
  const { stage, scene, reactive, voice, entrance, notebook } = input;
  const profileCalm = useProfileStore((s) => s.mascotCalm);
  const calmCompanion = input.calm ?? profileCalm;
  const reducedMotion = useCalmMotion() || input.still === true;
  // Image fixe tant que le client n'a pas monté : le rendu serveur et celui de l'hydratation sont identiques.
  const [mounted, setMounted] = useState(false);
  useIsomorphicLayoutEffect(() => {
    setMounted(true);
  }, []);
  const animated = mounted && !reducedMotion;

  const signal = useMascotBus((s) => (reactive ? s.signal : null));
  const speakingBus = useMascotBus((s) => (voice ? s.speaking : false));
  const listeningBus = useMascotBus((s) => (voice ? s.listening : false));

  // Humeur affichée : pendant une dictée, la mascotte qui porte la voix a les oreilles dressées.
  const mood: MascotMood = voice && listeningBus ? 'ecoute' : input.mood;
  const speaking = animated && voice && speakingBus;

  const policy = useMemo(
    () => motionPolicyFor(scene, stage, { calmCompanion, reducedMotion }),
    [scene, stage, calmCompanion, reducedMotion]
  );

  const [values] = useState(() => {
    const created = createCapValues();
    // Entrée en scène : la loutre part cachée sous l'eau (ces valeurs ne servent qu'une fois le mouvement installé).
    if (entrance) {
      created.enterOp.set(0);
      created.rootY.set(46);
    }
    return created;
  });
  const [burst, setBurst] = useState(0);
  const [entered, setEntered] = useState(false);
  const enteredRef = useRef(false);
  const entering = animated && entrance && !entered;
  const engineRef = useRef<Engine | null>(null);
  const latest = useRef<EngineState>({ policy, mood, stage, notebook });
  const prevMood = useRef(mood);
  const seenNonce = useRef<number>(signal?.nonce ?? 0);
  const burstCount = useRef(0);
  const soundOn = useProfileStore((s) => s.soundOn);
  const sound = useRef<CapSoundContext>({ soundOn, calm: calmCompanion, scene });

  useIsomorphicLayoutEffect(() => {
    latest.current = { policy, mood, stage, notebook };
    sound.current = { soundOn, calm: calmCompanion, scene };
  });

  /** Lance une rafale d'étincelles si la politique de mouvement le permet. */
  const sparkle = () => {
    if (!latest.current.policy.particles) return;
    burstCount.current += 1;
    setBurst(burstCount.current);
  };

  // Cycle de vie : le moteur n'existe que si la mascotte est animée (pas en mouvement réduit).
  useIsomorphicLayoutEffect(() => {
    if (!animated) {
      engineRef.current = null;
      return undefined;
    }
    const engine = createEngine(values, latest);
    engineRef.current = engine;
    engine.restart();
    if (entrance && !enteredRef.current) {
      playCapSound('entree', sound.current);
      engine.enter(() => {
        enteredRef.current = true;
        setEntered(true);
      });
    }
    return () => {
      engine.dispose();
      engineRef.current = null;
      resetCapValues(values);
    };
    // `entrance` n'est lu qu'au montage : l'entrée en scène n'est jouée qu'au premier affichage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animated, values]);

  // Une nouvelle politique (autre scène, allure, réglage calme) : on reprend respiration, clignement, gestes.
  useEffect(() => {
    engineRef.current?.restart();
  }, [policy]);

  // Un écran de célébration qui s'ouvre directement en fierté (scène `moment`) : un petit cri, une fois.
  useEffect(() => {
    if (reactive && input.mood === 'fier' && scene === 'moment') playCapSound('fete', sound.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Geste d'arrivée : joué une seule fois quand l'humeur change (jamais au tout premier affichage).
  useEffect(() => {
    if (prevMood.current === mood) return;
    prevMood.current = mood;
    // La fierté d'un vrai moment (fin de mission, de leçon) a son petit cri, pour la seule mascotte qui parle.
    if (reactive && mood === 'fier') playCapSound('fete', sound.current);
    const engine = engineRef.current;
    if (!engine) return;
    engine.play(moodGesture(mood, stage), latest.current.policy.reaction);
    if (mood === 'fier' || mood === 'joie') sparkle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mood]);

  // Signaux du bus (mascotte `reactive` seulement) : les signaux émis avant le montage sont ignorés.
  const nonce = signal?.nonce ?? 0;
  const kind: MascotSignalKind | null = signal?.kind ?? null;
  useEffect(() => {
    if (!kind || nonce <= seenNonce.current) return;
    seenNonce.current = nonce;
    if (kind === 'coucou' || kind === 'fete') playCapSound(kind, sound.current);
    const engine = engineRef.current;
    if (!engine) return;
    engine.play(signalGesture(kind, stage), latest.current.policy.reaction);
    if (kind === 'fete') sparkle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce]);

  useEffect(() => {
    if (!input.game || !animated || entering || scene === 'focus') return;
    return engineRef.current?.play(gameGesture(input.game.kind, stage), policy.reaction);
  }, [input.game, stage, animated, entering, scene, policy.reaction]);

  useEffect(() => {
    if (!input.observation || !animated) return;
    return engineRef.current?.play(observationGesture(input.observation.gesture, stage), 1);
  }, [input.observation, animated, stage]);

  // Lecture à voix haute : la bouche bouge doucement tant que `speaking` dure.
  useEffect(() => {
    if (!animated) return undefined;
    engineRef.current?.speak(speaking);
    return () => engineRef.current?.speak(false);
  }, [speaking, animated]);

  // Les étincelles disparaissent d'elles-mêmes (≤ 1,5 s).
  useEffect(() => {
    if (!burst) return undefined;
    const id = window.setTimeout(() => setBurst(0), 1500);
    return () => window.clearTimeout(id);
  }, [burst]);

  return { animated, values: animated ? values : null, policy, mood, speaking, burst, entering };
}
