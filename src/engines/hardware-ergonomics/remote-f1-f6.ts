/**
 * [TOMES 1, 3, 4 & 7] Gestionnaire de la Télécommande Co-Chercheuse (F1 à F6)
 * Permet à l’enfant (ou tout enfant) d'évaluer, de corriger ou de challenger le Précepteur en < 500 ms.
 * Intègre le 6e bouton critique F6 ("🚨 Tu dis n'importe quoi !") et sa Matrice de Vérité (Tome 7 Pilier 1, seuil rapide <= 8s).
 */

export type RemoteKeyId = 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6';

export type F6TruthClassification =
  | 'VRAI_POSITIF_RAPIDE'      // Glitch pédagogique débusqué en <= 8s (Tome 7 §1.1.3)
  | 'VRAI_POSITIF_REFLECHI'    // Appui après 8 s, avec bluff affiché
  | 'FAUX_POSITIF_SCEPTIQUE'   // Appui sans bluff affiché
  | 'SPAM_IMPULSIF';           // Ancien identifiant d’un appui en moins de 1,5 s

export interface RemoteButtonSpec {
  key: RemoteKeyId;
  icon: string;
  shortLabel: string;
  childVoiceMeaning: string;
  immediateActionLabel: string;
  accentColor: string;
}

export const CO_RESEARCHER_REMOTE_BUTTONS: RemoteButtonSpec[] = [
  {
    key: 'F1',
    icon: '✂️',
    shortLabel: 'Trop de blabla',
    childVoiceMeaning: 'Tu m’affiches trop de texte d’un coup, ça me surcharge.',
    immediateActionLabel: 'Consigne réduite à 1 seule ligne (< 18 mots) avec 1 verbe d’action en gras.',
    accentColor: 'amber',
  },
  {
    key: 'F2',
    icon: '🌀',
    shortLabel: 'Change d’angle',
    childVoiceMeaning: 'Ton explication ne me parle pas, montre-moi autrement.',
    immediateActionLabel: 'Bascule immédiate du texte vers un schéma visuel ou une métaphore Escalade/Ferry.',
    accentColor: 'sky',
  },
  {
    key: 'F3',
    icon: '🪢',
    shortLabel: 'Sec ! / Lance-moi',
    childVoiceMeaning: 'Je bloque au démarrage, j’ai peur de mal faire.',
    immediateActionLabel: '1re dégaine pré-clipsée : les 5 premiers mots sont posés + Duel A/B en 1 clic.',
    accentColor: 'emerald',
  },
  {
    key: 'F4',
    icon: '⚡',
    shortLabel: 'Ma main fatigue',
    childVoiceMeaning: 'Écrire ou viser me pèse trop là, je veux juste réfléchir.',
    immediateActionLabel: 'Stabilisateurs activés : passage en mode Voix + Briques Magnétiques Cliquables.',
    accentColor: 'violet',
  },
  {
    key: 'F5',
    icon: '🤫',
    shortLabel: 'Laisse-moi gérer',
    childVoiceMeaning: 'Je suis dans ma bulle (Flow), ne m’interromps surtout pas !',
    immediateActionLabel: 'Bouclier Flow activé : mise en veille de toutes les aides proactives.',
    accentColor: 'teal',
  },
  {
    key: 'F6',
    icon: '🚨',
    shortLabel: 'Tu dis n’importe quoi !',
    childVoiceMeaning: 'Alerte Esprit Critique : j’ai repéré un bluff, une erreur ou une flatterie !',
    immediateActionLabel: 'Inspection contradictoire ouverte : voyons quelle preuve démasque le Précepteur !',
    accentColor: 'rose',
  },
];

export interface RemoteTriggerResult {
  key: RemoteKeyId;
  latencyMs: number;
  hoveredWord?: string;
  uiMutationDirective:
    | 'COMPRESS_TEXT_1_LINE'
    | 'SWITCH_TO_VISUAL_SCHEMA'
    | 'PREFILL_50_PERCENT_AND_DUEL'
    | 'ENABLE_VOICE_AND_CLICK_BRICKS'
    | 'ENGAGE_FLOW_SANCTUARY'
    | 'OPEN_CRITICAL_GLITCH_TRIAL';
  f6TruthMatrix?: F6TruthClassification;
  childFeedbackMessage: string;
  whyTraceParent: string;
}

/**
 * Évalue un appui sur la Télécommande Co-Chercheuse (F1 à F6) et produit
 * la directive de mutation d'interface (< 16 ms) ainsi que la trace Glass-Box (Tome 7).
 */
