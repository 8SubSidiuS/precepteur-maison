import { modelHref } from "@/ui/cosmos/modelTopics";
import type { GetPromptResultSchema, PromptSchema, ResourceSchema, ReadResourceResultSchema } from "@modelcontextprotocol/core";
import { z } from "zod";

type Prompt = z.infer<typeof PromptSchema>;
type Resource = z.infer<typeof ResourceSchema>;
type GetPromptResult = z.infer<typeof GetPromptResultSchema>;
type ReadResourceResult = z.infer<typeof ReadResourceResultSchema>;

// Ce catalogue décrit des capacités produit. Il ne lit ni le registre familial ni les données de l’enfant.
const PREFIX = "precepteur://apprentissage/";
const laboratoire = `Dans « Trier des colis », un atelier du Studio d’idées (/hors-piste/studio/donnees), proposer un essai avec un adulte. La règle du port est affichée dès l’accueil. En une minute, sans ouvrir de projet, imaginer deux colis de même longueur et de masses différentes, puis dire s’ils iraient au même quai selon cette règle. Avec plus de temps, « Ouvrir mon laboratoire » démarre un projet avec des cartes fictives à étiqueter avant l’entraînement. Pour reprendre, chercher la section « Mes laboratoires à reprendre ». Si un modèle est déjà entraîné et à jour, revenir à « Apprendre », puis essayer « Deux colis de même longueur » quand ce panneau est disponible. Comparer le choix du modèle à la règle du port.`;
const parcours = {
  matieres: {
    name: "Matières, leçons et devoirs",
    description: "Choisir entre une leçon, un devoir et une expérience en fonction du besoin.",
    text: `Dans Précepteur, Mes leçons (/lecons) sert à comprendre puis à se rappeler le cours. Mes devoirs (/missions) aide à avancer sur un devoir sans le faire à la place de l’enfant. L’Observatoire cosmique (/observatoire) montre le ciel du lieu choisi. Dans la scène de la Terre (${modelHref("base", "ballon")}), l’enfant prédit où ira le ballon, puis peut le lâcher et observer son trajet. Les exercices préparés par le parent peuvent aussi porter sur une chute sur la Lune ou une scène d’Andromède.
Le connecteur parent prépare des brouillons de devoir, de leçon ou d’expérience de l’Observatoire. Une leçon peut être publiée avec publish_lesson si le parent a activé la publication directe pour cet enfant (direct_lesson_publication dans list_children). Un devoir peut être publié avec publish_mission si le parent a activé cette autorisation à part (direct_mission_publication). Sinon, remettre le brouillon au parent pour relecture. Les leçons couvrent les disciplines et options du collège. Consulter list_subjects avec kind lesson pour les matières autorisées et leurs couvertures. « Autre » reste disponible pour les devoirs. Respecter subjects et writing_rules de list_children pour l’enfant réellement choisi.
En géographie, ouvrir Globe terrestre dans la boîte à outils (/outils?outil=globe) pour explorer librement. Pour un support de devoir ou de leçon, choisir content.type map, base world et les lieux avec label, lon, lat. Vérifier le cadrage et les points dans preview_study_support. Pour un exercice de placement en leçon ou en devoir, utiliser learning_activity avec activity.type map.
Pour découvrir les figures disponibles dans une leçon, dont les circuits, la géométrie, les constructions au compas, le robot, la frise, les cartes, le microscope simulé, la lecture d’instruments, la perspective, le mélange de lumières, les schémas à légender, les graphiques, l’écoute, les rythmes, l’annotation, les simulations, les blocs et les patrons en 3D, lire get_authoring_guide avec kind lesson, essayer chaque figure avec preview_lesson_visual puis la joindre à son escale dans create_lesson_draft. Pour une fiche photographiée, conserver sa transcription et le mode document. Le mode original sert aux leçons inventées.
Si le parent fournit une photo, lire get_authoring_guide avec kind photo_tips avant toute transcription. Pour un passage incertain, chercher d’abord le savoir en jeu (programme, puis recherche web sur le seul contenu scolaire si elle est disponible), puis faire confirmer la lecture au parent, respecter les notations et transmettre uniquement les éléments nécessaires. Un exercice interactif Observatoire passe par create_observatory_draft, avec une recette documentée. Pour un devoir ou une leçon, lire le guide correspondant avant create_mission_draft ou create_lesson_draft. Pour les leçons comme pour les devoirs, suivre le mode de publication indiqué par list_children. Sans publication directe autorisée, présenter le lien de relecture au parent.`,
  },
  anglais: {
    name: "Anglais et écoute",
    description: "Vocabulaire, leçon originale, prononciation et relecture parent.",
    text: `L’enfant trouve ses cartes dans Mes leçons (/lecons) et l’atelier Anglais dans la boîte à outils (/outils?outil=anglais). Choisir un thème utile, quelques expressions en contexte et un court rappel sans regarder, puis une reprise un autre jour. Dans le puzzle de vocabulaire, l’enfant choisit quand cacher le mot et peut réécouter ou revoir le modèle. Le défi chronométré est facultatif. Les mots saisis restent privés. Pour faire écouter une prononciation, utiliser generate_lesson_pronunciation ou generate_listening_audio avec pause_after_ms pour répéter.
Pour une leçon originale d’anglais, créer un brouillon avec create_lesson_draft, subject anglais, sans transcription_id. Pour une leçon tirée d’un document, suivre le guide de transcription. Si le parent souhaite une écoute, pronunciation_words accepte au plus six mots ou extraits distincts de quarante caractères au plus, repris exactement du cours ou d’un puzzle. Choisir des extraits qui lèvent les ambiguïtés de prononciation. Examiner pronunciation_context et demander une préécoute parent.
La création du brouillon ne déclenche aucun son. Appeler generate_lesson_pronunciation seulement à la demande explicite du parent, avec l’identifiant et la version courante du brouillon. ElevenLabs reçoit les seuls extraits choisis. Exclure les prénoms, les données personnelles et toute phrase qui ne figure pas dans le cours. Lire failed, pronunciation et next_action, respecter retry_after_seconds, sans boucle. Si des sons demandés manquent, le parent peut relire le texte et écouter les sons prêts. L’envoi attend les sons restants ou une révision du brouillon. Le parent décide de l’envoi et peut retirer l’écoute. Le guide lesson détaille la réparation d’un cours envoyé encore autorisé.
Les voix fixes du catalogue sont préenregistrées. L’écoute d’un cours envoyé peut rester autorisée après sa disparition de list_drafts au bout de trente jours. Pour réparer uniquement les sons manquants d’un ancien cours encore autorisé, le parent fournit le draft_id et la version affichés sur sa fiche « Gérer l’écoute ». Un cours dont l’écoute a été retirée ne peut pas être réparé. Les phrases françaises d’un cours ou d’un devoir envoyé reçoivent ensuite la voix enregistrée de l’application, sauf celles qui citent un prénom. Aucun texte personnel n’est envoyé à ElevenLabs et aucune voix de remplacement ne prend le relais. Le connecteur ne commande pas la lecture sur l’appareil de l’enfant et n’évalue pas sa prononciation.`,
  },
  revisions: {
    name: "Révisions et contrôles",
    description: "Préparer une courte révision et retrouver les contrôles annoncés dans Précepteur.",
    text: `Dans Mes leçons, la partie « Mes contrôles » (/lecons#controles-titre) montre les contrôles annoncés et leurs étapes de préparation. Si une leçon est liée au contrôle, l’enfant peut la reprendre depuis sa carte. La date réelle et les étapes faites sont à vérifier par le parent ou l’enfant dans Précepteur. Si aucun contrôle n’est annoncé, proposer un rappel d’une leçon récente choisie par l’enfant. Dans « Ma copie corrigée » (/copie), ouvrir une copie puis lire « Une astuce pour la prochaine fois ». L’enfant peut appliquer cette astuce à un exemple de son cours. Si aucune copie n’est disponible, partir d’une difficulté dont il se souvient ou d’un exercice récent.
Proposer un rappel sans regarder, une vérification à partir du cours et une question où l’enfant explique sa démarche. Espacer les reprises en fonction de la date confirmée. Une mini-interro dans la conversation est possible avec les éléments fournis par le parent et sans l’inscrire dans « Mes contrôles ». Pour créer une carte de révision dans Précepteur, suivre get_authoring_guide puis create_lesson_draft et remettre le lien de relecture. Le connecteur ne lit ni ne modifie le calendrier des contrôles ou les copies notées.`,
  },
  competences: {
    name: "Compétences et entraînement",
    description: "Trouver un entraînement et observer un geste concret de l’enfant.",
    text: `Permis PC (/dojo) propose un entraînement guidé à l’ordinateur. La boîte à outils (/outils) permet un essai ciblé en maths, en français ou en anglais. Choisir un geste concret, par exemple comparer deux fractions ou expliquer comment un parcours programmé arrive à sa cible. Donner un essai court, un indice à la demande et une seconde situation légèrement différente. La réponse peut être montrée, dite ou écrite selon le parcours.
Faire porter la vérification sur ce que l’enfant peut montrer ou expliquer. Ne pas transformer un écran terminé en évaluation de maîtrise. Le connecteur ne lit pas les niveaux, réussites et besoins d’aide enregistrés dans Précepteur. Un parent peut décrire un exemple récent s’il souhaite adapter l’aide, sans partager de bulletin ni d’identifiant.`,
  },
  projets: {
    name: "Projets, Studio et Atelier Codex",
    description: "Développer une idée, tester un résultat, puis décider de ce qu’on garde.",
    text: `Le Studio d’idées (/hors-piste/studio), dans Loisirs, rassemble le Carnet de curiosités, des ateliers guidés, la programmation avec des blocs, « Trier des colis », les lumières de micro:bit et l’Atelier Codex. Dans le Carnet de curiosités (/hors-piste/studio/projets), l’enfant garde une question et en fait un projet au fil des séances. Dans « Programmer avec des blocs » (/hors-piste/studio/programmer), prédire le trajet avant de lancer les commandes. Dans « Les lumières de micro:bit » (/hors-piste/studio/microbit), imaginer ce que la petite carte doit afficher, puis l’essayer à l’écran. Dans « Mon idée avec mes mots » (/hors-piste/studio/double-tamis), l’enfant examine son idée et la rapproche d’un repère du cours. Les idées choisies restent consultables avec ces repères dans le Coffre à pépites (/hors-piste/coffre). Le Studio d’idées permet de retrouver une contrainte oubliée dans une proposition locale et de choisir la version à garder.
${laboratoire}
Dans l’Atelier Codex (/hors-piste/studio/coder), l’enfant écrit du JavaScript, lance son programme sur demande, compare le code envoyé et une proposition, ou garde une copie distincte. L’aide Codex, si autorisée par le parent, est sollicitée depuis cet atelier. Claude peut préparer une idée d’essai ou aider le parent à formuler une contrainte, sans ouvrir les fichiers, lire le code de l’atelier ni créer ou exécuter un projet sur l’appareil.
La régie du spectacle (/hors-piste/studio/projets?essai=regie, activity regie-spectacle) permet de regarder une scène, de choisir le moment du signal de flûte et de rejouer en gardant la régie. Le signe de la comédienne est facultatif. L’exemple fonctionne en texte, avec le son au choix. Garder un essai dans le carnet est un geste volontaire sur l’appareil de l’enfant.
Pour un projet personnel, laisser commencer par regarder, toucher, écouter ou suivre quelqu’un. Si l’enfant veut essayer un geste, préciser quelle aide il souhaite. À deux, le partenaire peut donner un signe et laisser l’enfant décider. Après un essai inattendu, proposer de le refaire dans le même rôle. Une pause, un relais ou une contribution ponctuelle peuvent suffire. Dans le carnet, « Ce que je veux essayer moi-même » peut garder son idée et son besoin d’aide. Le connecteur ne lit pas ces notes. Rester sur des données fictives pour les essais.`,
  },
  "esprit-critique": {
    name: "Esprit critique, médias et IA",
    description: "Choisir une enquête avec des pièces à comparer et une décision à justifier.",
    text: `Le bureau du détective (/hors-piste/detective), dans Loisirs, propose des situations mises en scène. Les 3 phares font rechercher la provenance d’un média et permettent de conclure qu’une preuve manque. La Chasse au bluff fait comparer une affirmation à sa fiche. Le Robot qui dit toujours oui et Zéro flatterie invitent à confronter des observations et à réviser un premier avis. La Fabrique du magicien distingue la mise en scène d’une publication de ce que les sources permettent d’affirmer.
${laboratoire}
Inviter l’enfant à choisir un dossier offert dans son style, examiner une pièce avant de trancher et dire ce qui pourrait le faire changer d’avis. Dans « L’outil ou moi ? », l’enfant peut enlever un prénom fictif et une information inutile avant de comparer la réponse simulée à une fiche. Pour un nouvel audio ou message dont on n’a pas la provenance, attendre ou vérifier à la source est une réponse possible. L’assistant ne doit pas prendre une scène fictive pour une preuve sur un média du monde réel. Un tampon indique qu’une activité a été parcourue. Le transfert à une nouvelle situation est à observer, sans conclure à un acquis à partir du seul journal.`,
  },
  outils: {
    name: "Outils et confort",
    description: "Ouvrir un outil pour une seule action et choisir une modalité d’aide.",
    text: `La boîte à outils (/outils) propose des outils de maths, de français, d’anglais et des inventions. Pour la lecture, ouvrir le Lecteur (/outils?outil=lecteur) avec un court texte choisi dans Précepteur. Pour l’anglais, ouvrir /outils?outil=anglais. Mon cartable (/moi/cartable) permet de retrouver les documents et repères conservés sur l’appareil, par matière ou par recherche. Le parent et l’enfant peuvent ajuster l’affichage, les sons et les aides dans Mon confort (/moi/confort). L’enfant peut régler l’apparence et la présence du compagnon dans Mon compagnon (/moi/compagnon).
Choisir l’outil qui répond à l’action suivante du projet ou du devoir. Expliquer ce que l’enfant vérifiera lui-même après l’avoir utilisé. Ne pas faire transmettre un texte personnel à Claude quand un simple lien ou une explication suffit. Le connecteur ne change pas les réglages de confort ni les outils sur l’appareil.`,
  },
  "progression-famille": {
    name: "Progression et dialogue en famille",
    description: "Faire le point en famille sans inventer de progrès. Claude ne lit pas le journal de l’enfant.",
    text: `L’enfant peut revenir à son espace (/moi), à son carnet de tampons (/moi/carnet) et à ses projets (/moi/projets). Les cartes postales du Studio se retrouvent dans le carnet de créations (/hors-piste/carnet). Si un carnet est vide, partir d’une activité récente racontée par l’enfant ou d’une idée pour la prochaine carte postale. Le parent retrouve ce que Précepteur lui montre dans le Journal (/parents/journal) et gère les autorisations dans l’Espace Parents. Le connecteur ne lit pas ce journal, les résultats, les réponses de l’enfant ou ses devoirs locaux.
Pour un point famille, demander une réalisation que l’enfant souhaite montrer, une difficulté qu’il décrit et une prochaine action faisable. Distinguer qui a observé quoi et quand. Si le parent souhaite personnaliser un brouillon, list_children renvoie les champs autorisés par le moteur (matières, palier, niveau, passions, règles d’écriture). Si profile_shared vaut false, les règles du palier par défaut ne décrivent pas l’enfant. Demander une préférence simple au parent avant de conclure. Pour les leçons du cartable, utiliser list_lessons. Une leçon terminée peut encore mériter une révision. Les accusés de list_drafts concernent les contenus préparés par le connecteur. Ils ne mesurent pas l’apprentissage.`,
  },
} as const;

