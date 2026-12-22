/**
 * Noms « neutres » des trois styles d'interface, sans aucun âge dans le libellé :
 * un enfant de 12 ans ne doit pas lire « Explorateur 6-8 ans » pour choisir son look.
 * Fichier sans React ni store (testable).
 */

import type { AgeBand } from '@/stores/useProfileStore';
import { AGE_UI } from '@/ui/age';

export interface InterfaceStyle {
  band: AgeBand;
  /** Nom court, affiché à l'enfant et au parent. */
  name: string;
  /** Une phrase pour l'enfant (tutoiement). */
  forChild: string;
  /** Une phrase pour le parent (vouvoiement), décrite avec des mots neutres. */
  forParent: string;
}

export const INTERFACE_STYLES: Record<AgeBand, InterfaceStyle> = {
  explorateur: {
    band: 'explorateur',
    name: AGE_UI.explorateur.styleName,
    forChild: 'Gros boutons, mots simples, ton coéquipier bien présent.',
    forParent:
      'Très gros boutons, mots simples, consignes courtes. Cap, une petite loutre dessinée, accompagne votre enfant à l’écran.',
  },
  aventurier: {
    band: 'aventurier',
    name: AGE_UI.aventurier.styleName,
    forChild: 'Des couleurs et un compagnon qui te donne des conseils.',
    forParent:
      'Présentation moderne et vrai vocabulaire. Cap, une loutre dessinée, donne des conseils. Votre enfant choisit ses couleurs.',
  },
  pilote: {
    band: 'pilote',
    name: AGE_UI.pilote.styleName,
    forChild: 'Moins de dessins et des boutons plus petits.',
    forParent: 'Écrans sobres, plus d’informations à la fois, phrases directes. Cap, le compagnon dessiné, devient un simple anneau discret.',
  },
};

/** Ordre d'affichage des styles dans les réglages. */
export const STYLE_ORDER: AgeBand[] = ['explorateur', 'aventurier', 'pilote'];
