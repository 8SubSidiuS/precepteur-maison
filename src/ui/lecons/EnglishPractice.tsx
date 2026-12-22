'use client';

import { useProfileStore } from '@/stores/useProfileStore';
import { normalizeEnglishAudioWord } from '@/shared/agent/english-pronunciation';
import { englishPracticeLines, englishPracticeWord } from '@/shared/agent/english-practice';
import type { FicheStopover } from '@/shared/agent/lesson-fiche';
import { VoiceParagraph } from '@/ui/reading/ReadingPassage';
import { ReadingText } from '@/ui/reading/ReadingText';
import { ReadAloudButton } from '@/ui/kit';
import { PronunciationButton } from './PronunciationButton';

type Lesson = {
  lessonId: string;
  subjectBridgeColor: string;
  pronunciation?: readonly { word: string; clipId: string }[];
};

export function practiceLines(lesson: Lesson, stop: FicheStopover) {
  return lesson.lessonId.startsWith('lecon-agent-')
    ? englishPracticeLines(stop) : [];
}

/** La série laisse une pause entre les phrases. Un enfant peut aussi isoler
 * un seul modèle, le réécouter et prendre tout son temps pour le répéter. */
export function EnglishPractice({ lines, number, autoRead }: {
  lines: string[]; number: number; autoRead?: boolean;
}) {
  if (!lines.length) return null;
  return (
    <div className="space-y-2 rounded-btn bg-accent-soft p-3 print:hidden">
      <details>
        <summary data-reading-navigation="" className="tap cursor-pointer py-1 text-sm font-medium">Lis et répète à ton rythme</summary>
        <ol className="divide-y divide-line">
          {lines.map(line => (
            <li key={line} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <VoiceParagraph className="min-w-0 flex-1 break-words" lang="en">
                <ReadingText text={line} lang="en" part />
              </VoiceParagraph>
              <ReadAloudButton text={line} language="en" label="Écouter" about={line} compact />
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

export function WordAudio({ lesson, word, hiddenWord }: { lesson: Lesson; word: string; hiddenWord?: boolean }) {
  if (lesson.subjectBridgeColor !== 'VIOLET_ANGLAIS') return null;
  const normalized = normalizeEnglishAudioWord(word);
  const clip = normalized && lesson.pronunciation?.find(entry => normalizeEnglishAudioWord(entry.word) === normalized);
  if (clip) return <PronunciationButton lessonId={lesson.lessonId} clipId={clip.clipId} word={hiddenWord ? undefined : word} />;
  if (!lesson.lessonId.startsWith('lecon-agent-') || !englishPracticeWord(word)) return null;
  return <ReadAloudButton text={word} language="en" label="Écouter le mot" about={hiddenWord ? undefined : word} className="print:hidden" />;
}
