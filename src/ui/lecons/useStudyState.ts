'use client';
import { useState } from 'react';
import { useToolDraft } from '@/ui/outils/useToolDraft';

/** Only a child's assigned step has a work key. Author previews stay ephemeral. */
export function useStudyState<T>(
  workKey: string | undefined,
  part: string,
  initial: T,
  valid: (v: unknown) => v is T
) {
  const [local, setLocal] = useState(initial);
  const [saved, setSaved] = useToolDraft('support/' + workKey + '/' + part, initial, valid);
  return workKey ? ([saved, setSaved] as const) : ([local, setLocal] as const);
}
