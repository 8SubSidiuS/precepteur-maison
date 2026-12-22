/**
 * Idées de conversation pour la table du dîner : toujours trois, toujours formulées
 * comme « Demandez-lui de vous expliquer… » (raconter plutôt qu’être interrogé).
 * Fonction pure : testée sans interface.
 */

export interface ConversationIdea {
  id: string;
  text: string;
  why: string;
}

export interface IdeaSources {
  /** Dernier devoir travaillé (terminé de préférence). */
  mission: { title: string } | null;
  /** Dernier souvenir de réussite du graphe épisodique. */
  episode: { label: string; quote: string } | null;
  /** Contrôle le plus proche. */
  exam: { subject: string; topic: string } | null;
}

/** « Victoire du 14 octobre — Calcul du fioul » → « Calcul du fioul » : le parent n'a pas besoin du titre automatique. */
const trimVictory = (label: string) => label.replace(/^Victoire du [^—–]+\s[—–]\s/u, '').trim();

const trimQuote = (text: string) => text.replace(/^[«"“\s]+|[»"”\s]+$/gu, '').trim();

export function buildConversationIdeas({ mission, episode, exam }: IdeaSources): ConversationIdea[] {
  const ideas: ConversationIdea[] = [];

  ideas.push(
    mission
      ? {
          id: 'mission',
          text: `Demandez-lui de vous expliquer comment le devoir « ${mission.title} » a été découpé, et quelle étape lui a paru la plus simple.`,
          why: 'Raconter comment on a fait aide à le retenir, sans parler de note.',
        }
      : {
          id: 'mission',
          text: 'Demandez-lui de vous expliquer ce qui lui a plu dans sa soirée de travail.',
          why: 'Une question ouverte sur le plaisir de faire, pas sur le résultat.',
        }
  );

  ideas.push(
    episode
      ? {
          id: 'episode',
          text: `Demandez-lui de vous expliquer son déclic : « ${trimQuote(episode.quote)} »`,
          why: `Un souvenir de réussite gardé dans Précepteur (${trimVictory(episode.label)}). Le raconter aide à s’en souvenir.`,
        }
      : {
          id: 'episode',
          text: 'Demandez-lui de vous expliquer le moment où quelque chose est devenu clair tout d’un coup.',
          why: 'Les déclics racontés à voix haute se retiennent mieux.',
        }
  );

  ideas.push(
    exam
      ? {
          id: 'exam',
          // Un contrôle de « Autre matière » se dit par son sujet seul (« Espagnol : la familia ») : « Autre matière : Espagnol : … » ne se lit pas.
          text: `Demandez-lui de vous expliquer ce qu’il y aura au prochain contrôle (${exam.subject === 'Autre matière' ? exam.topic : `${exam.subject} : ${exam.topic}`}), comme si vous le découvriez.`,
          why: 'Expliquer à quelqu’un aide à voir ce qu’on a compris, sans interrogation.',
        }
      : {
          id: 'exam',
          text: 'Demandez-lui de vous montrer ce qui l’aide à démarrer quand la page est blanche.',
          why: 'Connaître sa propre astuce de démarrage donne confiance pour les contrôles.',
        }
  );

  return ideas;
}
