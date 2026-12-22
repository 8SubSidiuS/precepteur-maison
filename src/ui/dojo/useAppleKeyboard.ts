'use client';

import { useSyncExternalStore } from 'react';
import { detectPlatform } from '@/ui/pwa/registration';

const subscribe = () => () => {};
const isApple = () => ['mac', 'ios'].includes(detectPlatform(navigator.userAgent));

/** Le serveur ne connaît pas le clavier. Afficher une seule combinaison après hydratation. */
export function useAppleKeyboard() {
  return useSyncExternalStore(subscribe, isApple, () => false);
}
