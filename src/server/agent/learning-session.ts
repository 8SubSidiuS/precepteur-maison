import { z } from "zod";
import { modelHref } from "@/ui/cosmos/modelTopics";
import { childKey, WRITING_RULES } from "@/shared/agent/schema";
import { learningResources, learningThemes, readLearningResource } from "./learning-catalog";
import { configuredMcpOrigin, knownChild } from "./service";
import { AgentError, transaction } from "./storage";

export const learningChoice = z.object({ theme: z.enum(learningThemes) }).strict();
const activityId = z.enum(["observatoire", "missions", "cartable", "copie", "atelier-codex", "microbit", "programmation-grille",
  "laboratoire-donnees", "double-tamis", "regie-spectacle", "lecteur", "confort", "carnet-creations"]);
export const learningSessionSchema = z.object({
  theme: learningChoice.shape.theme.optional().describe("Parcours choisi par l’enfant ou le parent."),
  activity: activityId.optional().describe("Activité précise demandée. Elle sélectionne aussi son thème."),
  child: childKey.optional().describe("Clé de list_children, uniquement pour adapter la séance au profil partagé."),
  minutes: z.number().int().positive().max(1440).optional().describe("Temps disponible en minutes. Par défaut, dix minutes."),
}).strict();

const stepSchema = z.object({ phase: z.enum(["choose", "try", "reflect"]), minutes: z.number().int().positive(), instruction: z.string() });
const sessionResult = z.discriminatedUnion("status", [
  z.object({ status: z.literal("choose_theme"), next_action: z.string(), choices: z.array(z.object({
    theme: learningChoice.shape.theme, title: z.string(), uri: z.string(), activities: z.array(activityId),
  })) }),
  z.object({ status: z.literal("cancelled") }),
  z.object({
    status: z.literal("ready"), theme: learningChoice.shape.theme, minutes: z.number().int().positive(),
    shared_profile: z.object({
      age_band: z.string(), grade: z.string(), subjects: z.array(z.string()),
      passions: z.array(z.object({ label: z.string(), nuance: z.string() })), writing_rules: z.record(z.string(), z.number()),
    }).nullable(),
    activity_path: z.string(), activity_url: z.string(), steps: z.array(stepSchema),
    guide_uri: z.string(), guide: z.string(), next_action: z.string(),
  }),
]);
// MCP requires an object at the root of every tool output schema, including unions of objects.
export const learningSessionOutput = { ...z.toJSONSchema(sessionResult, { target: "draft-7" }), type: "object" as const };

export async function sharedLearningProfile(child?: string) {
  if (!child) return null;
  await knownChild(child);
  return transaction(data => {
    const p = data.profiles.find(p => p.child === child);
    return p ? { age_band: p.age_band, grade: p.grade, subjects: p.subjects,
      passions: p.passions, writing_rules: WRITING_RULES[p.age_band] } : null;
  }, { write: false });
}
type SharedProfile = Awaited<ReturnType<typeof sharedLearningProfile>>;

function allowed(profile: SharedProfile, theme: (typeof learningThemes)[number], id?: z.infer<typeof activityId>) {
  if (!profile) return true;
  if (theme === "anglais") return profile.subjects.includes("anglais");
  if (id === "observatoire") return profile.subjects.includes("physique_chimie");
  return true;
}

export function learningOptions(profile: SharedProfile) {
  return learningThemes.filter(theme => allowed(profile, theme)).map(theme => {
    const uri = `precepteur://apprentissage/${theme}`;
    const resource = learningResources.find(r => r.uri === uri)!;
    return { theme, title: resource.name, uri,
      activities: activityId.options.filter(id => activityThemes(id).includes(theme) && allowed(profile, theme, id)) };
  });
}

