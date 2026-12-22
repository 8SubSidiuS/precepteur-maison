'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { useFamilyStore } from '@/stores/useFamilyStore';

const depart = { query: '', rayon: '' };

function useRechercheLocale() {
  const owner = useFamilyStore(s => s.activeProfileId);
  const [etat, modifier] = useState({ owner, ...depart });
  const vue = etat.owner === owner ? etat : depart;
  return { ...vue, changer: (query: string, rayon: string) => modifier({ owner, query, rayon }) };
}

const Recherche = createContext<ReturnType<typeof useRechercheLocale> | null>(null);

/** La recherche vit le temps du trajet liste → PDF → liste, dans la mémoire de ce profil. */
export function RechercheCartable({ children }: { children: ReactNode }) {
  const vue = useRechercheLocale();
  return <Recherche.Provider value={vue}>{children}</Recherche.Provider>;
}

export function useRechercheCartable() {
  const locale = useRechercheLocale();
  return useContext(Recherche) ?? locale;
}
