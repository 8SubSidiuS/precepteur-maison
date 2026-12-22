import type { z } from 'zod';
import type { lessonSpeechRequest } from '@/engines/lesson-visual/activities/schema';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { lessonAccess } from '@/server/famille/lesson-access';
import { deliveryDialogues, familyNames, visibleDeliveries } from './content-voice';
import { publishedDialogueAudio, readDialogueAudio } from './dialogue-audio';
import { withAgentLifecycle } from './lifecycle';
import { transaction } from './storage';
import { voiceGeneration } from './voice-cache';

type Line = z.infer<typeof lessonSpeechRequest>;
export class MissingDialogueRecording extends Error {}

/** Une requête libre ou une prévisualisation ne peut jamais déclencher une synthèse payante. */
async function publishedLine(request: Request, asked: Line) {
  const { scope } = await lessonAccess(request);
  if (scope instanceof Response) return;
  const names = await familyNames();
  const today = localIsoDay(new Date());
  return transaction(data => {
    for (const delivery of visibleDeliveries(data, scope, today)) {
      for (const line of deliveryDialogues(delivery, names)) {
        if (line.text === asked.text && line.spoken_text === asked.spoken_text && line.language === asked.language &&
            line.voice_slot === asked.voice_slot && line.voice_language === asked.voice_language &&
            line.pause_between_sentences_ms === asked.pause_between_sentences_ms &&
            line.recording_id === asked.recording_id) return line;
      }
    }
  }, { write: false });
}

export async function lessonSpeech(line: Line, request?: Request): Promise<Buffer> {
  const recording = await readDialogueAudio(line);
  if (recording) return recording;
  if (!request) throw new MissingDialogueRecording();
  const snapshot = await withAgentLifecycle(async () => {
    const published = await publishedLine(request, line);
    return published && { published, generation: await voiceGeneration() };
  });
  if (!snapshot) throw new MissingDialogueRecording();
  const bytes = await publishedDialogueAudio(snapshot.published, snapshot.generation, withAgentLifecycle);
  if (!(await withAgentLifecycle(() => publishedLine(request, line)))) throw new MissingDialogueRecording();
  return bytes;
}