export function processRemoteKeyTrigger(params: {
  key: RemoteKeyId;
  latencySinceAiTurnMs: number;
  wasIntentionalGlitchActive: boolean;
  hoveredWord?: string;
  fastTruePositiveThresholdMs?: number;
}): RemoteTriggerResult {
  const {
    key,
    wasIntentionalGlitchActive,
    hoveredWord,
  } = params;
  const latencySinceAiTurnMs = Number.isFinite(params.latencySinceAiTurnMs)
    ? Math.max(0, params.latencySinceAiTurnMs)
    : 4200;
  const fastTruePositiveThresholdMs =
    params.fastTruePositiveThresholdMs !== undefined &&
    Number.isFinite(params.fastTruePositiveThresholdMs)
      ? Math.max(1500, params.fastTruePositiveThresholdMs)
      : 8000;

  switch (key) {
    case 'F1':
      return {
        key,
        latencyMs: latencySinceAiTurnMs,
        hoveredWord,
        uiMutationDirective: 'COMPRESS_TEXT_1_LINE',
        childFeedbackMessage:
          '✂️ Bien reçu ! Je coupe le blabla : voici uniquement l’action clé en 1 ligne.',
        whyTraceParent: 'Votre enfant a trouvé le texte trop long. Il voit maintenant une version plus courte.',
      };

    case 'F2':
      return {
        key,
        latencyMs: latencySinceAiTurnMs,
        hoveredWord,
        uiMutationDirective: 'SWITCH_TO_VISUAL_SCHEMA',
        childFeedbackMessage:
          '🌀 Changement de prise ! On remplace le texte par un schéma visuel interactif.',
        whyTraceParent: 'Votre enfant a demandé une autre explication. Un schéma lui est proposé.',
      };

    case 'F3':
      return {
        key,
        latencyMs: latencySinceAiTurnMs,
        hoveredWord,
        uiMutationDirective: 'PREFILL_50_PERCENT_AND_DUEL',
        childFeedbackMessage:
          '🪢 Sec ! La 1re dégaine est déjà clipsée : choisis juste entre la piste A ou B pour démarrer sans pression.',
        whyTraceParent: 'Votre enfant a demandé de l’aide pour commencer. Un début de réponse et un choix entre deux pistes lui sont proposés.',
      };

    case 'F4':
      return {
        key,
        latencyMs: latencySinceAiTurnMs,
        hoveredWord,
        uiMutationDirective: 'ENABLE_VOICE_AND_CLICK_BRICKS',
        childFeedbackMessage:
          '⚡ Stabilisateurs sortis ! Pose le clavier : tu peux répondre à la voix ou en cliquant sur les briques.',
        whyTraceParent: 'Votre enfant a signalé une main fatiguée. La réponse se donne maintenant à la voix ou en touchant des étiquettes, sans clavier.',
      };

    case 'F5':
      return {
        key,
        latencyMs: latencySinceAiTurnMs,
        hoveredWord,
        uiMutationDirective: 'ENGAGE_FLOW_SANCTUARY',
        childFeedbackMessage:
          '🤫 Mode Bulle Calme verrouillé. Je me tais et je te laisse grimper à ton rythme !',
        whyTraceParent: 'Votre enfant a demandé à travailler au calme. Précepteur ne propose plus d’aide de lui-même.',
      };

    case 'F6': {
      let classification: F6TruthClassification;
      if (latencySinceAiTurnMs < 1500) {
        classification = 'SPAM_IMPULSIF';
      } else if (wasIntentionalGlitchActive && latencySinceAiTurnMs <= fastTruePositiveThresholdMs) {
        classification = 'VRAI_POSITIF_RAPIDE';
      } else if (wasIntentionalGlitchActive) {
        classification = 'VRAI_POSITIF_REFLECHI';
      } else {
        classification = 'FAUX_POSITIF_SCEPTIQUE';
      }

      return {
        key,
        latencyMs: latencySinceAiTurnMs,
        hoveredWord,
        uiMutationDirective: 'OPEN_CRITICAL_GLITCH_TRIAL',
        f6TruthMatrix: classification,
        childFeedbackMessage: wasIntentionalGlitchActive
          ? 'Tu as signalé le bluff. Regarde le passage à vérifier.'
          : 'Tu peux douter. Quel passage veux-tu vérifier ?',
        whyTraceParent: wasIntentionalGlitchActive
          ? 'Votre enfant a signalé une erreur. Un bluff (une erreur glissée exprès dans l’exercice) était bien affiché.'
          : 'Votre enfant a signalé une erreur. Aucun bluff (une erreur glissée exprès dans l’exercice) n’était affiché.',
      };
    }
  }
}
