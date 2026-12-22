'use client';

// Enregistrements ElevenLabs intégrés ou servis après contrôle de la famille.
// Le service worker peut garder les MP3 publics. Aucune synthèse de secours.
import { audioKey, shortestCover, splitSentences } from './audioKey';
import { attachClipVoice, detachClipVoice, speechProgress } from './voiceLevel';

export const AUDIO_BASE = '/audio/fr/';
const MANIFEST_URL = `${AUDIO_BASE}manifest.json`;
const MANIFEST_STORAGE_KEY = 'precepteur-voix-manifeste';

export interface AudioManifest {
  version: 1;
  /** Voix et modèle utilisés (information). */
  voix?: string;
  /** clé → nom de fichier (dans `/audio/fr/`). */
  fichiers: Record<string, string>;
}

/** Table clé → fichier ; `null` tant qu'on ne sait rien (ni copie gardée, ni réponse du réseau). */
let files: Map<string, string> | null = null;
/** Le réseau (ou son cache) a répondu pour ce chargement de page : inutile de redemander. */
let refreshed = false;
let loading: Promise<void> | null = null;
/** Dernier échec de chargement : pas plus d'une nouvelle tentative toutes les 30 s (hors ligne, chaque écran redemanderait). */
let lastFailureAt = 0;
const RETRY_AFTER_MS = 30_000;
/** Attente maximale de `speak()` quand le manifeste est encore en route : au-delà, recherche par clé. */
export const MANIFEST_WAIT_MS = 1500;

/** Voix des contenus publiés, servies par l'application (voir l'en-tête). */
export const CONTENT_VOICE_BASE = '/api/famille/voix/';
const CONTENT_VOICES_URL = '/api/famille/voix';
const CONTENT_VOICES_STORAGE_KEY = 'precepteur-voix-contenus';
/** Une publication se voit au plus une minute après que ses voix sont prêtes. */
export const CONTENT_VOICES_REFRESH_MS = 60_000;
const KEY_PATTERN = /^[0-9a-f]{16}$/;

/** Clés des phrases de contenus publiés qui ont leur voix. */
let contentKeys: Set<string> = new Set();
// Jamais persistées. Une clé inconnue (réponse ou brouillon privé) reste sur cet appareil.
let permitted = new Set<string>();
let contentLoading: Promise<void> | null = null;
let contentAskedAt = 0;

function adoptContentKeys(value: unknown): boolean {
  if (!Array.isArray(value)) return false;
  contentKeys = new Set(value.filter((key): key is string => typeof key === 'string' && KEY_PATTERN.test(key)));
  return true;
}

function hydrateContentVoices(): void {
  if (typeof window === 'undefined') return;
  try {
    const saved = window.localStorage.getItem(CONTENT_VOICES_STORAGE_KEY);
    if (saved) adoptContentKeys(JSON.parse(saved));
  } catch {
    /* copie illisible : la liste revient du réseau */
  }
}

/**
 * Redemande la liste des voix des contenus publiés (au plus une fois par `CONTENT_VOICES_REFRESH_MS`). Un appareil hors de
 * la famille (401, 403) n'en a aucune. Ne rejette jamais.
 */
export function refreshContentVoices(pendingKey?: string): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (contentLoading) return contentLoading;
  // Publication récente : la voix peut avoir été préparée depuis la dernière liste.
  const ttl = pendingKey && permitted.has(pendingKey) ? 5_000 : CONTENT_VOICES_REFRESH_MS;
  if (contentAskedAt > 0 && Date.now() - contentAskedAt < ttl) return Promise.resolve();
  contentAskedAt = Date.now();
  contentLoading = (async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(CONTENT_VOICES_URL, { cache: 'no-store', signal: controller.signal });
      const refused = response.status === 401 || response.status === 403;
      const body: unknown = response.ok ? await response.json() : refused ? { cles: [] } : null;
      const index = body as { cles?: unknown; autorisees?: unknown } | null;
      if (!adoptContentKeys(index?.cles)) return;
      permitted = new Set(Array.isArray(index?.autorisees)
        ? index.autorisees.filter((key: unknown) => typeof key === 'string' && KEY_PATTERN.test(key)) : []);
      try {
        window.localStorage.setItem(CONTENT_VOICES_STORAGE_KEY, JSON.stringify([...contentKeys]));
      } catch {
        /* stockage plein ou bloqué : la liste reste en mémoire */
      }
    } catch {
      /* hors ligne : on garde la liste connue */
    } finally {
      window.clearTimeout(timer);
      contentLoading = null;
    }
  })();
  return contentLoading;
}

