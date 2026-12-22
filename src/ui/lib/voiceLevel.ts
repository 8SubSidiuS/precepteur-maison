'use client';

/**
 * Niveau de la voix, instant par instant (0 = silence, 1 = voix pleine), pour que la bouche de Cap suive
 * VRAIMENT ce qu'on entend au lieu de battre en boucle.
 *
 * - Voix enregistrées (ElevenLabs, voix de Jeanne) : à la lecture d'un fichier, on calcule une fois son
 *   « enveloppe » (volume par tranche de 20 ms) en le décodant hors ligne (`OfflineAudioContext`), puis on lit la
 *   valeur qui correspond à `audio.currentTime`. Le son lui-même ne passe PAS par Web Audio : la lecture reste
 *   exactement celle d'avant (aucun risque de silence si le contexte audio est suspendu).
 * - Animation par mot : on suit les frontières de mots (`onboundary`) et on fabrique des syllabes à partir de
 *   la longueur du mot. Sans ces événements (certains navigateurs), `voiceLevel()` renvoie `null` et la mascotte
 *   bouge la bouche selon un rythme de parole générique.
 *
 * Tout reste dans le navigateur ; ce ne sont que des fichiers de l'application déjà téléchargés.
 */

export interface VoiceEnvelope {
  /** Nombre de valeurs par seconde de son. */
  frameRate: number;
  values: Float32Array;
}

const FRAME_RATE = 50;
/** Fréquence du décodage hors ligne : assez basse pour être rapide, ≥ 22 050 Hz pour les Safari plus anciens (iPad). */
const DECODE_RATE = 22050;
const CACHE_MAX = 40;

/** Enveloppes déjà calculées (par adresse de fichier) : une phrase relue ne se décode pas deux fois. */
const cache = new Map<string, Promise<VoiceEnvelope | null>>();

/** Calcule l'enveloppe à partir d'échantillons mono : RMS par tranche, normalisé, avec un seuil de bruit. */
export function envelopeFromSamples(samples: Float32Array, sampleRate: number, frameRate: number = FRAME_RATE): VoiceEnvelope {
  const slice = Math.max(1, Math.round(sampleRate / frameRate));
  const count = Math.ceil(samples.length / slice);
  const raw = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    let sum = 0;
    const start = i * slice;
    const end = Math.min(samples.length, start + slice);
    for (let j = start; j < end; j += 1) sum += samples[j] * samples[j];
    raw[i] = Math.sqrt(sum / Math.max(1, end - start));
  }
  // Normalisation sur le 95e centile des tranches où il y a du son (une syllabe forte n'écrase pas le reste, et un
  // fichier avec beaucoup de silence ne donne pas une référence nulle) ; à défaut, le maximum.
  const voiced = Array.from(raw)
    .filter((value) => value > 1e-4)
    .sort((a, b) => a - b);
  const ref = voiced[Math.floor(voiced.length * 0.95)] || voiced.at(-1) || 1;
  const values = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const level = Math.min(1, raw[i] / ref);
    // Seuil de bruit, puis légère compression : les voyelles ouvrent franchement, les souffles à peine.
    values[i] = level < 0.12 ? 0 : Math.sqrt((level - 0.12) / 0.88);
  }
  return { frameRate, values };
}

async function decodeEnvelope(blob: Blob): Promise<VoiceEnvelope | null> {
  if (typeof window === 'undefined') return null;
  const Offline =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!Offline) return null;
  try {
    const context = new Offline(1, DECODE_RATE, DECODE_RATE);
    const buffer = await context.decodeAudioData(await blob.arrayBuffer());
    return envelopeFromSamples(buffer.getChannelData(0), buffer.sampleRate);
  } catch {
    return null;
  }
}

