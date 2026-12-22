import type { BrouillonPhares } from '../progression';

export interface EtapeMedia {
  question: string;
  choix: [string, string];
  juste: 0 | 1;
  retour: string;
  aide: string;
}

export interface PieceMedia {
  nature: 'primaire' | 'copie' | 'recoupement';
  titre: string;
  provenance: string;
  texte: string;
  extrait?: string;
}

export const CONSIGNE_PISTES = 'Ouvre deux pistes pour comparer.';
export const INDICE_PISTES = 'Cherche aussi le document qui vient du studio ou de l’école.';
export const CONSIGNE_VERDICT = 'Tu peux rouvrir les pistes avant de répondre.';
export const CONSIGNE_TRAJET = 'Une amie te demande si le ferry est arrivé au port ce matin. Ouvre le document qui permet de le vérifier.';
export const INDICE_TRAJET = 'Cherche l’heure d’arrivée du ferry.';

export const RECITS_PARC = [
  { id: 'mina', auteur: 'Mina', texte: 'Mina écrit sur son blog : « À neuf heures, j’ai traversé le pont du parc à pied. »' },
  { id: 'journal', auteur: 'Le journaliste du quartier', texte: 'Le journal du quartier annonce que le pont est ouvert. Il tient cette nouvelle du blog de Mina.' },
  { id: 'sami', auteur: 'Sami', texte: 'Sami raconte : « À dix heures, je suis passé à vélo sur le pont du parc. »' },
] as const;

export const ORIGINES_PARC = {
  question: 'Qui dit avoir traversé le pont du parc ce matin ?',
  consigne: 'Choisis deux auteurs, puis vérifie ta réponse.',
  aide: 'Le journal cite Mina. Qui d’autre raconte avoir traversé le pont ?',
  retour: 'Mina et Sami disent chacun avoir traversé le pont ce matin. L’article du journal reprend le récit de Mina.',
} as const;

export function lectureRecitsParc() {
  return RECITS_PARC.map(recit => recit.texte).join(' ');
}

export function lectureConsigneParc() {
  return [ORIGINES_PARC.question, ORIGINES_PARC.consigne, 'Mina, le journaliste du quartier ou Sami.'].join(' ');
}

export type AuteurParc = typeof RECITS_PARC[number]['id'];
export interface EssaiParc { selection: AuteurParc[]; verifie: boolean }

export function temoinsParcTrouves(essai?: EssaiParc): boolean {
  return Boolean(essai?.verifie && essai.selection.length === 2 && essai.selection.includes('mina') && essai.selection.includes('sami'));
}

function reprendreEssaiParc(essai?: EssaiParc): EssaiParc {
  if (essai && Array.isArray(essai.selection)) {
    const selection = RECITS_PARC.map(recit => recit.id).filter(id => essai.selection.includes(id));
    return { selection, verifie: essai.verifie === true && selection.length === 2 && selection.length === essai.selection.length };
  }
  return { selection: [], verifie: false };
}

const LIGNE_STUDIO = 'Le studio montre le même extrait dans son film de l’an dernier';
const LIGNE_PORT = 'Ce matin, le ferry est arrivé à 8 h 30';
export const PREUVE_TRAJET = {
  question: 'Quelle phrase peux-tu lui montrer ?',
  choix: [LIGNE_STUDIO, LIGNE_PORT],
  juste: 1,
  aide: 'Cette phrase date le film. ' + INDICE_TRAJET,
  retour: 'Le registre du port confirme l’arrivée du ferry ce matin.',
} as const satisfies EtapeMedia;

export interface EnqueteMedia {
  media: string;
  publication: string;
  compte: string;
  piste: string;
  pieces: PieceMedia[];
  etapes: [EtapeMedia, EtapeMedia, EtapeMedia];
}

