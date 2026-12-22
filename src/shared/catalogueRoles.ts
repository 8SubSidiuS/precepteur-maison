import type { RoleReversalPrecepteurMistake } from '@/engines/scaffolding-6e/spatial-lesson-map';

// Les phrases effectivement présentées à l’enfant, communes au lecteur et au contrôle serveur.
export const CHILD_CLEAR_ROLE_CHALLENGES: Record<
  string,
  Pick<RoleReversalPrecepteurMistake, 'precepteurHesitantClaim' | 'mistakeToCorrect' | 'victoryReplyFromPrecepteur'>
> = {
  'lecon-histoire-athenes-6e': {
    precepteurHesitantClaim:
      'Pour voter les lois d’Athènes, les citoyens se réunissent dans le Parthénon, sur l’Acropole. C’est bien ça ?',
    mistakeToCorrect:
      'Le Parthénon est un temple sur l’Acropole. Les lois sont votées à l’Ecclésia, sur la colline de la Pnyx.',
    victoryReplyFromPrecepteur:
      'Bien vu ! Le Parthénon est le temple de la déesse Athéna, sur l’Acropole. Pour voter les lois, les citoyens vont à l’Ecclésia, sur la colline de la Pnyx.',
  },
  'lecon-svt-plantes-6e': {
    precepteurHesitantClaim:
      'Pour grandir, les plantes vertes mangent de la terre et des feuilles mortes avec leurs racines. C’est bien ça ?',
    mistakeToCorrect:
      'Une plante verte ne mange pas de terre : ses racines puisent de l’eau et des sels minéraux, et ses feuilles captent le CO₂ et la lumière.',
    victoryReplyFromPrecepteur:
      'Tu as raison ! Une plante verte ne mange pas de terre. Ses racines puisent de l’eau et des sels minéraux, et ses feuilles captent le CO₂ et la lumière du soleil.',
  },
  'lecon-anglais-ferry-routine-6e': {
    precepteurHesitantClaim:
      'En anglais, au présent simple, je dis : The captain check the weather on Wednesday. C’est juste ?',
    mistakeToCorrect:
      'Avec « The captain » (he ou she), il faut ajouter -s au verbe : checks.',
    victoryReplyFromPrecepteur:
      'Bien vu ! Avec « The captain » (une seule personne), le verbe prend un -s : « The captain checks ».',
  },
};
