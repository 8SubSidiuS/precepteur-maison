'use client';

import { MotionConfig } from 'framer-motion';
import type { ReactNode } from 'react';
import { useCalmMotion } from '@/ui/hooks';

/**
 * Mouvement réduit (système ou réglage Confort) : rien ne glisse, ne grandit, ne tourne ni ne rebondit, mais ce qui apparaît le fait
 * en un fondu court au lieu de surgir d'un coup. `useMotionTokens` donne alors des durées courtes ; ici, framer-motion saute
 * toutes les transformations (`x`, `y`, `scale`, `rotate`, mises en page) et ne garde que l'opacité et les couleurs, même dans un
 * composant qui n'a pas prévu de variante calme. Sans mouvement réduit, rien ne change (`never` est le réglage par défaut).
 */
export function CalmMotionConfig({ children }: { children: ReactNode }) {
  const calm = useCalmMotion();
  return <MotionConfig reducedMotion={calm ? 'always' : 'never'}>{children}</MotionConfig>;
}
