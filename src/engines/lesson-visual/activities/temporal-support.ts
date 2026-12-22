import { z } from 'zod';
import { text } from '@/shared/agent/plain-text';
import { studyImageId } from '@/shared/agent/study-image';
import { noteLabel, svg, line } from '../drawing';
import { encodePcm } from './music';

const note = z
  .object({
    pitch: z.enum(['do', 'ré', 'mi', 'fa', 'sol', 'la', 'si', 'do aigu', 'silence']),
    beats: z.enum(['0.5', '1', '2', '4']),
    syllable: text(26).optional(),
  })
  .strict();
export const studyScore = z
  .object({
    type: z.literal('score'),
    bpm: z.number().int().min(45).max(160),
    voices: z
      .array(z.object({ name: text(40), notes: z.array(note).min(1).max(24) }).strict())
      .min(1)
      .max(3),
  })
  .strict()
  .refine(
    (s) =>
      new Set(s.voices.map((v) => v.name)).size === s.voices.length &&
      s.voices.every((v) => v.notes.reduce((n, t) => n + Number(t.beats), 0) <= 32),
    'Les voix ont des noms distincts et durent au plus 32 pulsations.'
  );
export type Score = z.infer<typeof studyScore>;
const scale = [60, 62, 64, 65, 67, 69, 71, 72];
const pitchNames = note.shape.pitch.options;
export function scoreNotes(s: Score) {
  return s.voices.map((v) => {
    let beat = 0;
    return v.notes.map((n) => {
      const start = beat;
      beat += Number(n.beats);
      return { ...n, start, end: beat, degree: pitchNames.indexOf(n.pitch) };
    });
  });
}
export function scoreDrawing(s: Score, at?: number) {
  const voices = scoreNotes(s),
    total = Math.max(...voices.map((v) => v.at(-1)!.end));
  // Four beats per row keep the note heads and lyrics legible on a phone.
  const rows = Math.ceil(total / 4);
  const parts: string[] = [];
  for (let row = 0; row < rows; row++)
    voices.forEach((voice, i) => {
      const top = 18 + (row * voices.length + i) * 93;
      parts.push(
        noteLabel(
          175,
          top,
          s.voices[i].name +
            ' · pulsations ' +
            (4 * row + 1) +
            ' à ' +
            Math.min(4 * row + 4, Math.ceil(total))
        )
      );
      for (let l = 0; l < 5; l++) parts.push(line(12, top + 13 + l * 6, 348, top + 13 + l * 6, '#75838c'));
      voice
        .filter((n) => n.start < row * 4 + 4 && n.end > row * 4)
        .forEach((n) => {
          const x = 23 + 79 * (Math.max(n.start, row * 4) - row * 4),
            y = top + 43 - 3 * n.degree;
          const active = at !== undefined && at >= n.start && at < n.end;
          if (active)
            parts.push(
              '<rect x="' +
                (x - 8) +
                '" y="' +
                (top + 8) +
                '" width="20" height="50" rx="4" fill="#ffd25a" opacity=".65"/>'
            );
          if (n.pitch === 'silence') {
            parts.push(noteLabel(x, top + 31, '𝄽'));
          } else {
            if (n.degree === 0) parts.push(line(x - 7, y, x + 7, y));
            parts.push(
              '<ellipse cx="' +
                x +
                '" cy="' +
                y +
                '" rx="5" ry="3.3" fill="' +
                (Number(n.beats) >= 2 ? 'white' : '#183747') +
                '" stroke="#183747"/>'
            );
            if (n.beats !== '4') parts.push(line(x + 4, y, x + 4, y - 16));
            if (n.beats === '0.5') parts.push(line(x + 4, y - 16, x + 10, y - 10));
          }
          parts.push(noteLabel(x, top + 59, n.pitch, '#213b47', 10));
          if (n.syllable) parts.push(noteLabel(x, top + 74, n.syllable, '#213b47', 10));
        });
    });
  return svg(rows * voices.length * 93 + 12, parts);
}
export function scoreWav(s: Score, solo?: number) {
  const voices = scoreNotes(s),
    rate = 12000;
  const seconds = 60 / s.bpm;
  const pcm = new Int16Array(Math.ceil(Math.max(...voices.map((v) => v.at(-1)!.end)) * seconds * rate));
  voices.forEach((voice, i) => {
    if (solo !== undefined && solo !== i) return;
    voice.forEach((n) => {
      if (n.pitch === 'silence') return;
      const start = Math.round(n.start * seconds * rate),
        end = Math.round(n.end * seconds * rate);
      const freq = 440 * 2 ** ((scale[n.degree] - 69) / 12);
      for (let frame = start; frame < Math.min(pcm.length, end); frame++) {
        const t = (frame - start) / rate,
          phase = 2 * Math.PI * freq * t;
        const wave = Math.sin(phase) + 0.17 * Math.sin((i + 2) * phase);
        pcm[frame] += Math.round(7500 * wave * Math.min(1, t * 90, ((end - frame) / rate) * 35));
      }
    });
  });
  return encodePcm(pcm, rate);
}
export const studySequence = z
  .object({
    type: z.literal('frame_sequence'),
    frames: z
      .array(
        z
          .object({
            asset: studyImageId,
            time: z.number().min(0).max(300),
            caption: text(180),
            description: text(450),
          })
          .strict()
      )
      .min(2)
      .max(12),
  })
  .strict()
  .refine(
    (a) => a.frames[0].time === 0 && a.frames.every((f, i) => !i || f.time > a.frames[i - 1].time),
    'Commencer à zéro et donner des instants successifs en secondes.'
  );
export type FrameSequence = z.infer<typeof studySequence>;
