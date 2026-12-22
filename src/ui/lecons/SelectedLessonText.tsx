'use client';

import { useLayoutEffect } from 'react';
import { PassagePicker, usePassagePicker } from '@/ui/reading/PassagePicker';
import { useSelectedLessonText, type LessonTextDisplay } from './useSelectedLessonText';

/** Keep remains local; the separately opened form requires an explicit server preparation. */
export function SelectedLessonText({ display, onEngage }: {
  display: LessonTextDisplay;
  onEngage: (close: () => void) => () => void;
}) {
  const owner = useSelectedLessonText(display);
  const picker = usePassagePicker(owner.source, display.text, 'Le texte a changé. Choisis de nouveau ton passage.');
  useLayoutEffect(() => onEngage(owner.leave), [onEngage, owner]);
  return <PassagePicker picker={picker} compressed={display.compressed} />;
}
