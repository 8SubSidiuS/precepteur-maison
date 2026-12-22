'use client';

import { useLayoutEffect } from 'react';
import { PassagePicker, usePassagePicker } from '@/ui/reading/PassagePicker';
import { useSelectedFlashText, type FlashTextDisplay } from './useSelectedFlashText';

/** Explicit local excerpt of the question only; neither an answer nor a request to an AI. */
export function SelectedFlashText({ display, onEngage }: {
  display: FlashTextDisplay;
  onEngage: (close: () => void) => () => void;
}) {
  const owner = useSelectedFlashText(display);
  const picker = usePassagePicker(owner.source, display.text, 'La question a changé. Choisis de nouveau ton passage.');
  useLayoutEffect(() => onEngage(owner.leave), [onEngage, owner]);
  return <PassagePicker picker={picker} flash />;
}