/** Adresse du fichier de la phrase de cette clé : voix fixe de l'application d'abord, puis voix d'un contenu publié. */
function clipSrc(key: string): string | null {
  const file = files?.get(key);
  if (file) return `${AUDIO_BASE}${file}`;
  return contentKeys.has(key) ? `${CONTENT_VOICE_BASE}${key}` : null;
}

export function hasContentClip(key: string): boolean {
  return contentKeys.has(key);
}

function isManifest(value: unknown): value is AudioManifest {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as AudioManifest).version === 1 &&
    typeof (value as AudioManifest).fichiers === 'object' &&
    !Array.isArray((value as AudioManifest).fichiers) &&
    (value as AudioManifest).fichiers !== null
  );
}

function adopt(manifest: AudioManifest): boolean {
  const next = new Map<string, string>();
  const entries = Object.entries(manifest.fichiers);
  for (const [key, file] of entries) {
    // Un nom de fichier sûr seulement (clé hexadécimale + .mp3) : jamais de chemin arbitraire.
    if (/^[0-9a-f]{16}$/.test(key) && typeof file === 'string' && /^[0-9a-f]{16}\.mp3$/.test(file)) next.set(key, file);
  }
  if (entries.length > 0 && next.size === 0) return false;
  files = next;
  return true;
}

function storedManifest(): AudioManifest | null {
  try {
    const saved = window.localStorage.getItem(MANIFEST_STORAGE_KEY);
    const parsed: unknown = saved ? JSON.parse(saved) : null;
    return isManifest(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Reprend tout de suite (de façon synchrone) la copie du manifeste gardée par la visite précédente.
 * Sans cela, le premier énoncé d'un chargement (la ligne du compagnon à l'accueil, l'écran d'ouverture de la
 * rencontre) pouvait manquer : le réseau n'avait pas encore répondu. Renvoie vrai si la table
 * est connue. Sans copie (toute première visite), `speak()` attend le réseau (voir `whenAudioManifestReady`).
 */
export function hydrateAudioManifest(): boolean {
  if (files) return true;
  if (typeof window === 'undefined') return false;
  const saved = storedManifest();
  if (saved) adopt(saved);
  return files !== null;
}

// À l'import du module : les écrans qui parlent dès leur montage trouvent la table déjà prête.
hydrateAudioManifest();
hydrateContentVoices();

/**
 * Charge le manifeste du réseau (une fois par chargement de page) et en garde une copie pour le hors-ligne.
 * La copie reprise à l'import reste utilisée pendant ce temps ; sans réseau, on la garde.
 */
export function preloadAudioManifest(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (loading) return loading;
  if (refreshed) {
    void refreshContentVoices();
    return Promise.resolve();
  }
  if (lastFailureAt > 0 && Date.now() - lastFailureAt < RETRY_AFTER_MS) return Promise.resolve();
  loading = (async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(MANIFEST_URL, { cache: 'no-cache', signal: controller.signal });
      if (!response.ok) throw new Error(String(response.status));
      const manifest: unknown = await response.json();
      if (!isManifest(manifest) || !adopt(manifest)) throw new Error('manifeste invalide');
      refreshed = true;
      lastFailureAt = 0;
      void refreshContentVoices();
      try {
        window.localStorage.setItem(MANIFEST_STORAGE_KEY, JSON.stringify(manifest));
      } catch {
        /* stockage plein ou bloqué : le manifeste reste en mémoire */
      }
    } catch {
      lastFailureAt = Date.now();
      if (!files) {
        const saved = storedManifest();
        if (!saved || !adopt(saved)) files = new Map();
      }
    } finally {
      window.clearTimeout(timer);
      loading = null;
    }
  })();
  return loading;
}

/** La table des fichiers est connue (copie gardée ou réseau, même vide). */
export function isAudioManifestReady(): boolean {
  return files !== null;
}

/**
 * Résout dès que la table des fichiers est connue, au plus après `maxMs`.
 * Lance le chargement s'il n'est pas déjà en route. Ne rejette jamais.
 */