export const ENQUETES_MEDIAS: EnqueteMedia[] = [
  {
    media: 'Vidéo · Une vague au port',
    publication: '« Écoute le capitaine ! Il dit que cette vague a englouti son ferry ce matin. Fais vite passer la vidéo ! »',
    compte: 'Un compte qui partage des vidéos.',
    piste: 'Sous la vidéo, un commentaire donne le nom du studio Pluie d’Écran.',
    pieces: [
      {
        nature: 'copie',
        titre: 'La vidéo reprise par un autre compte',
        provenance: 'Copie du même message.',
        texte: 'Ce compte a repris la même vidéo ce matin. Il répète que le ferry a coulé. Il ne dit pas qui a filmé la scène.',
      },
      {
        nature: 'primaire',
        titre: 'Les coulisses du studio Pluie d’Écran',
        provenance: 'Source directe : le studio qui a créé la scène.',
        texte: LIGNE_STUDIO + '. Le capitaine explique : « J’ai autorisé le studio à imiter ma voix avec une IA pour cette scène. »',
      },
      {
        nature: 'recoupement',
        titre: 'Le journal du port',
        provenance: 'Une autre source : le registre des trajets du port.',
        texte: 'Le journal du port donne les heures de départ et d’arrivée de ce matin. Le ferry a fait ses trajets.',
        extrait: LIGNE_PORT + '.',
      },
    ],
    etapes: [
      {
        question: 'Le message te presse. Que fais-tu ?',
        choix: ['Je partage tout de suite', 'Je fais une pause'],
        juste: 1,
        retour: 'Tu as le temps de chercher d’où vient la vidéo.',
        aide: 'Partager maintenant ferait circuler une histoire que tu n’as pas encore vérifiée.',
      },
      {
        question: 'Quel document te donne l’origine de la vidéo ?',
        choix: ['Les coulisses du studio', 'Le journal du port'],
        juste: 0,
        retour: 'Le film du studio donne la date et explique la scène.',
        aide: 'Le port connaît les trajets du ferry. Cherche qui a créé la scène pour savoir d’où vient l’extrait.',
      },
      {
        question: 'Que peux-tu dire de cette vidéo ?',
        choix: ['Elle montre un accident de ce matin', 'Elle vient d’un film de l’an dernier'],
        juste: 1,
        retour: 'L’IA a imité la voix du capitaine pour un film. Cette imitation s’appelle un deepfake. Le message fait croire à un vrai accident.',
        aide: 'Compare les dates. Le studio a publié cette scène l’an dernier.',
      },
    ],
  },
  {
    media: 'Audio · Une annonce pour l’école',
    publication: '« L’école ferme demain ! Écoute, c’est la voix de la directrice. »',
    compte: 'Le 12 mars, un parent reçoit cet extrait dans un groupe de discussion.',
    piste: 'Il ne sait pas qui a enregistré la voix ni quand. L’extrait dure cinq secondes.',
    pieces: [
      {
        nature: 'primaire',
        titre: 'Le carnet de liaison',
        provenance: 'Source directe : les messages envoyés par l’école.',
        texte: 'Le dernier message de l’école date d’hier. Il parle des devoirs.',
        extrait: 'Il n’y a aucune annonce récente sur la fermeture.',
      },
      {
        nature: 'copie',
        titre: 'Les messages du groupe',
        provenance: 'Plusieurs copies du même extrait.',
        texte: 'Le parent retrouve le premier message du groupe. Personne ne dit qui a enregistré la voix.',
        extrait: 'Les autres messages reprennent le même audio.',
      },
    ],
    etapes: [
      {
        question: 'Quel est ton premier geste ?',
        choix: ['Je garde le message pour vérifier', 'Je préviens toute la classe'],
        juste: 0,
        retour: 'Une IA peut imiter une voix. Un vrai enregistrement peut aussi être coupé. Prends le temps de vérifier.',
        aide: 'Garde le message. Une voix familière suffit à attirer ton attention. Pour vérifier l’annonce, cherche qui l’a faite.',
      },
      {
        question: 'Que peux-tu lire pour vérifier la fermeture sans te fier à l’audio ?',
        choix: ['Les messages du groupe', 'Le carnet envoyé par l’école'],
        juste: 1,
        retour: 'Les messages du groupe répètent le même audio. Le carnet vient de l’école. Regarde la date de son dernier message.',
        aide: 'Plusieurs personnes partagent le même audio. Cherche un message écrit par l’école.',
      },
      {
        question: 'Que peux-tu dire pour le moment ?',
        choix: ['Je ne sais pas encore', 'Je suis sûr que l’école reste ouverte'],
        juste: 0,
        retour: 'Tu peux attendre et demander à un adulte de vérifier auprès de l’école. Tu peux garder l’audio sans le partager.',
        aide: 'L’absence d’annonce récente laisse la question ouverte. Tu peux attendre une réponse de l’école.',
      },
    ],
  },
];

export function lecturesDuSignal(enquete: EnqueteMedia, courant: number) {
  const etape = enquete.etapes[courant];
  const message = [enquete.publication, enquete.compte].join(' ');
  const consigne = courant === 0
    ? [message, etape.question].join(' ')
    : courant === 1 ? [enquete.piste, CONSIGNE_PISTES].join(' ') : etape.question;
  const avecChoix = lectureChoixMedia(etape);
  return { message, consigne, avecChoix };
}

