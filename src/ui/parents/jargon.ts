/**
 * Jargon des moteurs → mots courants, pour l'Espace Parents (fonctions pures, testées).
 *
 * Les moteurs écrivent leurs « pourquoi » en langage de chercheur : « Z-score contextuel = -1.47 (parfaitement
 * aligné avec le contexte C(t)). Sanctuarisation du Flow actif », « délestage mécanique complet », codes de
 * réglages (`linguistic_calibration.max_words_per_ai_turn: 28 -> 24`)… Un parent doit lire des phrases, pas des
 * formules. Ces règles s'appliquent à tout texte moteur (voir `plainText` dans format.ts) ; les vues principales
 * (vue d'ensemble, « Pourquoi » du Laboratoire) utilisent en plus des phrases écrites pour le parent (`signals.ts`).
 *
 * Chaque règle est une phrase ou un terme précis : si un moteur change son texte, la règle ne s'applique plus et
 * le test de balayage (`jargon-parent.test.ts`) le signale.
 */

import { CRAN_LABELS } from './labels';

type Replacer = string | ((substring: string, ...args: string[]) => string);

const toNumber = (value: string) => Number.parseFloat(value.replace(',', '.'));

/**
 * Un écart de démarrage (z-score) dit en mots. Le moteur compare le temps de démarrage à ce qu'il attend ce soir-là
 * (fatigue, journée chargée, difficulté de l'énoncé) : « prévu ce soir » est donc plus juste que « habituel ».
 */
export function startPhrase(z: number): string {
  if (!Number.isFinite(z)) return 'conforme à ce qui est attendu ce soir';
  if (z <= -1) return 'bien plus rapide que prévu ce soir';
  if (z < -0.35) return 'un peu plus rapide que prévu ce soir';
  if (z <= 0.35) return 'conforme à ce qui est attendu ce soir';
  if (z < 1) return 'un peu plus lent que prévu ce soir';
  if (z < 1.8) return 'plus lent que prévu ce soir';
  return 'beaucoup plus lent que prévu ce soir';
}

/** La charge de la journée de classe (0 à 1) dite en mots. */
export function dayLoadPhrase(value: number): string {
  if (value >= 0.72) return 'journée très chargée';
  if (value >= 0.45) return 'journée chargée';
  return 'journée légère';
}

/** L'énergie déclarée ou estimée (0 à 1) dite en mots. */
export function energyPhrase(value: number): string {
  if (value >= 0.7) return 'bonne énergie';
  if (value >= 0.45) return 'énergie moyenne';
  return 'énergie basse';
}

function documentLoadPhrase(value: number): string {
  if (value >= 0.7) return 'énoncé très chargé';
  if (value >= 0.45) return 'énoncé chargé';
  return 'énoncé court et simple';
}

/** Classement de l'appui sur F6 (« Tu dis n'importe quoi ! ») dit en mots. */
const F6_CLASSES: Record<string, string> = {
  VRAI_POSITIF_RAPIDE: 'appui sur F6 pendant un bluff',
  VRAI_POSITIF_REFLECHI: 'appui sur F6 pendant un bluff',
  FAUX_POSITIF_SCEPTIQUE: 'appui sur F6 sans bluff affiché',
  SPAM_IMPULSIF: 'appui sur F6',
};

/** Statuts des passions dans les réglages (`BOOSTED_PRIMARY`…). */
const PASSION_STATUS: Record<string, string> = {
  BOOSTED_PRIMARY: 'mise en avant',
  ACTIVE_SECONDARY: 'présente en second plan',
  COOLING_DOWN_48H: 'en pause deux jours',
  PAUSED: 'en pause',
};

/** Méthodes de grammaire des réglages (`TEMPORAL_SHIFT_FIRST`…). */
const GRAMMAR_ORDER: Record<string, string> = {
  TEMPORAL_SHIFT_FIRST: 'commencer par le changement de temps',
  VOICE_COLOR_BLOCKS_FIRST: 'commencer par la voix et les blocs de couleur',
  SUBJECT_VERB_FIRST: 'commencer par le sujet et le verbe',
};

const cranLabel = (code: string) => CRAN_LABELS[code as keyof typeof CRAN_LABELS] ?? code;

