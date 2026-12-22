'use client';

export function stopPronunciation() {}

export function PronunciationButton({ lessonId, clipId, word, context }: {
  lessonId: string;
  clipId: string;
  /** Omettre dans le puzzle tant que lire le mot révélerait sa réponse. */
  word?: string;
  context?: string;
}) {
  return word ? <span lang="en">{word}</span> : null;
}