/** Enveloppe d'un fichier (mise en cache par adresse). Ne lève jamais : `null` si le décodage est impossible. */
export function envelopeFor(src: string, blob: Blob): Promise<VoiceEnvelope | null> {
  const known = cache.get(src);
  if (known) return known;
  const pending = decodeEnvelope(blob);
  cache.set(src, pending);
  if (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return pending;
}

/* -------------------------------------------------------------------------- */
/* Source en cours                                                             */
/* -------------------------------------------------------------------------- */

/** Les MP3 n'ont pas de repères de mots. Réutiliser le décodage de la mascotte
 * pour ne pas avancer pendant les pauses, sans supprimer les consonnes brèves. */
export function speechClock({ values, frameRate }: VoiceEnvelope) {
  const ticks = new Uint32Array(values.length + 1);
  const pause = Math.ceil(frameRate * 0.18);
  let voiced = 0;
  for (let i = 0; i < values.length;) {
    let end = i + 1;
    if (!values[i]) while (end < values.length && !values[end]) end++;
    const silence = !values[i] && end - i >= pause;
    while (i < end) {
      if (!silence) voiced++;
      ticks[++i] = voiced;
    }
  }
  return (fraction: number) => voiced
    ? ticks[Math.min(values.length, Math.max(0, Math.floor(fraction * values.length)))] / voiced
    : fraction;
}

let clip: { audio: HTMLAudioElement; envelope: VoiceEnvelope | null; clock?: (fraction: number) => number } | null = null;
export function speechProgress(audio: HTMLAudioElement) {
  const fraction = audio.currentTime / audio.duration;
  return clip?.audio === audio && clip.clock ? clip.clock(fraction) : fraction;
}
let word: { at: number; duration: number; syllables: number } | null = null;
/** La lecture en cours passe par des fichiers : entre deux fichiers, c'est un silence (pas un niveau inconnu). */
let clipMode = false;

/** Un fichier enregistré commence : son enveloppe arrive dès qu'elle est calculée (souvent avant le premier son). */
export function attachClipVoice(audio: HTMLAudioElement, src: string, blob: Blob): void {
  clip = { audio, envelope: null };
  clipMode = true;
  word = null;
  void envelopeFor(src, blob).then((envelope) => {
    if (clip?.audio === audio && envelope) {
      clip.envelope = envelope;
      clip.clock = speechClock(envelope);
    }
  });
}

/** Le fichier s'arrête (fin, arrêt, erreur). */
export function detachClipVoice(audio: HTMLAudioElement): void {
  if (clip?.audio === audio) clip = null;
}

/** Voix du navigateur : un mot commence (`charLength` lettres). */
export function pulseVoiceWord(charLength: number, rate: number = 0.95): void {
  clip = null;
  clipMode = false;
  const letters = Math.max(1, Math.min(18, charLength || 4));
  const speed = Math.max(0.5, rate / 0.95);
  word = {
    at: now(),
    duration: Math.min(700, Math.max(140, letters * 62)) / speed,
    syllables: Math.max(1, Math.round(letters / 3)),
  };
}

/** Plus rien ne parle (fin de lecture). */
export function clearVoice(): void {
  clip = null;
  clipMode = false;
  word = null;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * Niveau de voix maintenant, ou `null` si on ne le connaît pas (enveloppe pas encore calculée) : la mascotte prend alors un rythme de parole générique.
 */
export function voiceLevel(): number | null {
  if (clip) {
    const { envelope, audio } = clip;
    if (!envelope) return null;
    const index = Math.floor(audio.currentTime * envelope.frameRate);
    return envelope.values[index] ?? 0;
  }
  if (clipMode) return 0;
  if (word) {
    const elapsed = now() - word.at;
    if (elapsed > word.duration) return 0;
    const phase = (elapsed / word.duration) * word.syllables;
    return Math.max(0, Math.sin(Math.PI * (phase % 1))) * 0.9;
  }
  return null;
}

/** Rythme de parole générique (≈ 4 syllabes/s, avec des respirations) quand le vrai niveau est inconnu. */
export function genericVoiceLevel(t: number): number {
  const s = t / 1000;
  const syllable = Math.max(0, Math.sin(s * Math.PI * 2 * 4.1));
  const phrase = 0.55 + 0.45 * Math.sin(s * Math.PI * 2 * 0.47);
  return syllable * phrase;
}