/** « f.o.o_bar » → « f o o bar » : dernier recours pour un code de réglage inconnu. */
function humanizeCode(code: string): string {
  return code.replace(/[._]+/g, ' ').trim().toLowerCase();
}

/**
 * Une ligne de changement de réglage (`double_task_arbitration.keyboard_radar_delay_ms: 2000ms -> 1800ms`)
 * dite en phrase. Renvoie `null` si la ligne n'a pas cette forme.
 */
export function describeSettingChange(line: string): string | null {
  const match = line.trim().match(/^([a-z][a-z0-9]*(?:_[a-z0-9]+)*)\.([a-z][a-z0-9_]*):\s*(.+)$/);
  if (!match) return null;
  const [, group, key, rest] = match;
  const change = rest.match(/^(.+?)\s*(?:->|→)\s*(.+)$/);

  if (group === 'linguistic_calibration' && key === 'max_words_per_ai_turn' && change) {
    return `Longueur maximale d’une réponse de Précepteur : ${parseInt(change[2], 10)} mots (avant : ${parseInt(change[1], 10)}).`;
  }
  if (group === 'linguistic_calibration' && key === 'syntactic_split_threshold_words' && change) {
    return `Énoncé découpé dès ${parseInt(change[2], 10)} mots (avant : ${parseInt(change[1], 10)}).`;
  }
  if (group === 'double_task_arbitration' && key === 'keyboard_radar_delay_ms' && change) {
    const [before, after] = [parseInt(change[1], 10), parseInt(change[2], 10)];
    const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
    return `Aide au clavier (repères F et J) proposée après ${seconds(after)} (avant : ${seconds(before)}).`;
  }
  if (group === 'subject_heuristics' && key === 'francais_grammaire') {
    const code = rest.match(/^([A-Z_]+)/)?.[1] ?? '';
    const order = GRAMMAR_ORDER[code] ?? humanizeCode(code);
    return `Grammaire française : ${order}.`;
  }
  if (group === 'passions_20_80_policy') {
    const passion = key.replace(/_/g, ' ');
    if (change) {
      const [before, after] = [change[1], change[2]].map((code) => PASSION_STATUS[code.trim()] ?? humanizeCode(code));
      return `Passion « ${passion} » : ${before}, puis ${after}.`;
    }
    const added = rest.match(/^ajoutée\s*\(([A-Z_0-9]+)\)/);
    if (added) return `Passion « ${passion} » ajoutée (${PASSION_STATUS[added[1]] ?? humanizeCode(added[1])}).`;
    if (/^retirée/.test(rest)) return `Passion « ${passion} » retirée.`;
  }
  return `${humanizeCode(`${group} ${key}`)} : ${rest.replace(/\s*(?:->|→)\s*/g, ' puis ')}`;
}

