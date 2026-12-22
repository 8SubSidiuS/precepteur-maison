import type { ReactNode } from 'react';
import type { AgeBand } from '@/stores/useProfileStore';
import { PICTOS } from '@/ui/pictos';
import { MiniCap } from './MiniCap';

export type SectionId = 'passions' | 'compagnon' | 'confort' | 'exploits' | 'carnet' | 'cartable' | 'parents';

export interface SectionMeta {
  id: SectionId;
  href: string;
  title: string;
  icon: ReactNode;
}

export const SECTIONS: Record<SectionId, SectionMeta> = {
  passions: { id: 'passions', href: '/moi/passions', title: 'Mes passions', icon: PICTOS.passions },
  // Cap a un vrai visage (une loutre peinte) : pas de smiley pour le désigner (C-13)
  compagnon: { id: 'compagnon', href: '/moi/compagnon', title: 'Mon compagnon', icon: <MiniCap /> },
  confort: { id: 'confort', href: '/moi/confort', title: 'Mon confort', icon: PICTOS.confort },
  exploits: { id: 'exploits', href: '/moi/exploits', title: 'Mes exploits', icon: PICTOS.exploits },
  carnet: { id: 'carnet', href: '/moi/carnet', title: 'Mon carnet de tampons', icon: PICTOS.carnet },
  cartable: { id: 'cartable', href: '/moi/cartable', title: 'Mon cartable', icon: PICTOS.cartable },
  parents: { id: 'parents', href: '/moi/parents', title: 'Ce que voient tes parents', icon: PICTOS.parents },
};

/**
 * Combien de grandes cartes selon l'âge (3 / 4 / 5 = `maxChoices`) ; le reste passe en lignes
 * discrètes « Et aussi ». Les plus jeunes voient d'abord ce qui leur ressemble : exploits, carnet de tampons
 * (très visuel) et compagnon. Dès 9 ans, le carnet est la première ligne de « Et aussi » : sa porte principale
 * est la carte « Nouveau tampon » de Ma Base, puis « Mes exploits ».
 */
export const HUB_ORDER: Record<AgeBand, { big: SectionId[]; more: SectionId[] }> = {
  explorateur: {
    big: ['confort', 'compagnon', 'carnet', 'exploits'],
    more: ['passions', 'cartable', 'parents'],
  },
  aventurier: {
    big: ['passions', 'compagnon', 'confort', 'exploits'],
    more: ['carnet', 'cartable', 'parents'],
  },
  pilote: {
    big: ['passions', 'compagnon', 'confort', 'exploits', 'cartable'],
    more: ['carnet', 'parents'],
  },
};
