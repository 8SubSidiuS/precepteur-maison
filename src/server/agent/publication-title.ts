import { draftSubjectLabel } from '@/shared/agent/college-subjects';
import { titleWithPart } from '@/shared/family-homework';
import type { Draft } from './storage';

export const draftTitle = (d: Draft) => 'title' in d.payload ? d.payload.title : titleWithPart(d.payload.chapter_title, d.payload.part);

export function words(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/œ/g, 'oe')
    .match(/\p{L}+|\p{N}+/gu) ?? [];
}

// Group only comparable subjects. A matching title does not establish a replacement.
export function titleKey(d: Draft) {
  const title = words(draftTitle(d)).join(' ');
  return title ? JSON.stringify([d.kind, d.payload.subject, draftSubjectLabel(d.payload), title]) : undefined;
}