export const learningThemes = [
  "matieres", "anglais", "revisions", "competences", "projets", "esprit-critique", "outils", "progression-famille",
] as const satisfies readonly (keyof typeof parcours)[];

const confidentialite = `Proposer un parcours en français et le présenter comme une suggestion. Pour que l’échange soit limpide dès 8 ans, même avec des difficultés d’attention ou de lecture : proposer une seule action par consigne, des phrases courtes (une idée par phrase, 18 mots au plus), partir d’un fait concret observable avant tout terme savant pour expliquer le vrai « pourquoi », et traduire immédiatement chaque code, chiffre romain ou unité (ex. la pile (G), 4e millénaire av. J.-C. : de -4000 à -3001). Demander au plus deux précisions non identifiantes, par exemple un thème, un temps disponible ou la façon de répondre préférée. S’appuyer uniquement sur les éléments donnés ou autorisés par le parent. Ne pas deviner d’âge, de difficulté, de note ou de progression. Ne pas joindre de données de l’enfant, de photo ni de relevé au catalogue. Demander l’accord avant toute création de brouillon ou génération vocale. Le parent relit et envoie lui-même dans Précepteur, sauf s’il a autorisé la publication directe pour cet enfant.`;

const catalogue = {
  catalogue: {
    name: "Catalogue d’apprentissage de Précepteur",
    description: "Repérer le bon écran, la bonne ressource et les limites du connecteur parent.",
    text: [
      "Ce catalogue est générique. Les chemins ci-dessous désignent les écrans de Précepteur. Les outils du connecteur préparent des brouillons. Le parent les relit avant l’envoi, sauf s’il a autorisé la publication directe.",
      learningThemes.map(topic => `- ${parcours[topic].name} — ${PREFIX}${topic} — ${parcours[topic].description}`).join("\n"),
      confidentialite,
    ].join("\n\n"),
  },
  ...parcours,
};

