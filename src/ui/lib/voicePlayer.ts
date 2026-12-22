import english from '@/ui/lecons/prononciations-catalogue';
import vocabulary from '@/ui/outils/anglais/vocabulaire-catalogue';
import { CONTENT_VOICE_BASE, hasContentClip, playClips, recordedSegmentsFor, stopClip, type RecordedSegment } from './audioClips';
import { readingUnits } from '@/shared/agent/reading-voice';
import { normalizeSpokenText, voiceKey } from './audioKey';
import { synthesisText } from './synthesisText';

export const canPlayVoice = (): boolean => false;
export const stopVoice = stopClip;

const englishClips = new Map([...vocabulary.themes.flatMap(theme => theme.words), ...english.clips]
  .map(({ word, clipId }) => [word.toLowerCase(), { word, clipId }] as const));

function bundledEnglish(text: string) {
  return englishClips.get(text.trim().toLowerCase());
}

export function hasLocalVoice(text: string, lang: string) {
  if (/^en(?:-|$)/i.test(lang)) return !!bundledEnglish(text);
  return !!recordedSegmentsFor(text)?.every(segment => !segment.src.startsWith(CONTENT_VOICE_BASE));
}

export interface VoiceOptions {
  rate: number;
  language: string;
  detectLanguage?: boolean;
  localOnly?: boolean;
  recordedOnly?: boolean;
  /** Extraits distincts d’une même lecture, y compris les réponses sans ponctuation. */
  parts?: readonly string[];
  partLanguages?: readonly (string|undefined)[];
  onStart: () => void;
  onWord: (index: number, length: number) => void;
  onEnd: () => void;
  onFail: () => void;
}

type Segment = RecordedSegment & { english?: boolean; gapBefore?: boolean };

function segmentsFor(text: string, language?: string): Segment[] {
  const units = [...readingUnits(text, language)];
  const known = !units.some(u => u.gapBefore || u.language==='en') && (!language || /^fr(?:-|$)/i.test(language)) && recordedSegmentsFor(text);
  // Un ancien cache familial peut encore inclure une narration française de l'anglais.
  if (known && units.every(unit => unit.language === 'fr')) return known;
  // Hors connexion ou pendant la préparation, garder la narration intégrée entière.
  if (known && known.every(clip => !clip.src.startsWith(CONTENT_VOICE_BASE)) &&
      units.some(unit => unit.language === 'fr' ? !recordedSegmentsFor(unit.sentence)
        : !bundledEnglish(unit.sentence) && !hasContentClip(voiceKey(unit.sentence, unit.language)))) return known;
  const result: Segment[] = [];
  for (let i = 0; i < units.length;) {
    const { sentence, language: lang, gapBefore } = units[i];
    // Une introduction enregistrée peut elle-même contenir plusieurs phrases.
    let end = i;
    while (end < i + 8 && units[end]?.language === 'fr' && (end === i || !units[end].gapBefore)) end++;
    let clips: RecordedSegment[] | null = null;
    while (end > i) {
      clips = recordedSegmentsFor(units.slice(i, end).map(unit => unit.sentence).join(' '));
      if (clips) break;
      end--;
    }
    if (clips) {
      result.push({ ...clips[0], gapBefore }, ...clips.slice(1));
      i = end;
      continue;
    }
    const clip = lang === 'en' && bundledEnglish(sentence);
    const src = clip ? '/audio/en/' + clip.clipId + '.mp3' : CONTENT_VOICE_BASE + voiceKey(sentence, lang);
    result.push({ text: sentence, src, english: lang === 'en', gapBefore });
    i++;
  }
  return result;
}

/** Le découpage d'un enregistrement normalise accents, espaces et signes de calcul.
 * Conserver les indices du texte affiché, y compris si plusieurs extraits se répètent. */
export function recordedWordRanges(text: string, segments: readonly Pick<Segment, 'text'>[]) {
  const source = synthesisText(text);
  let compact = '';
  const offsets: { start: number; end: number }[] = [];
  for (const token of source.text.matchAll(/\S\p{M}*/gu)) {
    const letters = normalizeSpokenText(token[0]);
    compact += letters;
    const range = source.sourceRange(token.index, token[0].length);
    if (range) for (let i = 0; i < letters.length; i++) offsets.push(range);
  }
  let cursor = 0;
  return segments.map(segment => {
    const sentence = normalizeSpokenText(segment.text);
    const key = sentence.replace(/\s/gu, '');
    const at = compact.indexOf(key, cursor);
    if (!key || at < 0) return [];
    cursor = at;
    return Array.from(sentence.matchAll(/\S+/gu), word => {
      const first = offsets[cursor];
      cursor += word[0].length;
      const last = offsets[cursor - 1];
      return { index: first.start, length: last.end - first.start, fraction: word.index / sentence.length };
    });
  });
}

export function playVoice(text: string, options: VoiceOptions) {
  const { language, localOnly, rate, onStart, onEnd, onFail } = options;
  if (localOnly && !hasLocalVoice(text, language)) return onFail();
  const declared = options.detectLanguage ? undefined : language;
  const segments = options.parts
    ? options.parts.flatMap((part,i) => segmentsFor(part, options.partLanguages?.[i] ?? declared))
    : segmentsFor(text, declared);
  if (!segments.length || (localOnly && segments.some(s => s.src.startsWith(CONTENT_VOICE_BASE)))) return onFail();
  const ranges = recordedWordRanges(text, segments);
  let last = -1;
  playClips(segments.map(segment => segment.src), {
    rate, onStart, onEnd, onFail, recordedOnly: options.recordedOnly,
    pauseMs: index => segments[index + 1]?.gapBefore ? 1600 : segments[index].english ? 900 : 0,
    onProgress(index, fraction) {
      const word = ranges[index]?.findLast(item => item.fraction <= fraction);
      if (word && word.index > last) {
        last = word.index;
        options.onWord(word.index, word.length);
      }
    },
  });
}