/** Règles ordonnées, du plus précis au plus général. */
export const JARGON_RULES: Array<[RegExp, Replacer]> = [
  // --- Accords que les moteurs laissent entre parenthèses : « 2 marqueur(s) » se lit « 2 marqueurs », « 1 marqueur », « 0 marqueur » ---
  [/\b(\d+) marqueur\(s\)/g, (_m, n) => `${n} ${Number(n) > 1 ? 'marqueurs' : 'marqueur'}`],
  [/\b(\d+) connecteur\(s\) causal\/causaux/g, (_m, n) => `${n} ${Number(n) > 1 ? 'mots de raisonnement' : 'mot de raisonnement'}`],
  [/\b(\d+) saut\(s\)/g, (_m, n) => `${n} ${Number(n) > 1 ? 'sauts' : 'saut'}`],

  // --- Ponctuation technique ---
  [/`/g, ''],
  [/\[\s*\?\s*\]/g, '« ? »'],
  // « [ texte ] » au milieu d'une phrase (le préfixe est déjà retiré par splitTag) devient une parenthèse.
  [/\[\s*([^\]]+?)\s*\]/g, (_m, inner) => `(${inner})`],

  // --- Démarrage (z-score) ---
  [/\s*\(parfaitement aligné avec le contexte C\(t\)\)/gi, ''],
  [/\(\s*Z-score(?: contextuel| TTFK)?\s*=\s*([+-]?\d+(?:[.,]\d+)?)\s*\)/gi, (_m, z) => `(${startPhrase(toNumber(z))})`],
  [/Z-score(?: contextuel| TTFK)?\s*=\s*([+-]?\d+(?:[.,]\d+)?)/gi, (_m, z) => `démarrage ${startPhrase(toNumber(z))}`],
  [/\bTTFK de (\d+(?:[.,]\d+)?)\s?s\b/g, (_m, s) => `temps pour démarrer : ${s} s`],
  [/Sanctuarisation (?:du|de l[’'])\s*(?:Flow|hyperfocus)(?: actif)?/gi, 'Concentration protégée'],
  [/Sanctuaire de Flow F5 \(«[^»]*»\) : /g, 'Votre enfant a demandé le calme : '],
  [/Sanctuaire de Flow(?: actif| F5)?/gi, 'Concentration protégée'],

  // --- Charge de la journée, énergie, densité du document ---
  [/\bprosodie\s*-?\d+\s?%/gi, 'voix très fatiguée'],
  [/\(\s*(?:SEDS|charge de la journée)\s*=\s*(\d+(?:[.,]\d+)?)(?:\s*,\s*voix très fatiguée)?\s*\)/gi, (_m, v) => `(${dayLoadPhrase(toNumber(v))})`],
  [/\(\s*Énergie\s*=\s*(\d+(?:[.,]\d+)?)\s*,\s*(?:SEDS|charge de la journée)\s*=\s*(\d+(?:[.,]\d+)?)\s*\)/gi, (_m, e, s) => `(${energyPhrase(toNumber(e))}, ${dayLoadPhrase(toNumber(s))})`],
  [/\(\s*TCLI\s*=\s*(\d+(?:[.,]\d+)?)\s*\)/gi, (_m, v) => `(${documentLoadPhrase(toNumber(v))})`],
  [/\bTCLI\s*=\s*(\d+(?:[.,]\d+)?)/g, (_m, v) => documentLoadPhrase(toNumber(v))],
  [/\bSEDS\s*=\s*(\d+(?:[.,]\d+)?)/g, (_m, v) => dayLoadPhrase(toNumber(v))],
  [/(?<![\p{L}])Énergie\s*=\s*(\d+(?:[.,]\d+)?)/gu, (_m, v) => energyPhrase(toNumber(v))],
  [/(?<![\p{L}])énergie\s+(\d+(?:[.,]\d+)?)/gu, (_m, v) => energyPhrase(toNumber(v))],

  // --- Cas de vigilance ---
  [/fautes de voisinage clavier AZERTY post-escalade/gi, 'fautes de frappe sur des touches voisines après l’escalade'],
  [/fautes de voisinage clavier AZERTY/gi, 'fautes de frappe sur des touches voisines'],
  [/micro-étapes co-résolues/gi, 'petites étapes faites à deux'],
  [/balayages\s*["«]\s*essuie-glace\s*["»]\s*du pointeur/gi, 'allers-retours du curseur sur l’énoncé'],
  [
    /Activation automatique de la Loupe d['’]Isolation Visuelle\s*\(masquage des sous-questions suivantes\)/gi,
    'À l’écran, seule la consigne en cours reste bien visible',
  ],
  [/ouverture d['’]un étayage analogique \(Ferry\/Escalade\)/gi, 'un schéma avec une image familière (ferry, escalade) est proposé'],
  [/programmation automatique d['’]un Écho de (\d+)\s?s à J\+3/gi, (_m, s) => `un petit rappel de ${s} secondes est programmé dans trois jours`],
  [/Étayage analogique activé pour aider/gi, 'Une image familière est proposée pour aider'],
  [/AUCUNE pénalité de maîtrise ni Écho J\+3/g, 'aucune baisse de maîtrise et aucun rappel dans trois jours'],
  // Une seule notion, un seul nom : « soirée mise de côté » (le moteur dit « Quarantaine Statistique », « Journée Hors-Piste », « OUTLIER_QUARANTINED »).
  // « Hors-piste » est l'univers de l'enfant, jamais cette notion.
  [/car la séance est protégée en Quarantaine Statistique/gi, 'car la soirée est mise de côté'],
  [/\(\s*Quarantaine Statistique active\s*:\s*séance exclue des moyennes de maîtrise et des mutations nocturnes du Génome\s*\)/gi, '(soirée mise de côté : exclue des moyennes de maîtrise et des mises à jour nocturnes des réglages)'],
  // Le nom entre parenthèses derrière « Quarantaine Statistique » dit la même chose : on ne le dit qu'une fois.
  [/\s*\(\s*(?:«\s*|")?Journée Hors-Piste(?:\s*»|")?\s*\)/gi, ''],
  [/Séance en Quarantaine Statistique/gi, 'Soirée mise de côté'],
  [/Quarantaine Statistique Active/g, 'soirée mise de côté'],
  [/Quarantaine Statistique/gi, 'soirée mise de côté'],
  [/Séance marquée OUTLIER_QUARANTINED/g, 'Soirée mise de côté'],
  [/\b(mis|mise)\s+(cette soirée|ce soir|la soirée)\s+en mode Hors-Piste/gi, '$1 $2 de côté'],
  [/\b(?:Journée|Soirée)\s+Hors-Piste\b/gi, 'soirée mise de côté'],
  [/Gel de l['’]évaluation et bascule en Mode Bivouac/gi, 'Évaluation suspendue et passage en mode allégé'],
  // Les contrôles annoncés s'appellent « contrôles à venir » partout (le moteur dit « Radar d'Horizon »).
  [/contrôle du Radar d['’]Horizon/gi, 'contrôle à venir'],
  [/Radar d['’]Horizon/gi, 'calendrier des contrôles à venir'],
  // L'espace de jeu de l'enfant s'appelle « Loisirs » (le moteur écrit « Hors-Piste ») ; les soirées mises de côté sont traitées plus haut.
  [/\bHors[- ]Piste\b/g, 'Loisirs'],

  // --- Rythme de la soirée ---
  [/Rythme attentionnel nominal/gi, 'Rythme d’attention normal'],
  [/Proposition d['’]une Pause Mouvement de 60s hors écran/gi, 'Une pause mouvement d’une minute, loin de l’écran, est proposée'],
  [/ pour réoxygéner le cortex préfrontal avant le bloc suivant/gi, ' avant le bloc suivant'],
  // Des chiffres de frappe (ceux de la démonstration, ou réellement transmis) ne disent pas un état : la règle s'applique d'après eux.
  [/détection d['’]un effondrement de la réserve exécutive/gi, 'Précepteur propose d’alléger la fin du travail, d’après la façon de taper'],
  [/ralentissement (?:IKI|rythme de frappe)\s*\+?(\d+)\s?%/gi, (_m, p) => `frappe ralentie de ${p} %`],
  [/\bIKI\s*\+(\d+)\s?%/g, (_m, p) => `frappe ralentie de ${p} %`],
  [/\bBackspace\s*(\d+)\s?%/g, (_m, p) => `${p} % d’effacements`],
  [/Clôture en Mode Atterrissage Rapide \((\d+)s\)/gi, (_m, s) => `La séance se termine en douceur, en ${s} secondes,`],

  // --- Façon de répondre ---
  [/Charge conceptuelle 6e élevée\s*:\s*délestage mécanique complet pour réserver 100\s?% de la mémoire de travail au raisonnement/gi, 'Notion exigeante : la saisie est réduite au minimum pour garder toute l’attention pour réfléchir'],
  [/Charge conceptuelle 6e élevée/gi, 'Notion exigeante'],
  [/délestage mécanique/gi, 'moins de choses à taper'],
  [/Fatigue motrice des doigts détectée/gi, 'Doigts fatigués'],
  [/neutralisation du clavier au profit de la Voix et des Briques Clic-Clic/gi, 'le clavier passe au second plan. Votre enfant peut parler ou toucher des étiquettes'],
  [/Réservoir exécutif élevé et notion maîtrisée\s*:\s*ouverture du défi d['’]autonomie \(Palier 3\/4 ou quota ε-Stretch de 15\s?%\)/gi, 'En forme et à l’aise avec la notion. De temps en temps, un exercice avec un peu moins d’aide est proposé'],
  // L'état nominal du moteur conclut « fluidité motrice, visuelle et énergétique nominale » : aucun écran ne mesure ces trois fluidités
  // (ni les effacements, ni le temps de démarrage, voir la carte « À l’écran »). Ce que l'on sait : rien n'est adapté.
  [/Aucune déformation d['’]interface requise \(fluidité motrice, visuelle et énergétique nominale\)\.?/g, 'Rien n’est adapté : l’écran reste comme d’habitude.'],
  [/Équilibre optimal\s*:\s*saisie assistée avec traduction directe des chiffres AZERTY sans Maj, Clavier-Radar F\/J et amorçage à 50\s?%/gi, 'Aide au clavier : chiffres sans la touche Maj, repères sur les touches F et J, et début de réponse proposé'],

  // --- Télécommande ---
  [/classé en \(([A-Z_]+)\)/g, (_m, code) => `classé comme « ${F6_CLASSES[code] ?? humanizeCode(code)} »`],
  [/Renforce le capteur HCR\/CER d['’]esprit critique face à l['’]IA/g, 'Entraîne le regard critique face à l’intelligence artificielle'],
  [/Réduction immédiate du plafond lexical à (\d+) mots et enregistrement d['’]un score PEPS négatif sur la verbosité du tour précédent/gi, (_m, n) => `Les réponses sont limitées à ${n} mots, et la réponse précédente est notée comme trop longue`],
  [/Bascule du canal verbal vers le canal visuo-spatial \/ métaphore/gi, 'Passage d’une explication en mots à un schéma ou une image'],
  [/Arbitrage de la double tâche\s*:\s*suppression immédiate du coût graphomoteur/gi, 'Écrire est mis de côté'],
  [/Sanctuarisation de l['’]hyperfocus\s*:\s*suspension de toutes les interventions proactives/gi, 'Précepteur n’interrompt plus votre enfant'],

  // --- Niveau d'aide (étayage) ---
  [/\s*(?:→|->)\s*(?=Proposition simulée)/g, '. '],
  [/Proposition simulée de réduction de l['’]aide d['’]un cran \(\s*(E[1-4])\s*(?:→|->|puis)\s*(E[1-4])\s*\)/g, (_m, a, b) => `Proposition simulée : réduire l’aide de « ${cranLabel(a)} » à « ${cranLabel(b)} »`],
  [/\s*(?:→|->)\s*Désétayage automatique d['’]un cran \(\s*(E[1-4])\s*(?:→|->)\s*(E[1-4])\s*\)/g, (_m, a, b) => `, et l’aide est réduite d’un cran (de « ${cranLabel(a)} » à « ${cranLabel(b)} »)`],
  [/Pénalité R_t\s*=\s*[+-]?\d+(?:[.,]\d+)?\s+sur l['’]aide trop directive et activation du Micro-Arrêt Réflexif/gi, 'L’aide trop directive est moins récompensée, et un petit arrêt pour réfléchir est demandé'],
  [/Micro-Arrêt Réflexif/gi, 'petit arrêt pour réfléchir'],
  [/seul le coût graphomoteur l['’]a freinée/gi, 'seule la fatigue de l’écriture l’a freinée'],
  [/coût graphomoteur/gi, 'fatigue de l’écriture'],
  [/passage au cran d['’](?:étayage|aide) (E[1-4])/g, (_m, c) => `passage au niveau « ${cranLabel(c)} »`],
  [/\bau cran (E[1-4])\b/g, (_m, c) => `au niveau « ${cranLabel(c)} »`],
  [/\bcran (E[1-4])\b/g, (_m, c) => `niveau « ${cranLabel(c)} »`],
  [/seuils de désétayage/gi, 'seuils de réduction de l’aide'],
  [/(?<![\p{L}])étayage(?![\p{L}])/giu, 'aide'],
  [
    /Mutation Télégraphe Proactive( \([^)]*\))? : Saisie abrégée 3 mots \+ Briques activées/g,
    'Quelques mots suffiraient, et Précepteur en ferait une phrase$1',
  ],
  [/Mode Télégraphe\/Briques/g, 'réponse en quelques mots ou avec des étiquettes'],
  [/Mode Télégraphe/g, 'réponse en quelques mots'],

  // --- Disposition de l'écran (Laboratoire, mode expert) : un nom de variable ou une inéquation en caractères ASCII ---
  // Le réglage porte un nom de moteur (« Loi de Fitts », « Densité Bivouac ») : on dit à la place ce qui l'a déclenché.
  [/Mutation Motrice F4 : /g, 'Votre enfant a demandé à moins écrire : '],
  [/Mutation Motrice Auto \(après une activité sportive, aucune frappe mesurée\) : /g, 'Après une activité sportive : '],
  [/Mutation Motrice Auto \(mains fatiguées, d['’]après le contexte\) : /g, 'Mains peut-être fatiguées ce soir : '],
  [/Mutation Loi de Fitts \(aide Saisie allégée cochée\) : /g, 'Aide « Moins de choses à taper » cochée : '],
  [/Mutation Loi de Fitts \(Overshoot [^)]*\) : /g, 'La souris dépasse souvent les boutons : '],
  [/Mutation Visuo-Spatiale Auto \([^)]*\) : Loupe sur la phrase en cours, /g, 'Énoncé chargé : la phrase en cours est mise en avant, '],
  // Le moteur cite d'anciens noms de boutons (« 1re dégaine ») : on dit ce que l'enfant a demandé.
  [/Mutation Télécommande F1 \(«[^»]*»\) : /g, 'Votre enfant a demandé un texte plus court : '],
  [/Mutation Télécommande F2 \(«[^»]*»\) : /g, 'Votre enfant a demandé une autre explication : '],
  [/Mutation Télécommande F3 \(«[^»]*»\) : /g, 'Votre enfant a demandé de l’aide pour commencer : '],
  [/Mutation Télécommande F6 \(«[^»]*»\) : /g, ''],
  [/Mutation Décodage Lecture \(aide Lecture accompagnée cochée\) : /g, 'Aide « Lecture accompagnée » cochée : '],
  [/Mutation Filet de Sécurité «[^»]*» : /g, 'Soirée difficile : '],
  [/Mutation Densité Bivouac : /g, 'Rythme allégé ce soir : '],
  [
    /Mutation Motrice Auto \(Z_voisinage = [^)]*\)\s*:\s*Champs transformés en Briques Magnétiques Cliquables \+ Push-to-Talk/g,
    'Les doigts se trompent souvent de touche : la réponse se donne avec des étiquettes à toucher, ou à la voix',
  ],
  [
    /Mutation Décodage Lecture \((\d+(?:[.,]\d+)?) mots\/min < \d+\)\s*:\s*Interligne \+\d+\s?%, règle de lecture suivie et mots-pivots en gras/g,
    // La « règle de lecture » du moteur n'est dessinée sur aucun écran : seuls l'espacement et le gras le sont.
    (_m, wpm: string) => `Lecture lente (${wpm} mots par minute) : les lignes sont plus espacées et les mots-clés sont en gras`,
  ],
  [/\(vitesse de lecture (\d+(?:[.,]\d+)?) mots\/min < \d+\)/g, (_m, wpm: string) => `(lecture lente : ${wpm} mots par minute)`],
  [/ > (\d+) mots\b/g, ' de plus de $1 mots'],

  // --- Propositions de nouveaux outils (cartes du Laboratoire) ---
  // La phrase que le moteur écrit pour une proposition faite depuis le formulaire. Le temps (2,35 σ) et la baisse de
  // mémorisation (45 %) y sont des valeurs FIXES du formulaire, jamais une mesure de l'enfant : on ne les répète pas.
  [
    /Détection nocturne sur (« [^»]+ ») : durée à \+?\d+(?:[.,]\d+)?\s?σ, Palier 4 non atteint après (\d+) mutations UI et chute de rétention à J\+10 de \d+(?:[.,]\d+)?\s?%\./g,
    (_m, topic: string, n: string) =>
      `Difficulté signalée sur ${topic} : le temps passé est nettement plus long, ${n === '1' ? '1 aide essayée n’a' : `${n} aides essayées n’ont`} pas suffi. L’exercice n’est pas encore réussi sans aide.`,
  ],
  // Les propositions d'exemple (profil de démonstration).
  [/\s*\(\s*\+?\d+(?:[.,]\d+)?\s?σ\s*\)/g, ''],
  [/(\d+) mutations UI(?: tentées)?/g, (_m, n: string) => `${n} aides essayées`],
  [/\ble Palier 4\b/g, 'l’autonomie complète'],
  // Le badge d'un détour de 90 secondes s'appelle « Raccourci de Collégienne » : un parent de garçon ne le lit pas à son fils.
  [/\bRaccourci de Collégienne\b/g, 'Raccourci de collège'],
  [/une chute de rétention à J\+10 de (\d+(?:[.,]\d+)?)\s?%/g, (_m, p: string) => `une baisse de ${p} % de ce qui est retenu dix jours plus tard`],
  [/\s*compilé en PrecepteurWidgetDSL/g, ''],
  [/\bPrecepteurWidgetDSL\s+/g, ''],
  [
    /(\d+(?:[.,]\d+)?)\s?(km|hm|dam|dm|cm|mm|m|kg|hg|dag|mg|g|dL|cL|mL|L)\s*(?:->|→)\s*(\d+(?:[.,]\d+)?)\s?(km|hm|dam|dm|cm|mm|m|kg|hg|dag|mg|g|dL|cL|mL|L)\b/g,
    (_m, a: string, ua: string, b: string, ub: string) => `de ${a} ${ua} à ${b} ${ub}`,
  ],
  // Un outil imaginé par l'enfant au Studio : ni le préfixe du moteur, ni le code de son type « (INTERACTIVE_METAPHOR_SIMULATOR) ».
  [/Outil Co-Conçu\s*:\s*/g, ''],
  [/\s*\([A-Z]+(?:_[A-Z0-9]+)+\)/g, ''],

  // --- Réglages et nuit ---
  [/Rêve Consolidateur \(02h00(?: — (v\d+))?\)/g, (_m, v) => (v ? `Relecture de la nuit (${v})` : 'Relecture de la nuit')],
  // Les textes des réglages disent encore « Rêve nocturne » : l'Espace Parents l'appelle « Relecture de la nuit ».
  [/Rêve nocturne/g, 'Relecture de la nuit'],
  [/([Ll])e rêve nocturne/g, '$1a relecture de la nuit'],
  [/du rêve nocturne/g, 'de la relecture de la nuit'],
  [/Conformément au Tome 7 §\s*\d+(?:[.,]\d+)?,\s*(\p{L})/gu, (_m, letter) => letter.toUpperCase()],
  [/\s*\(Tome \d+ §\s*\d+(?:[.,]\d+)?\)/g, ''],
  [/mutations? nocturnes? du Génome/gi, 'mises à jour nocturnes des réglages'],
  [/Ajustement du plafond lexical(?: IA)?/gi, 'Ajustement de la longueur maximale des réponses'],
  [/\bplafond lexical(?: IA)? stabilisé/gi, 'longueur maximale des réponses stabilisée'],
  [/Clavier-Radar stabilisé au plancher optimal de (\d+)\s?ms/gi, (_m, ms) => `Aide au clavier au plus tôt : après ${ms} ms`],
  [/\bplafond lexical(?: IA)?/gi, 'longueur maximale des réponses'],
  [/seuil de découpage syntaxique/gi, 'longueur à partir de laquelle l’énoncé est découpé'],
  [/Accélération du Clavier-Radar à (\d+)\s?ms/gi, (_m, ms) => `Aide au clavier proposée plus tôt (après ${ms} ms)`],
  [/heuristique de Français/gi, 'approche en grammaire'],
  [/rotation anti-usure des métaphores/gi, 'images renouvelées pour éviter la lassitude'],
  [/\((\d+)\s*(?:→|->)\s*(\d+) mots\)/g, (_m, a, b) => `(de ${a} à ${b} mots)`],
  [/plafond (\d+) mots, radar (\d+)ms & rotation passions/gi, (_m, w, ms) => `réponses limitées à ${w} mots, aide au clavier après ${ms} ms, passions renouvelées`],
  [/Gel d['’]Autonomie Parent Actif/g, 'Niveau d’aide bloqué par vous'],
  [/Gel d['’]Autonomie Parent actif/g, 'Niveau d’aide bloqué par vous'],
  [/Gel d['’]Autonomie activé par le parent/g, 'Niveau d’aide bloqué par vous'],
  [/Gel d['’]Autonomie Parent/g, 'niveau d’aide bloqué par vous'],
  // Le réglage s'appelle « Bloquer le niveau d’aide » (Laboratoire) : les textes des réglages de nuit disent encore « autonomie gelée ».
  [/autonomie gelée par vous/g, 'niveau d’aide bloqué par vous'],
  [/l['’]autonomie est gelée/g, 'le niveau d’aide est bloqué'],
  [/vous avez gelé l['’]autonomie/g, 'vous avez bloqué le niveau d’aide'],
  [/\b(?:le|Le) Génome Pédagogique\b/g, 'les réglages pédagogiques'],
  [/\bau génome\b/gi, 'aux réglages'],
  [/\bdu génome\b/gi, 'des réglages'],
  [/\ble génome\b/gi, 'les réglages'],
  [/\bGénome Pédagogique\b/gi, 'réglages pédagogiques'],
  [/\bgénome\b/gi, 'réglages'],
  [/\bmutations\b/gi, 'mises à jour'],
  [/\bmutation\b/gi, 'mise à jour'],

  // --- Termes isolés (ordre d'origine) ---
  [/\s*\(TTFK\)/g, ''],
  [/rafales de Backspace/gi, 'rafales d’effacements'],
  [/Loi d’Illusion Écran -> Papier détectée/g, 'Écart entre l’écran et le papier'],
  [/\s*\(θ_C = [^)]*\)/g, ''],
  // Le seuil de l'escale J-1 : le moteur l'écrit comme une inéquation (« τ_transfert >= 90% »).
  [
    /\(\s*τ_transfert\s*(?:>=|≥)\s*(\d+(?:[.,]\d+)?)\s?%\s*\)/g,
    (_m, p: string) => `(le travail sur papier doit atteindre au moins ${p} % de celui sur écran)`,
  ],
  [/τ_transfert/g, 'réussite sur papier comparée à l’écran'],
  [/Écran -> Papier/g, 'écran vers papier'],
  [/\s+τ(?![\p{L}_])/gu, ''],
  // « lecture vocale expressive TTS » ne doit pas devenir « lecture vocale expressive synthèse vocale » (le mot est dit deux fois).
  [/\b(lecture)(\s+vocale)?(\s+expressive)?\s+TTS\b/gi, (_m, head: string, vocale?: string, expressive?: string) => `${head}${vocale ?? ' vocale'}${expressive ?? ''}`],
  [/\bTTS\b/g, 'synthèse vocale'],
  [/\bglitch(?:e)?s\b/gi, 'erreurs volontaires'],
  [/\bdu co-pilote\b/gi, 'de l’assistant'],
  [/\ble co-pilote\b/gi, 'l’assistant'],
  [/\bCo-Pilote\b/gi, 'assistant'],
  [/\bZ-score contextuel\b/gi, 'écart au rythme habituel'],
  [/\bZ-score\b/gi, 'écart au rythme habituel'],
  [/\bTTFK\b/g, 'temps de démarrage'],
  [/\bSEDS prévu\b/g, 'charge de la journée prévue'],
  [/\bSEDS\b/g, 'charge de la journée'],
  [/\bTCLI\b/g, 'charge de l’énoncé'],
  [/\bIKI\b/g, 'rythme de frappe'],
  [/\bBackspaces?\b/g, 'effacements'],
  [/Mode Bivouac/g, 'mode allégé'],
  [/Mode Atterrissage Rapide/g, 'fin de séance accélérée'],
  [/\bPEPS\b/g, 'indice d’efficacité'],
  [/ε-Stretch/g, 'd’exploration'],
  // Aucun nom de trouble n'est affiché : les moteurs ne doivent pas en faire une étiquette.
  [/\s*\bTDAH\b/g, ''],

  // --- Dernières flèches techniques ---
  [/\s*(?:->|→)\s*/g, ' puis '],
];

/** Applique toutes les règles, puis traduit les lignes de changement de réglage. */
export function applyJargonRules(text: string): string {
  const described = describeSettingChange(text);
  const source = described ?? text;
  return JARGON_RULES.reduce((acc, [pattern, replacement]) => acc.replace(pattern, replacement as never), source);
}