export const learningResources: Resource[] = Object.entries(catalogue).map(([key, item]) => ({
  uri: PREFIX + key, name: item.name, description: item.description, mimeType: "text/markdown",
}));

export function readLearningResource(uri: string) {
  if (!uri.startsWith(PREFIX)) return undefined;
  const key = uri.slice(PREFIX.length);
  if (!Object.hasOwn(catalogue, key)) return undefined;
  const item = catalogue[key as keyof typeof catalogue];
  return { contents: [{ uri, mimeType: "text/markdown", text: `# ${item.name}\n\n${item.text}` }] } satisfies ReadResourceResult;
}

const prompts = {
  preparer_seance: { title: "Préparer une séance", theme: "matieres", action: "Choisir une idée à comprendre ou un devoir à organiser. Proposer une action puis un indice, et indiquer où l’enfant reprend." },
  travailler_anglais: { title: "Travailler l’anglais et l’écoute", theme: "anglais", action: "Proposer un court enchaînement écouter, reconnaître puis dire ou écrire. Distinguer option audio et contenu de leçon." },
  reviser_controle: { title: "Réviser un contrôle", theme: "revisions", action: "Demander le sujet et, si un contrôle est prévu, la date sans identifiant. Proposer un rappel aujourd’hui et, si la date est connue, un autre avant le contrôle." },
  exercer_competence: { title: "S’entraîner à un geste précis", theme: "competences", action: "Choisir un geste et une preuve observable. Proposer un premier essai guidé puis un exemple différent et une modalité de réponse." },
  lancer_projet: { title: "Lancer ou reprendre un projet", theme: "projets", action: "Proposer de regarder un exemple ou d’essayer une idée. Laisser l’enfant décider de son geste et du coup de main utile. Indiquer où retrouver son essai s’il souhaite le garder." },
  analyser_information: { title: "Vérifier une information", theme: "esprit-critique", action: "Choisir un dossier selon l’objectif. Préparer une question avant les indices et une autre pour une situation nouvelle, sans donner la conclusion du jeu." },
  faire_point_famille: { title: "Faire un point en famille", theme: "progression-famille", action: "Proposer trois questions sur une réalisation choisie, un obstacle observé et un prochain petit pas. Inviter le parent à consulter lui-même le journal dans Précepteur." },
} satisfies Record<string, { title: string; theme: keyof typeof parcours; action: string }>;

const argumentsPrompt = z.object({ duree: z.enum(["5", "10", "15"]).optional() }).strict();

export const learningPrompts: Prompt[] = Object.entries(prompts).map(([name, item]) => ({
  name, title: item.title, description: item.action,
  arguments: [{ name: "duree", description: "Temps disponible en minutes : 5, 10 ou 15.", required: false }],
}));

export function getLearningPrompt(name: string, args?: Record<string, string>): GetPromptResult | undefined {
  if (!Object.hasOwn(prompts, name)) return undefined;
  const item = prompts[name as keyof typeof prompts];
  const { duree } = argumentsPrompt.parse(args ?? {});
  const ressource = parcours[item.theme];
  return {
    description: item.title,
    messages: [{ role: "user", content: { type: "text",
      text: [item.action, duree ? `Temps disponible pour cette séance : ${duree} minutes.` : "",
        ressource.text, confidentialite].filter(Boolean).join("\n\n"),
    } }],
  };
}