export function whenAudioManifestReady(maxMs: number = MANIFEST_WAIT_MS): Promise<void> {
  if (files) return Promise.resolve();
  const pending = preloadAudioManifest();
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, maxMs);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    pending.then(done, done);
  });
}

/** Adresses de tous les fichiers du manifeste, pour le pré-chargement hors ligne. */
export function allRecordedClips(): string[] {
  return files ? [...files.values()].map((file) => `${AUDIO_BASE}${file}`) : [];
}

/** Adresse du fichier enregistré de cette phrase, ou null (manifeste pas encore chargé, phrase sans fichier). */
export function recordedClipFor(text: string): string | null {
  return clipSrc(audioKey(text));
}

export { splitSentences };

/** Un morceau d'une lecture enregistrée : le fichier, et la phrase qu'il dit (pour le suivi visuel). */
export interface RecordedSegment {
  src: string;
  text: string;
}

/**
 * Morceaux à enchaîner pour lire ce texte avec les voix enregistrées, ou null.
 * Un écran assemble souvent deux phrases fixes (« Salut ! … » + « Mon but : … ») : si le texte se découpe
 * ENTIÈREMENT en phrases enregistrées, on les enchaîne (le moins de morceaux possible). S'il reste un morceau
 * sans fichier (un prénom, un nombre), on renvoie null : le lecteur recherchera les phrases séparément.
 */
export function recordedSegmentsFor(text: string): RecordedSegment[] | null {
  if ((files?.size ?? 0) === 0 && contentKeys.size === 0) return null;
  const whole = recordedClipFor(text);
  if (whole) return [{ src: whole, text }];
  const units = splitSentences(text);
  const n = units.length;
  if (n < 2 || n > 24) return null;
  const cover = shortestCover(units, (key) => clipSrc(key) !== null);
  return cover ? cover.map((segment) => ({ src: clipSrc(audioKey(segment))!, text: segment })) : null;
}

/** Les seuls fichiers de `recordedSegmentsFor`, dans l'ordre. */
export function recordedPlaylistFor(text: string): string[] | null {
  return recordedSegmentsFor(text)?.map((segment) => segment.src) ?? null;
}

/** Pour les tests : oublie le manifeste chargé (la copie gardée n'est reprise que par `hydrateAudioManifest`). */
export function resetAudioManifest(): void {
  files = null;
  contentKeys = new Set();
  permitted = new Set();
  contentLoading = null;
  contentAskedAt = 0;
  loading = null;
  refreshed = false;
  lastFailureAt = 0;
}

/** Un fichier (ou une suite de fichiers) est en cours de lecture : le pré-chargement hors ligne attend alors. */
export function isClipPlaying(): boolean {
  return current !== null || playlistToken !== null;
}

/* -------------------------------------------------------------------------- */
/* Lecture d'un fichier                                                         */
/* -------------------------------------------------------------------------- */

let current: { audio: HTMLAudioElement; url: string | null; controller: AbortController; startTimer: number; progressTimer?: number } | null = null;

/**
 * Délai avant de libérer l'adresse d'un fichier arrêté. Un élément audio va chercher sa source un instant APRÈS qu'on la lui donne :
 * si la lecture est refusée tout de suite (lecture automatique sans geste de l'enfant), libérer l'adresse sur-le-champ lui faisait
 * charger une adresse déjà révoquée (« Failed to load resource: ERR_FILE_NOT_FOUND blob: » dans la console).
 */
const REVOKE_AFTER_MS = 1000;

/** Arrête le fichier en cours (sans rien appeler en retour). */
function stopCurrentAudio(): void {
  if (!current) return;
  const { audio, url, controller, startTimer, progressTimer } = current;
  current = null;
  window.clearInterval(progressTimer);
  window.clearTimeout(startTimer);
  controller.abort();
  detachClipVoice(audio);
  audio.ontimeupdate = null;
  audio.onended = null;
  audio.onerror = null;
  if (!audio.paused) audio.pause();
  if (url) window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}

/** Arrête la lecture enregistrée : le fichier en cours et la suite de fichiers s'il y en a une. */
export function stopClip(): void {
  playlistToken = null;
  if (typeof window !== 'undefined') window.clearTimeout(pauseTimer);
  stopCurrentAudio();
}