// Each suggestion opens an existing screen. Claude can adapt the example to the child's own idea.
const activities = {
  matieres: {
    path: "/lecons", choose: "Choisis une idée de ton cours que tu aimerais expliquer.",
    try: "Explique de mémoire une idée de ta leçon.",
    reflect: "En relisant le cours, quel détail veux-tu ajouter ?",
  },
  anglais: {
    path: "/outils?outil=anglais", choose: "Choisis un mot anglais que tu voudrais utiliser aujourd’hui.",
    try: "Invente une phrase avec un mot anglais de ton choix.",
    reflect: "Comment pourrais-tu réutiliser ce mot dans une situation différente ?",
  },
  revisions: {
    path: "/lecons#controles-titre", choose: "Choisis un sujet du contrôle ou d’une leçon récente.",
    try: "De mémoire, explique une idée du contrôle ou d’une leçon récente.",
    reflect: "Que voudrais-tu vérifier demain ?",
  },
  competences: {
    path: "/dojo", choose: "Choisis un geste que tu veux essayer dans le Permis PC.",
    try: "Essaie un geste proposé dans le Permis PC.",
    reflect: "Que voudrais-tu refaire ou changer au prochain essai ?",
  },
  projets: {
    path: "/hors-piste/studio", choose: "Pars de ton idée ou regarde un exemple du Carnet de curiosités.",
    try: "Essaie un geste de ton choix ou observe ce qui se passe.",
    reflect: "Note une idée pour plus tard si tu veux.",
  },
  "esprit-critique": {
    path: "/hors-piste/detective", choose: "Choisis une affirmation à vérifier dans une enquête.",
    try: "Compare la source de l’affirmation avec un deuxième indice.",
    reflect: "Quelle preuve pourrait te faire changer d’avis ?",
  },
  outils: {
    path: "/outils", choose: "Choisis une action pour laquelle tu aimerais un coup de main.",
    try: "Essaie l’outil sur un exemple que tu connais.",
    reflect: "Est-ce que ton outil t’a aidé ? Comment ?",
  },
  "progression-famille": {
    path: "/moi/carnet", choose: "Quelle activité récente as-tu envie de raconter ?",
    try: "Montre un tampon ou raconte une activité que tu as aimée.",
    reflect: "Qu’aimerais-tu essayer ensuite ?",
  },
} satisfies Record<(typeof learningThemes)[number], { path: string; choose: string; try: string; reflect: string }>;

const specificActivities = {
  "regie-spectacle": { theme: "projets", path: "/hors-piste/studio/projets?essai=regie",
    choose: "Regarde la scène ou prends la régie.",
    try: "Regarde l’exemple ou choisis quand lancer la flûte.",
    reflect: "Rejoue si tu veux. Tu peux aussi garder ta répétition." },
  observatoire: { theme: "matieres", path: modelHref("base", "ballon"), choose: "Où ira le ballon si tu ouvres la main ?",
    try: "Choisis « Lâcher le ballon » et observe où il va.",
    reflect: "Le ballon est-il allé où tu l’attendais ?" },
  missions: { theme: "matieres", path: "/missions", choose: "Choisis un devoir à commencer.",
    try: "Essaie la première étape avec tes propres mots.",
    reflect: "Comment sauras-tu que cette étape est terminée ?" },
  cartable: { theme: "matieres", path: "/moi/cartable", choose: "Choisis une question et retrouve un document qui pourrait y répondre.",
    try: "Montre le passage qui t’aide à répondre.",
    reflect: "À quelle partie de ta question n’as-tu pas encore répondu ?" },
  copie: { theme: "revisions", path: "/copie", choose: "Choisis une copie ici ou rappelle-toi un exercice difficile.",
    try: "Lis une astuce ou pense à un exercice qui t’a bloqué.",
    reflect: "Que pourrais-tu vérifier dans ton prochain exercice ?" },
  "atelier-codex": { theme: "projets", path: "/hors-piste/studio/coder", choose: "Quelle petite application aimerais-tu inventer ?",
    try: "Teste ton programme avec un mot ou un nombre de ton choix.",
    reflect: "Ton programme a-t-il réagi comme tu l’avais prévu ?" },
  microbit: { theme: "projets", path: "/hors-piste/studio/microbit", choose: "Choisis ce que la carte micro:bit doit faire à l’écran.",
    try: "Essaie ton idée sur la carte à l’écran.",
    reflect: "Que voudrais-tu changer dans la réaction de ta carte ?" },
  "programmation-grille": { theme: "projets", path: "/hors-piste/studio/programmer", choose: "Choisis un trajet à faire sur la grille.",
    try: "Lance ton programme et observe son trajet.",
    reflect: "Quelle instruction te permettrait de modifier le trajet ?" },
  "laboratoire-donnees": { theme: "esprit-critique", path: "/hors-piste/studio/donnees", choose: "Imagine deux colis de même longueur, l’un plus lourd que l’autre.",
    try: "Avec un adulte, compare les quais de deux colis de même longueur.",
    reflect: "Quelle mesure la règle du port utilise-t-elle ?" },
  "double-tamis": { theme: "projets", path: "/hors-piste/studio/double-tamis", choose: "Choisis une de tes idées.",
    try: "Compare ton idée avec l’exemple du cours.",
    reflect: "Qu’aimerais-tu garder dans le Coffre à pépites ?" },
  lecteur: { theme: "outils", path: "/outils?outil=lecteur", choose: "Choisis un court passage que tu veux comprendre.",
    try: "Raconte avec tes mots le passage lu ou écouté.",
    reflect: "À quel endroit voudrais-tu revenir pour vérifier ?" },
  confort: { theme: "outils", path: "/moi/confort", choose: "Choisis un réglage que tu aimerais essayer.",
    try: "Compare deux réglages sur la même petite tâche.",
    reflect: "Quel réglage veux-tu garder aujourd’hui ?" },
  "carnet-creations": { theme: "progression-famille", path: "/hors-piste/carnet", choose: "Choisis une création du Studio ou imagine la prochaine.",
    try: "Montre une carte postale ou décris celle que tu aimerais créer.",
    reflect: "Quel détail aimerais-tu garder ?" },
} satisfies Record<z.infer<typeof activityId>, { theme: (typeof learningThemes)[number]; path: string; choose: string; try: string; reflect: string }>;

