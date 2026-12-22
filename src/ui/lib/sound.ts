'use client';

/**
 * Sons d'interface synthétisés (Web Audio, zéro fichier).
 * Règles : volume bas, notes courtes (< 450 ms), aucune sonorité d'échec
 * stridente ni effet « casino ». L'erreur n'a PAS de son : elle est un indice, pas une sanction.
 */

export type UiSound = 'tap' | 'pick' | 'step' | 'success' | 'unlock' | 'whoosh' | 'soft';

let audioContext: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioContext) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioContext = new Ctor();
  }
  if (audioContext.state === 'suspended') {
    void audioContext.resume();
  }
  return audioContext;
}

function tone(
  ctx: AudioContext,
  frequency: number,
  startAt: number,
  durationS: number,
  options: { type?: OscillatorType; gain?: number; glideTo?: number } = {}
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = options.type ?? 'sine';
  osc.frequency.setValueAtTime(frequency, startAt);
  if (options.glideTo) {
    osc.frequency.exponentialRampToValueAtTime(options.glideTo, startAt + durationS);
  }
  const peak = options.gain ?? 0.06;
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationS);
  osc.connect(gain).connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + durationS + 0.02);
}

export function playUiSound(sound: UiSound, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  const t = ctx.currentTime + 0.005;
  switch (sound) {
    case 'tap':
      tone(ctx, 660, t, 0.07, { type: 'triangle', gain: 0.035 });
      break;
    case 'pick':
      tone(ctx, 520, t, 0.08, { type: 'triangle', gain: 0.04, glideTo: 780 });
      break;
    case 'step':
      tone(ctx, 587.33, t, 0.12, { gain: 0.05 });
      tone(ctx, 880, t + 0.08, 0.16, { gain: 0.045 });
      break;
    case 'success':
      tone(ctx, 523.25, t, 0.14, { gain: 0.05 });
      tone(ctx, 659.25, t + 0.09, 0.14, { gain: 0.05 });
      tone(ctx, 783.99, t + 0.18, 0.26, { gain: 0.05 });
      break;
    case 'unlock':
      tone(ctx, 392, t, 0.12, { type: 'triangle', gain: 0.045 });
      tone(ctx, 587.33, t + 0.1, 0.12, { type: 'triangle', gain: 0.045 });
      tone(ctx, 783.99, t + 0.2, 0.18, { type: 'triangle', gain: 0.045 });
      tone(ctx, 1174.66, t + 0.3, 0.32, { gain: 0.035 });
      break;
    case 'whoosh':
      tone(ctx, 300, t, 0.22, { type: 'sine', gain: 0.03, glideTo: 900 });
      break;
    case 'soft':
      tone(ctx, 440, t, 0.18, { type: 'sine', gain: 0.03, glideTo: 392 });
      break;
  }
}
