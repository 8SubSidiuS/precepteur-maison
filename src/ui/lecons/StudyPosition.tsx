'use client';

import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';

// Une seule visite du devoir. On garde le cadrage, jamais les réponses.
// Le changement de profil ou de devoir démonte le fournisseur.
const Positions = createContext<Map<string, unknown> | null>(null);

export function StudyPositions({ children }: { children: ReactNode }) {
  const [values] = useState(() => new Map<string, unknown>());
  return <Positions.Provider value={values}>{children}</Positions.Provider>;
}

export function useStudyPosition<T>(key: string | undefined, initial: T) {
  const values = useContext(Positions);
  const state = useState<T>(() => key && values?.has(key) ? values.get(key) as T : initial);
  const [position] = state;
  useLayoutEffect(() => {
    if (key && values) values.set(key, position);
  }, [values, key, position]);
  return state;
}
