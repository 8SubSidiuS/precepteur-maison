import type { Draft } from './storage';

/** Keep this metadata outside the strict lesson format used by older devices. */
export function declaredChapterId(draft: Draft) {
  const part = draft.payload && 'part' in draft.payload ? draft.payload.part : undefined;
  return draft.kind === 'lesson' && draft.delivery?.lesson?.part ? part?.chapter_id?.toLowerCase() : undefined;
}

export function publishedLessonId(draftId: string) {
  return `lecon-agent-${draftId}`;
}

/** Les mêmes conditions de disponibilité pour la famille et pour le cartable du MCP. */
export function releasedLesson(draft: Draft, today: string) {
  const { delivery } = draft;
  return draft.kind === 'lesson' && draft.status === 'published' && delivery?.status === 'published' &&
    delivery.child === draft.child && delivery.release_on <= today ? delivery.lesson : undefined;
}
