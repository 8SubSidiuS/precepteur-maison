'use client';

/**
 * Ambiances sonores de concentration générées en direct (bruit brun, pluie, vagues).
 * Le bruit brun est souvent apprécié des enfants pour masquer les distractions ;
 * volume volontairement bas, coupure en fondu.
 */

import type { AmbientSound } from '@/stores/useProfileStore';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let nodes: AudioNode[] = [];
let current: AmbientSound = 'off';
let transition: number | undefined;

function brownNoiseBuffer(context: AudioContext): AudioBuffer {
  const length = context.sampleRate * 4;
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.2;
  }
  return buffer;
}

function whiteNoiseBuffer(context: AudioContext): AudioBuffer {
  const length = context.sampleRate * 3;
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function teardown() {
  nodes.forEach((node) => {
    try {
      if (node instanceof AudioScheduledSourceNode) node.stop();
      node.disconnect();
    } catch {
      // nœud déjà arrêté
    }
  });
  nodes = [];
}

let waitingForGesture = false;

/**
 * Un navigateur ne laisse pas un son démarrer avant un geste de l'utilisateur : une ambiance retrouvée au rechargement
 * (réglage du profil) crée son contexte « suspendu » et resterait muette alors que son icône est allumée. Au premier
 * geste (clic, touche), on le relance.
 */
function resumeOnFirstGesture(context: AudioContext): void {
  if (waitingForGesture) return;
  waitingForGesture = true;
  const resume = () => {
    window.removeEventListener('pointerdown', resume, true);
    window.removeEventListener('keydown', resume, true);
    waitingForGesture = false;
    if (context.state === 'suspended' && current !== 'off') void context.resume();
  };
  window.addEventListener('pointerdown', resume, true);
  window.addEventListener('keydown', resume, true);
}

export function setAmbientSound(kind: AmbientSound): void {
  if (typeof window === 'undefined' || kind === current) return;
  current = kind;
  if (!ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
  }
  const context = ctx;
  const out = master!;
  if (context.state === 'suspended') {
    void context.resume();
    // Pas de geste encore (rechargement avec une ambiance enregistrée) : on relancera au premier.
    if (context.state === 'suspended') resumeOnFirstGesture(context);
  }

  out.gain.cancelScheduledValues(context.currentTime);
  out.gain.setTargetAtTime(0, context.currentTime, 0.25);

  // Un passage rapide à la flèche ne doit pas démarrer les sons intermédiaires
  // après le dernier choix (en particulier si l’enfant a choisi Silence).
  window.clearTimeout(transition);
  transition = window.setTimeout(() => {
    transition = undefined;
    teardown();
    if (kind === 'off') return;

    const source = context.createBufferSource();
    source.loop = true;
    const filter = context.createBiquadFilter();

    if (kind === 'brun') {
      source.buffer = brownNoiseBuffer(context);
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      source.connect(filter).connect(out);
      nodes = [source, filter];
    } else if (kind === 'pluie') {
      source.buffer = whiteNoiseBuffer(context);
      filter.type = 'bandpass';
      filter.frequency.value = 2400;
      filter.Q.value = 0.6;
      const soft = context.createBiquadFilter();
      soft.type = 'lowpass';
      soft.frequency.value = 5200;
      source.connect(filter).connect(soft).connect(out);
      nodes = [source, filter, soft];
    } else {
      // Vagues : bruit brun modulé lentement (respiration ~ 9 s)
      source.buffer = brownNoiseBuffer(context);
      filter.type = 'lowpass';
      filter.frequency.value = 600;
      const swell = context.createGain();
      swell.gain.value = 0.55;
      const lfo = context.createOscillator();
      lfo.frequency.value = 0.11;
      const lfoDepth = context.createGain();
      lfoDepth.gain.value = 0.45;
      lfo.connect(lfoDepth).connect(swell.gain);
      source.connect(filter).connect(swell).connect(out);
      lfo.start();
      nodes = [source, filter, swell, lfo, lfoDepth];
    }
    source.start();
    out.gain.setTargetAtTime(kind === 'pluie' ? 0.05 : 0.09, context.currentTime, 0.8);
  }, 320);
}
