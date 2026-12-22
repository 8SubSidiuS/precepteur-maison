export const FICHE_PHARE = 'Dans notre jeu, le phare est une tour au bord de la mer. La nuit, sa lumière guide les bateaux.';
export const AIDES_DEVINETTE = {
  debut: { demande: 'Un début pour inventer', reponse: 'Quand le port s’endort, je…', consigne: 'Continue avec tes mots. Tu peux dire ton indice à voix haute ou l’écrire.' },
  proposition: { demande: 'Une devinette à vérifier', reponse: 'La nuit, je brille pour les trains. Qui suis-je ?', consigne: 'Compare cette devinette à la fiche du phare. Qui doit suivre la lumière dans ta devinette ? Les trains ou les bateaux ?' },
} as const;

export const CHOIX_PHARE = ['Les trains', 'Les bateaux'] as const;
export const INDICE_PHARE = 'Relis la fiche. Qui suit la lumière du phare en mer ?';
export const DEVINETTE_CORRIGEE = 'La nuit, je brille pour les bateaux. Qui suis-je ?';
