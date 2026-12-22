import { z } from 'zod';
import { studyImageId } from '@/shared/agent/study-image';
import { studyDocuments, type StudySupportSource } from '@/shared/agent/study-support';
import type { Draft, AgentData } from './storage';

export function imageIds(sources: readonly StudySupportSource[]) {
  return [
    ...new Set(
      sources.flatMap((s) =>
        s.support
          ? studyDocuments(s.support).flatMap((d) =>
              d.content.type === 'image'
                ? [d.content.asset]
                : d.content.type === 'frame_sequence'
                  ? d.content.frames.map((f) => f.asset)
                  : []
            )
          : []
      )
    ),
  ];
}
const grant = z.object({
  id: z.string(),
  child: z.string(),
  release: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  steps: z.array(z.object({ work: z.string(), assets: z.array(studyImageId) })),
});
export const imageGrants = z.array(grant);
export type ImageGrant = z.infer<typeof grant>;
function grantOf(d: Draft): ImageGrant | undefined {
  const e = d.delivery;
  if (d.status !== 'published' || e?.status !== 'published' || e.child !== d.child) return;
  const steps = (
    e.lesson?.stopovers.map((s) => ({
      work: e.lesson!.lessonId + '/' + s.stopoverNumber,
      assets: imageIds([s]),
    })) ??
    e.mission?.steps.map((s) => ({
      work: 'devoir/' + e.mission!.missionId + '/' + s.stepNumber,
      assets: imageIds([s]),
    })) ??
    []
  ).filter((s) => s.assets.length > 0);
  if (steps.length) return { id: d.id, child: d.child, release: e.release_on, steps };
}
export function updateImageGrant(data: AgentData, d: Draft) {
  const fresh = grantOf(d);
  if (!data.studyImages && !fresh) return;
  data.studyImages = (data.studyImages ?? []).filter((g) => g.id !== d.id);
  if (fresh) data.studyImages.push(fresh);
}
export function imageRecipient(
  data: AgentData,
  scope: string[] | null,
  today: string,
  asset: string,
  work?: string
) {
  // A live withdrawal or reschedule takes precedence over the retained minimal permission.
  const live = new Set(data.drafts.map((d) => d.id));
  const grants = [
    ...(data.studyImages ?? []).filter((g) => !live.has(g.id)),
    ...data.drafts.flatMap((d) => grantOf(d) ?? []),
  ];
  return grants.find(
    (g) =>
      g.release <= today &&
      (!scope || scope.includes(g.child)) &&
      g.steps.some((s) => (!work || s.work === work) && s.assets.includes(asset))
  )?.child;
}