export function lectureDeLaPiece(piece: PieceMedia) {
  return [piece.titre + '.', piece.provenance, piece.texte, piece.extrait].filter(Boolean).join(' ');
}

export const MISE_A_JOUR_ECOLE = {
  provenance: 'Réponse du secrétariat, reçue le 12 mars à 17 h.',
  message: 'L’école sera fermée le 13 mars.',
  fermeture: {
    question: 'Que dit l’école sur la fermeture ?',
    choix: ['L’école sera fermée le 13 mars', 'On ne connaît toujours pas la date'],
    juste: 0,
    retour: 'L’école confirme la fermeture du 13 mars.',
    aide: 'Cherche la date de fermeture dans le message de l’école.',
  },
  audio: {
    question: 'Sait-on maintenant d’où vient l’audio ?',
    choix: ['Oui, l’école l’a enregistré', 'On ne sait toujours pas'],
    juste: 1,
    retour: 'Tu connais la date de fermeture. Tu ne sais toujours pas quand ni par qui l’audio a été enregistré, ni si la voix a été imitée.',
    aide: 'Le message donne la date de fermeture. Cherche s’il dit aussi qui a enregistré l’audio.',
  },
} as const satisfies {
  provenance: string;
  message: string;
  fermeture: EtapeMedia;
  audio: EtapeMedia;
};

export function lectureReponseEcole() {
  return [MISE_A_JOUR_ECOLE.provenance, MISE_A_JOUR_ECOLE.message].join(' ');
}

export function lectureChoixMedia(etape: EtapeMedia) {
  return [etape.question, ...etape.choix.map(choix => choix + '.')].join(' ');
}


export function lectureMiseAJourInitiale() {
  return [lectureReponseEcole(), lectureChoixMedia(MISE_A_JOUR_ECOLE.fermeture)].join(' ');
}

export function pistesSuffisantes(pistes: PieceMedia['nature'][]): boolean {
  return pistes.length >= 2 && pistes.includes('primaire');
}

function reponseConnue(valeur: unknown): 0 | 1 | null {
  return valeur === 0 || valeur === 1 ? valeur : null;
}

export function reprendrePhares(brouillon: BrouillonPhares | null, manche: number): BrouillonPhares | null {
  const enquete = ENQUETES_MEDIAS[manche];
  if (!enquete || brouillon?.manche !== manche || !Array.isArray(brouillon.pistes) ||
      (brouillon.signal !== 0 && brouillon.signal !== 1 && brouillon.signal !== 2)) return null;

  const { signal } = brouillon;
  const pistes = enquete.pieces.filter(piece => brouillon.pistes.includes(piece.nature)).map(piece => piece.nature);
  if (pistes.length !== brouillon.pistes.length || (signal === 0 && pistes.length !== 0) ||
      (signal === 2 && !pistesSuffisantes(pistes))) return null;

  const pisteOuverte = brouillon.pisteOuverte && pistes.includes(brouillon.pisteOuverte) ? brouillon.pisteOuverte : null;
  const reponse = signal === 1 && !pistesSuffisantes(pistes) ? null : reponseConnue(brouillon.reponse);
  if (manche === 1 && signal === 1 && reponse === enquete.etapes[1].juste) {
    return { manche, signal, pistes, pisteOuverte, reponse, temoinsParc: reprendreEssaiParc(brouillon.temoinsParc) };
  }
  if (manche === 0 && signal === 2 && reponse === enquete.etapes[2].juste && pistes.includes('recoupement')) {
    return { manche, signal, pistes, pisteOuverte, reponse, trajet: reponseConnue(brouillon.trajet) };
  }
  const demande = brouillon.miseAJour;
  if (manche !== 1 || signal !== 2 || reponse !== enquete.etapes[2].juste ||
      !demande || typeof demande !== 'object' || Array.isArray(demande)) {
    return { manche, signal, pistes, pisteOuverte, reponse };
  }
  const fermeture = reponseConnue(demande.fermeture) ?? undefined;
  const audio = fermeture === MISE_A_JOUR_ECOLE.fermeture.juste ? reponseConnue(demande.audio) ?? undefined : undefined;
  return { manche, signal, pistes, pisteOuverte, reponse, miseAJour: { fermeture, audio } };
}
