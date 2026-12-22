import type { ActivityOf } from './schema';

type Lines = ActivityOf<'listening'>['lines'];

export const LANGUAGE_LABELS: Record<Lines[number]['language'], string> = {
  'fr-FR': 'français', 'en-GB': 'anglais', 'es-ES': 'espagnol', 'de-DE': 'allemand',
  'it-IT': 'italien', 'pt-PT': 'portugais', 'el-GR': 'grec',
};

export function dialogueRoles(lines: Lines): string[] {
  return [...new Set(lines.flatMap(line => line.speaker ? [line.speaker.normalize('NFC')] : []))];
}

/** Keep the same voice when a speaker switches languages. The display label is never spoken as part of the line. */
export function speechRequestFor(lines: Lines, index: number): Omit<Lines[number], 'speaker' | 'pause_after_ms'> & { voice_slot?: number; voice_language?: Lines[number]['language'] } {
  const { speaker, pause_after_ms: _pause, ...phrase } = lines[index];
  if (!speaker) return phrase;
  const role = speaker.normalize('NFC');
  const first = lines.find(line => line.speaker?.normalize('NFC') === role)!;
  return { ...phrase, voice_slot: dialogueRoles(lines).indexOf(role),
    ...(first.language !== phrase.language ? { voice_language: first.language } : {}) };
}

export function linePauseMs(line: Lines[number]): number {
  return line.pause_after_ms ?? (line.language === 'en-GB' ? 1500 : 350);
}

/** In continuous playback, the player only schedules a pause before another line. */
export function sequencePauseMs(lines: Lines, index: number, repeat: boolean): number | null {
  if (index + 1 >= lines.length) return null;
  return Math.max(linePauseMs(lines[index]), repeat ? 3000 : 0);
}

/** Text after « Écouter » on the child's button and in the author's initial preview. */
export function listeningLabel(lines: Lines, index: number) {
  const { language, speaker } = lines[index];
  if (speaker) return 'la réplique ' + (index + 1) + ' · ' + speaker + ' (' + LANGUAGE_LABELS[language] + ')';
  const multiple = lines.length > 1;
  const label = multiple ? 'la phrase ' + (index + 1) : 'la phrase';
  return multiple || language !== 'fr-FR' ? label + ' (' + LANGUAGE_LABELS[language] + ')' : label;
}
