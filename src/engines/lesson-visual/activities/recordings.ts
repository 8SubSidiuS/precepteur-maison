export const recordingKeys = ['flute', 'violin', 'clarinet', 'ode'] as const;
export type RecordingKey = (typeof recordingKeys)[number];
const collection = 'University of Iowa Musical Instrument Samples';
export const recordings = {
  flute: {
    title: 'Flûte traversière',
    credit: 'Sonja Feig · ' + collection,
    source: 'https://theremin.music.uiowa.edu/MISflute.html',
    duration: 2.325,
  },
  violin: {
    title: 'Violon à l’archet',
    credit: 'Josue Jean-Francois · ' + collection,
    source: 'https://theremin.music.uiowa.edu/MISviolin.html',
    duration: 4.685,
  },
  clarinet: {
    title: 'Clarinette en si bémol',
    credit: 'Christine Bellomy · ' + collection,
    source: 'https://theremin.music.uiowa.edu/MISBbclarinet.html',
    duration: 2.205,
  },
  ode: {
    title: 'Hymne à la joie · début du thème',
    credit:
      'L. van Beethoven · arrangement pédagogique Précepteur à partir de la flûte de Sonja Feig, ' + collection,
    source: 'https://theremin.music.uiowa.edu/MISflute.html',
    duration: 16,
  },
} as const;
export const recordingPath = (key: RecordingKey) => '/audio/instruments/' + key + '.wav';

export type RecordingExcerpt = { start_seconds: number; end_seconds: number };
type TrackRange = { clip: RecordingKey; excerpt?: RecordingExcerpt };

export function trackDuration(track: TrackRange) {
  return track.excerpt
    ? (Math.round(track.excerpt.end_seconds * 1000) - Math.round(track.excerpt.start_seconds * 1000)) / 1000
    : recordings[track.clip].duration;
}

export function trackKey(track: TrackRange) {
  return [track.clip, track.excerpt?.start_seconds ?? 0, track.excerpt?.end_seconds ?? recordings[track.clip].duration].join(':');
}

/** The four bundled instruments use canonical PCM WAV headers. Cut complete sample frames so native
 * seeking, replay, and the MCP media block all use the same local timeline. */
export function excerptWav(bytes: Uint8Array, excerpt: RecordingExcerpt): Uint8Array<ArrayBuffer> {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 44 || header.getUint32(0) !== 0x52494646 || header.getUint32(8) !== 0x57415645 ||
      header.getUint32(12) !== 0x666d7420 || header.getUint32(16, true) !== 16 || header.getUint16(20, true) !== 1 ||
      header.getUint32(36) !== 0x64617461 || header.getUint32(40, true) !== bytes.length - 44) {
    throw new Error('Enregistrement WAV illisible.');
  }
  const sampleRate = header.getUint32(24, true), frameBytes = header.getUint16(32, true);
  const first = Math.round(excerpt.start_seconds * sampleRate) * frameBytes;
  const end = Math.round(excerpt.end_seconds * sampleRate) * frameBytes;
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(end) || first < 0 || first >= end || end > bytes.length - 44) {
    throw new Error('Passage hors de l’enregistrement.');
  }
  const result = new Uint8Array(44 + end - first);
  result.set(bytes.subarray(0, 44));
  result.set(bytes.subarray(44 + first, 44 + end), 44);
  const view = new DataView(result.buffer);
  view.setUint32(4, result.length - 8, true);
  view.setUint32(40, result.length - 44, true);
  return result;
}
