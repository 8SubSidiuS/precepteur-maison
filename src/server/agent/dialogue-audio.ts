import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { z } from 'zod';
import type { listening, lessonSpeechRequest } from '@/engines/lesson-visual/activities/schema';
import { spokenLine } from '@/engines/lesson-visual/activities/dictation';
import { speechRequestFor } from '@/engines/lesson-visual/activities/listening';
import { withVoicePauses } from './voice-pauses';
import { fetchVoiceBytes, VoiceError } from './elevenlabs';
import { ensureVoiceFile, readVoiceFile, voiceGeneration } from './voice-cache';

type Line = z.infer<typeof lessonSpeechRequest>;
type Listening = z.infer<typeof listening>;
const model = 'eleven_flash_v2_5';
const format = 'pcm_24000';
const maxPcmBytes = 2 * 1024 * 1024;
const prefixSize = 36; // Private recording reference, followed by a WAV.
const voices = (process.env.PRECEPTEUR_ENGLISH_VOICES ?? '').split(',');
const frenchVoices = (process.env.PRECEPTEUR_FRENCH_VOICES ?? '').split(',');

function recording(line: Line, legacy = false) {
  const slot = line.voice_slot ?? 0;
  const voiceLanguage = line.voice_language ?? line.language;
  const voice = (voiceLanguage === 'fr-FR' && frenchVoices[slot]) || voices[slot];
  const source = spokenLine(line).normalize('NFC');
  const text = legacy ? source : withVoicePauses(source, line.language, line.pause_between_sentences_ms);
  const hash = (parts: string[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
  return {
    voice, text, language: line.language.split('-')[0],
    bundledId: hash([model, format, voice, line.language, text]),
    // Keep references playable if the provider's future models or voice IDs change.
    privateId: hash([String(slot), voiceLanguage, line.language, text]),
  };
}

export function dialogueFile(line: Line): string {
  return recording(line).privateId + '.dialogue';
}

async function bundledAudio(id: string) {
  try {
    return await readFile(path.join(process.cwd(), 'public/audio/dialogues', id + '.wav'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function privateAudio(id: string) {
  const bytes = await readVoiceFile(id + '.dialogue', prefixSize + 44 + maxPcmBytes);
  if (!bytes || bytes.length <= prefixSize + 44 || bytes.toString('ascii', prefixSize, prefixSize + 4) !== 'RIFF' ||
      bytes.readUInt32LE(prefixSize + 40) !== bytes.length - prefixSize - 44) return null;
  return bytes;
}

export async function readDialogueAudio(line: Line): Promise<Buffer | null> {
  const { bundledId, privateId } = recording(line);
  if (line.recording_id) {
    const bytes = await privateAudio(privateId);
    if (bytes && bytes.toString('ascii', 0, prefixSize) === line.recording_id) return bytes.subarray(prefixSize);
  }
  const bundle = await bundledAudio(bundledId);
  if (bundle || line.pause_between_sentences_ms !== undefined) return bundle;
  // Les références publiées avant les pauses restent lisibles, avec leur texte et leur rôle exacts.
  const legacy = recording(line, true);
  if (legacy.privateId === privateId) return null;
  if (line.recording_id) {
    const bytes = await privateAudio(legacy.privateId);
    if (bytes && bytes.toString('ascii', 0, prefixSize) === line.recording_id) return bytes.subarray(prefixSize);
  }
  return bundledAudio(legacy.bundledId);
}

/** A published line can use an existing recording even without a recording_id.
 * This is the cache hit of publishedDialogueAudio. Never start a paid request here. */
export async function hasPublishedDialogue(line: Line) {
  return !!(await readDialogueAudio(line) ?? await privateAudio(recording(line).privateId));
}

function pcmToWav(pcm: Buffer) {
  if (pcm.length < 2 || pcm.length % 2 !== 0) throw new VoiceError('unavailable');
  const header = Buffer.alloc(44);
  header.write('RIFF');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // Linear PCM, one channel.
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(24000, 24);
  header.writeUInt32LE(48000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

type Phase = <T>(run: () => Promise<T>) => Promise<T>;

async function prepareRecording(spec: ReturnType<typeof recording>, generation: string, phase: Phase) {
  return ensureVoiceFile({
    id: spec.privateId, extension: 'dialogue', generation,
    read: () => privateAudio(spec.privateId),
    start: start => phase(async () => ({ response: start() })),
    generate: async (key, timeout) => {
      const payload = { text: spec.text, language_code: spec.language, model_id: model };
      const pcm = await fetchVoiceBytes(payload, spec.voice, key, timeout, format, 'audio/pcm', maxPcmBytes);
      return Buffer.concat([Buffer.from(randomUUID(), 'ascii'), pcmToWav(pcm)]);
    },
  });
}

/** Réservé à une réplique retrouvée dans un document publié pour cet appareil. */
export async function publishedDialogueAudio(line: Line, generation: string, phase: Phase) {
  return (await prepareRecording(recording(line), generation, phase)).subarray(prefixSize);
}

export async function generateListeningAudio(activity: Listening, phase: Phase) {
  const generation = await phase(voiceGeneration);
  const lines: Listening['lines'] = [];
  for (const index of activity.lines.keys()) {
    const { recording_id: _previous, ...phrase } = activity.lines[index];
    const spec = recording(speechRequestFor(activity.lines, index));
    if (await bundledAudio(spec.bundledId)) {
      lines.push(phrase);
      continue;
    }
    const bytes = await prepareRecording(spec, generation, phase);
    lines.push({ ...phrase, recording_id: bytes.toString('ascii', 0, prefixSize) });
  }
  return phase(async () => ({ activity: { ...activity, lines } }));
}