function activityThemes(id: z.infer<typeof activityId>): readonly (typeof learningThemes)[number][] {
  if (id === "double-tamis" || id === "laboratoire-donnees") return ["projets", "esprit-critique"];
  return [specificActivities[id].theme];
}

/** Le modèle reçoit seulement les préférences que la famille a partagées pour cet enfant. */
export function planLearningSession({ theme: requestedTheme, activity: id, minutes = 10 }: z.infer<typeof learningSessionSchema>, profile: SharedProfile) {
  const selected = id ? specificActivities[id] : undefined;
  if (requestedTheme && id && !activityThemes(id).includes(requestedTheme))
    throw new AgentError(`Parcours possibles pour cette activité : ${activityThemes(id).join(", ")}. Choisissez un parcours ou envoyez seulement activity.`);
  const theme = requestedTheme ?? selected?.theme;
  if (!theme) return { status: "choose_theme", choices: learningOptions(profile),
    next_action: "Présenter des idées selon la demande du parent et laisser l’enfant choisir. " +
      "Rappeler cet outil avec le thème choisi, ajouter l’activité si elle a été choisie et conserver les arguments minutes et child déjà fournis." };
  if (!allowed(profile, theme, id)) throw new AgentError("Cette matière n’est pas autorisée dans le profil partagé. Choisissez une autre activité.");
  const uri = `precepteur://apprentissage/${theme}`;
  const guide = readLearningResource(uri)!.contents[0].text;
  const choice = minutes >= 3 ? Math.max(1, Math.floor(minutes / 5)) : 0;
  const review = minutes >= 2 ? Math.max(1, Math.floor(minutes / 5)) : 0;
  const activity = selected ?? activities[theme];
  const attempt = minutes - choice - review;
  return { status: "ready", theme, minutes, shared_profile: profile,
    activity_path: activity.path, activity_url: new URL(activity.path, configuredMcpOrigin()).href,
    steps: [
      { phase: "choose", minutes: choice, instruction: activity.choose },
      { phase: "try", minutes: attempt, instruction: activity.try },
      { phase: "reflect", minutes: review, instruction: activity.reflect },
    ].filter(step => step.minutes > 0),
    guide_uri: uri, guide,
    next_action: "À partir du guide, proposer une activité concrète liée à l’objectif exprimé. " +
      "Présenter une consigne à la fois. L’enfant choisit son sujet et peut répondre à l’oral, par écrit ou en montrant son essai. " +
      (theme === "projets" ? "Un exemple peut précéder son idée. Laisser l’enfant garder ou passer le relais, demander un indice, recommencer ou s’arrêter. La relecture est facultative."
        : "Terminer par une observation ou une question qu’il peut vérifier lui-même."),
  };
}
