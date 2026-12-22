import type { ActivityOf } from './schema';
type Rhythm = ActivityOf<'rhythm'>;
export function beatTimes(a: Rhythm) {
  let time = 0;
  return a.beats.map((duration) => {
    const start = time;
    time += (duration * 60) / a.bpm;
    return start;
  });
}
/** Le premier intervalle à retravailler, avec la même tolérance que la validation du rythme. */
export function firstRhythmMiss(a: Rhythm, taps: number[]) {
  const starts = beatTimes(a);
  for (let i = 1; i < starts.length && i < taps.length; i++) {
    const expected = starts[i] - starts[i - 1];
    const actual = (taps[i] - taps[i - 1]) / 1000;
    if (!Number.isFinite(actual) || Math.abs(actual - expected) > Math.max(0.13, 0.24 * expected)) {
      return { index: i, early: actual < expected };
    }
  }
  return null;
}
export function rhythmMatches(a: Rhythm, taps: number[]) {
  return taps.length === a.beats.length && firstRhythmMiss(a, taps) === null;
}
// Mono PCM, generated from the same onset times for the browser player and MCP audio preview.
export function rhythmWav(a: Rhythm) {
  const rate = 12000,
    onsets = beatTimes(a),
    duration = onsets[onsets.length - 1] + (a.beats[a.beats.length - 1] * 60) / a.bpm;
  const pcm = new Int16Array(Math.ceil(duration * rate));
  onsets.forEach((time, index) => {
    const pitch = a.notes ? 440 * 2 ** ((a.notes[index] - 69) / 12) : undefined;
    const start = Math.round(time * rate);
    const seconds = (a.beats[index] * 60) / a.bpm;
    const frames = Math.min(pcm.length - start, Math.round(seconds * rate));
    for (let i = 0; i < frames; i++) {
      const t = i / rate,
        phase = 2 * Math.PI * t;
      const wave =
        a.timbre === 'bell'
          ? Math.sin((pitch ?? 880) * phase) + 0.3 * Math.sin((pitch ?? 880) * 2.44 * phase)
          : a.timbre === 'reed'
            ? Math.sin((pitch ?? 330) * phase) + 0.45 * Math.sin(3 * (pitch ?? 330) * phase)
            : Math.sin(phase * ((pitch ?? 84) + 70 * Math.exp(-t * 18)));
      const sample =
        wave *
        Math.min(1, t * 220) *
        Math.min(1, (frames - i) / (rate * 0.04)) *
        Math.exp(-t * (a.timbre === 'drum' ? 16 : a.timbre === 'bell' ? 5 : 1.2)) *
        12500;
      pcm[start + i] = Math.max(-32767, Math.min(32767, pcm[start + i] + sample));
    }
  });
  return encodePcm(pcm,rate);
}
export function encodePcm(pcm:Int16Array,rate:number) {
  const bytes = new Uint8Array(44 + pcm.length * 2),
    view = new DataView(bytes.buffer);
  const str = (at: number, s: string) =>
    bytes.set(
      [...s].map((c) => c.charCodeAt(0)),
      at
    );
  str(0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  str(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, 2 * rate, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  str(36, 'data');
  view.setUint32(40, pcm.length * 2, true);
  pcm.forEach((s, i) => view.setInt16(44 + 2 * i, s, true));
  return bytes;
}