/**
 * Enchaîne plusieurs fichiers enregistrés (une phrase après l'autre). Mêmes rappels que `playClip` :
 * `onFail(index)` dès que le morceau `index` échoue.
 */
export function playClips(
  srcs: string[],
  options: { recordedOnly?: boolean; rate?: number; pauseMs?: (index: number) => number; onProgress?: (index: number, fraction: number) => void; onStart?: () => void; onEnd?: () => void; onFail?: (index: number) => void }
): void {
  window.clearTimeout(pauseTimer);
  const token = {};
  playlistToken = token;
  const next = (index: number) => {
    if (playlistToken !== token) return;
    if (index >= srcs.length) {
      playlistToken = null;
      options.onEnd?.();
      return;
    }
    playClip(srcs[index], {
      recordedOnly: options.recordedOnly,
      rate: options.rate,
      onStart: index === 0 ? options.onStart : undefined,
      onProgress: options.onProgress && (fraction => options.onProgress?.(index, fraction)),
      onEnd: () => {
        const pause = options.pauseMs?.(index);
        if (pause && index + 1 < srcs.length) {
          pauseTimer = window.setTimeout(() => next(index + 1), pause);
        } else next(index + 1);
      },
      onFail: () => {
        if (playlistToken !== token) return;
        playlistToken = null;
        options.onFail?.(index);
      },
    });
  };
  next(0);
}

let pauseTimer: number | undefined;
let playlistToken: object | null = null;

/**
 * Joue un fichier enregistré. `onStart` quand le son part, `onEnd` à la fin, `onFail` si le fichier
 * est introuvable ou si le navigateur refuse la lecture.
 * `rate` suit les préférences de lecture (0,95 = vitesse normale).
 */
export function playClip(
  src: string,
  { rate = 0.95, onProgress, onStart, onEnd, onFail, recordedOnly }: { recordedOnly?: boolean; rate?: number; onProgress?: (fraction: number) => void; onStart?: () => void; onEnd?: () => void; onFail?: () => void }
): void {
  stopCurrentAudio();
  const audio = new Audio();
  const controller = new AbortController();
  const still = () => current?.audio === audio;
  const fail = () => {
    if (!still()) return;
    stopCurrentAudio();
    onFail?.();
  };
  const family = src.startsWith(CONTENT_VOICE_BASE);
  const key = family ? src.slice(CONTENT_VOICE_BASE.length) : null;
  const startTimer = window.setTimeout(fail, family ? 18000 : 5000);
  current = { audio, url: null, controller, startTimer };

  void (async () => {
    try {
      if (key && !contentKeys.has(key)) {
        await refreshContentVoices(key);
        if (!still()) return;
        if (!contentKeys.has(key) && !permitted.has(key)) return fail();
      }
      const known = key && contentKeys.has(key);
      // Démarrage automatique de l'anglais : aucun crédit pour un extrait absent.
      if (family && recordedOnly && !known) return fail();
      const prepare = () => fetch(src, { method: 'POST', signal: controller.signal, cache: 'no-store' });
      let response = family && !known ? await prepare() : await fetch(src, { signal: controller.signal });
      if (known && !recordedOnly && response.status === 404 && still()) response = await prepare();
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      if (!still()) return;
      if (key && permitted.delete(key)) contentKeys.add(key);
      const url = URL.createObjectURL(blob);
      if (current) current.url = url;
      // La bouche de Cap suit le volume réel de ce fichier (calcul hors ligne, la lecture n'est pas touchée).
      attachClipVoice(audio, src, blob);
      audio.src = url;
      audio.playbackRate = Math.min(2, Math.max(0.5, rate / 0.95));
      audio.onended = () => {
        if (!still()) return;
        stopCurrentAudio();
        onEnd?.();
      };
      audio.onerror = fail;
      await audio.play();
      window.clearTimeout(startTimer);
      if (!still()) return;
      onStart?.();
      if (onProgress && current?.audio === audio) {
        // timeupdate seul peut arriver un mot trop tard. Chaque relevé utilise
        // la position réelle du fichier, même au ralenti ou en cas de blocage.
        const update = () => {
          if (still() && Number.isFinite(audio.duration) && audio.duration > 0) onProgress(speechProgress(audio));
        };
        audio.ontimeupdate = update;
        current.progressTimer = window.setInterval(update, 65);
        update();
      }
    } catch {
      fail();
    }
  })();
}
