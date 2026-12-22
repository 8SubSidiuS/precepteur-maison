import { getProgrammingActivity } from '@/engines/programming';

const ANCIEN_RAPPEL_FIXE = 'Le quai a changé : peux-tu adapter ton programme ?';
export const RAPPEL_REPORT = 'Tu peux reporter cette activité sans perdre ton travail.';

export function projectEchoPrompt(activityId: string): string | undefined {
  const activity = getProgrammingActivity(activityId);
  return activity && getProgrammingActivity(activity.delayedVariantId)?.instruction;
}

export function projectEchoReading(activityId: string, storedPrompt: string) {
  const candidate = projectEchoPrompt(activityId);
  const recorded = candidate !== undefined && (storedPrompt === ANCIEN_RAPPEL_FIXE || storedPrompt === candidate);
  const prompt = recorded ? candidate : storedPrompt;
  return {
    prompt,
    recorded,
    speech: prompt.includes(RAPPEL_REPORT) ? prompt : `${prompt} ${RAPPEL_REPORT}`,
  };
}
