// Seuls les fragments fixes entrent dans le catalogue intégré. L’explication
// propre à la fiche suit le circuit de préparation des contenus publiés.
export const trapSpeech = {
  question: 'Vrai ou piège ?',
  support: 'Tu peux consulter le document de la question.',
  success: 'Bien vu !',
  correct: 'Correct.',
  verdict: { VRAI:'C’est vrai.', PIEGE:'C’est un piège.' },
  missed: { VRAI:'Pas cette fois : c’était vrai.', PIEGE:'Pas cette fois : c’était un piège.' },
  look: 'Regarde ça.',
} as const;
