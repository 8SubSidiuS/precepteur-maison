import { coreColors, type LessonSubject } from './agent/college-subjects';

interface Cover { id: string; label: string; match?: RegExp; night?: string; city?: boolean }
function painting(id: string, label: string, match?: RegExp, night?: string): Cover {
  return { id, label, match, night };
}
const p = painting;
const city = (id: string, label: string, match: RegExp): Cover => ({ id, label, match, city: true });
const discussion = p('college-debat', 'Débat et liberté d’expression', /debat|expression|discuter|laicite|discrimin|egalite|solidarite|vivre ensemble/);
const vote = p('college-vote', 'Vote et citoyenneté', /elect|vot[er]|suffrage|democrati|citoyen|delegue/);
const presse = p('college-presse', 'Enquête de presse et sources', /presse|journalis|information|sources?|medias?|rumeur|desinformation/);
const forum = p('college-forum', 'La cité romaine', /rome|romain|forum|republique romaine|empire romain/);
const vase = p('college-vase', 'Céramique et mythologie grecques', /grec|myth|heros|dieux|dieu |vases?|ceramique antique/);
const cire = p('college-stylet', 'Écrire sur une tablette de cire', /declinais|latin|ecrire|ecriture|stylet|alphabet|grammaire antique/);
const marche = p('college-marche', 'Faire ses courses et commander', /courses|marche|magasin|shop|market|compras|mercado|markt|einkauf|spesa|aliment|nourriture|comida|\bessen\b|food/);
const trajet = p('college-directions', 'Demander son chemin', /chemin|direction|orienter|itineraire|cidade|ciudad|stadt|strasse|strada|citta|ville|town|way to/);
const rencontre = p('college-rencontre', 'Faire connaissance', /se presenter|presentarse|sich vorstellen|presentarsi|apresentar|gr(eet|uss)|salut|bonjour|introduc|conocer|kennenlern|conoscersi/);
const musique = p('college-instruments', 'Timbres et familles d’instruments', /instrument|timbre|orchest|cordes|vents|sonate/);
const rythme = p('college-rythme', 'Rythme et percussion', /rythm|pulsation|tempo|percussion|ostinato/);
const chorale = p('college-chorale', 'Voix et chant choral', /choral|chant|voix|polyphon|unisson|canon/);
const peinture = p('college-peinture', 'Peinture, couleur et matière', /peint|couleur|aquarelle|gouache|pigment/);
const sculpture = p('college-sculpture', 'Modelage et volume', /sculpt|modelage|argile|volume|relief/);
const perspective = p('college-perspective', 'Dessin en perspective', /perspective|point de fuite|dessin|architecture/);
const theatre = p('college-theatre', 'Théâtre et mise en scène', /theatr|comedie|tragedie|moliere|scene|dialogue theatral/);
const carte = p('college-relief', 'Relief et lecture de carte', /relief|carte|cartograph|montagne|fleuve|vallee/);
const carnet = p('college-carnet', 'Carnet d’observation');
const engrenage = p('college-engrenages', 'Engrenages et transmission du mouvement', /engrenage|transmission|mecanism|mouvement|objet technique/);
const pont = p('college-pont', 'Structures et ponts', /pont|ouvrage|structure|stabilite/);
const robot = p('college-robot', 'Robot, capteurs et programmation', /robot|capteur|automat|program|algorithm|codage/);
const athletisme = p('college-relais', 'Course et passage du témoin', /relais|athlet|courir|course(?!s? d.orientation)|vitesse/);
const nage = p('college-natation', 'Natation et respiration', /natation|nag(e|er)|crawl|aquati|piscine/);
const equipe = p('college-handball', 'Passes et jeu collectif', /handball|collectif|faire une passe|demarqu/);
const grammaire = p('college-grammaire', 'Groupes de mots et construction de la phrase', /gramm|phrase|proposition|subordon|syntaxe|fonction|complement|groupe nominal/);
const milieux = p('college-terrain', 'Écosystèmes et observation de terrain', /ecosystem|milieu|biodivers|habitat|especes|chaine alimentaire/);
const musee = p('college-imprimerie', 'Imprimerie et humanisme', /renaissance|humanis|imprimerie|gutenberg/);
const medieval = p('college-medieval', 'Ville et société médiévales', /moyen age|medieval|feodal|seigneur|chevalier/);
const littoral = p('college-littoral', 'Littoraux et ports', /littor|portuaire|cote maritime|mondialisation maritime/);
const fete = p('college-fete', 'Fêtes et traditions', /fetes?|festival|celebr|carnaval|noel|navidad|weihnacht|natale|feria|halloween|thanksgiving/);
// Une même scène peut convenir à plusieurs disciplines. Les langues partagent les
// situations du quotidien, avec leurs mots-clés dans les langues enseignées.
const famille = p('college-famille', 'Famille et générations', /famil|parents?|siblings?|grandparents?|herman[oa]|geschwister|fratelli|irmaos/);
const ecole = p('college-ecole', 'École et amitiés', /ecole|college|amitie|school|friends?|escuela|colegio|amig[oa]|schule|freund|scuola|amic[oi]|escola/);
const meteo = p('college-meteo', 'Météo et saisons', /meteo|saisons?|weather|seasons?|tiempo|estaciones|wetter|jahreszeiten|stagion|estacoes|tempo que faz/);
const chambre = p('college-chambre', 'Maison et chambre', /maison|chambre|home\b|house|bedroom|casa|dormitorio|habitacion|zimmer|haus|wohnung|camera da letto|quarto/);
const train = p('college-train', 'À la gare et en voyage', /gare\b|\btrains?\b|voyag|railway|trips?\b|journey|tren\b|viaj|bahnhof|\bzug\b|reis[en]|treno|viagg|stazione|comboio|viagem/);
const cartes = p('college-cartes-postales', 'Cartes postales et correspondance', /cartes? postales?|correspond|postcard|pen ?pal|postal|postkarte|brieffreund|cartolin|cartao/);
const languages = [rencontre, famille, cartes, meteo, chambre, train, marche, trajet, ecole, fete];

const eolienne = p('college-eolienne', 'Éoliennes et énergies renouvelables', /eolien|energies? renouvelables?|transition energetique|force du vent/);
const puce = p('college-puce', 'Électronique et microprocesseurs', /electronique|microprocesseur|processeur|microcontroleur|carte mere|circuit imprime|informatique/);
const chimie = p('college-chimie', 'Mélanges et réactions chimiques', /melanges?|dissolution|solubil|solutions? aqueuses?|reaction chimique|acide|eprouvette|chromatograph/);
const aimant = p('college-aimant', 'Aimants et magnétisme', /aimant|magneti/);
const rosace = p('college-rosace', 'Rosaces et symétries', /rosace|symetri|rotation|pavage|vitrail|vitraux/);
const plume = p('college-plume', 'Correspondance et écriture', /correspond|lettre|ecriture|redaction|orthograph|dictee|poeme|poesie/);
const aventure = p('college-aventure', 'Voyages et récits d’aventures', /aventur|voyag|explorateur|naufrag|odyssee|ulysse/);
const photo = p('college-photo', 'Reportage et cadrage photographique', /photograph|photo\b|cadrage|point de vue|reportage/);
const radio = p('college-radio', 'Radio et interview', /radio|podcast|interview|emission|entretien/);
const studio = p('college-studio', 'Chant au micro et enregistrement', /microphone|studio|enregistr|chanson|tessiture|technique vocale|respiration|soliste/);
const opera = p('college-opera', 'Opéra et spectacle vivant', /opera\b|lyrique|comedie musicale|spectacle vivant|mise en scene/);
const piano = p('college-piano', 'Piano, notes et accords', /piano|clavier|notes?|accord|harmonie|gammes?|arpege/);
const direction = p('college-direction-orchestre', 'Direction d’orchestre', /chef(?:fe)? d.orchestre|direction|symphoni|diriger|concert/);
const benevoles = p('college-benevoles', 'Engagement et protection de la nature', /benevol|association|dechets?|environnement|ecocitoy|ecolog|developpement durable/);
const justice = p('college-justice', 'Justice et institutions', /justic|tribuna|\blois?\b|juges?|pouvoir judiciaire|institution|constitution/);
const mosaique = p('college-mosaique', 'Mosaïques et décors antiques', /mosaique|tessell|decor antique/);
const gradins = p('college-gradins', 'Théâtre grec et spectacles antiques', /theatre grec|theatre antique|epidaure|sophocle|euripide|eschyle/);
const triere = p('college-triere', 'Navigation dans la Méditerranée antique', /triere|navigation|commerce maritime|mediterranee|salamine|galere|guerres? mediques?/);
const aqueduc = p('college-aqueduc', 'Aqueducs et architecture romaine', /aqueduc|thermes|pont du gard|architecture romaine|romanisation/);
const velo = p('college-velo', 'Vélo et déplacements', /velo|cyclis|vtt|bicyc|securite routiere|mobilites?/);
const danse = p('college-ruban', 'Gymnastique et expression corporelle', /gymnast|ruban|danse|choregr|expression corporelle/);
const sport = p('college-football', 'Football et esprit d’équipe', /football|\bfoot\b|soccer|fair.play|esprit d.equipe/);
// Géographie de 6e : habiter un espace à fortes contraintes, une couverture par grand milieu.
const montagne = p('geo-haute-montagne', 'Vivre en haute montagne', /hautes? montagnes?|ladakh|himalaya|terrasses? (?:de culture|cultivees)|altitude|andes|alpes|rocheuses/);
const froid = p('geo-desert-froid', 'Vivre dans un désert froid', /deserts? froids?|groenland|polaires?|arctique|antarcti|banquise|inuit|iceberg|toundra/);
const chaud = p('geo-desert-chaud', 'Vivre dans un désert chaud', /deserts? chauds?|sahara|oasis|aride|dunes?|sahel|touareg/);
const planisphere = p('geo-planisphere', 'Les grands milieux du monde', /planisphere|monde habite|population mondiale|repartition (?:de la population|des hommes|des habitants)|peuplement|espaces? (?:a|aux) fortes? contraintes?|milieux? contraignants?/);
const conseil = p('college-conseil', 'Conseil de classe et règles communes', /conseil|droits? de l.enfant|droits et devoirs|regles?|reglement|cooperation|respect|harcelement|engagement/);
const ecrans = p('college-ecrans', 'Écrans, images et vérification', /internet|ecrans?|numerique|reseaux? sociaux|infox|fake|image truquee|photographi|moteur de recherche/);
const ecoute = p('college-ecoute', 'Écouter une œuvre', /ecoute|oeuvre musicale|compositeur|melodie|enregistr|disque|musique de film/);
const prototype = p('college-prototype', 'Concevoir et fabriquer un prototype', /prototype|impression 3d|imprimante 3d|fabricat|maquette|conception|cahier des charges/);
const acropole = p('histoire-jour', 'Athènes et l’Acropole', /athen|acropole|parthenon/, 'histoire-soir');
const ancient = [acropole, forum, vase, cire];
const antiquity = [mosaique, gradins, triere, aqueduc];
const cyclope = p('etude-cyclope', 'Rencontre avec le Cyclope', /cyclope|polypheme/);
const civic = [discussion, vote, presse];

const catalog: Record<LessonSubject, Cover[]> = {
  maths: [p('maths-jour', 'Atelier de mathématiques', undefined, 'maths-soir'),
    p('college-pythagore', 'Pythagore et diagonale du rectangle', /pythagor|hypotenuse|triangle rectangle/),
    p('atelier-fractions', 'Fractions et partage', /fraction|partage/, 'atelier-fractions-soir'),
    p('college-solides', 'Solides et volumes', /solides?|cube|sphere|cylindre|pyramide|prisme|volume|patron|pave droit/),
    p('college-hasard', 'Hasard et probabilités', /probabili|hasard|aleatoire|tirage|issues? possibles?/),
    p('college-echelle', 'Échelles et proportionnalité', /echelle|proportion|agrandissement|reduction|pourcentage/), rosace,
    p('maths-trace', 'Constructions géométriques', /geometr|triang|cercle|perpendicul|parallel|compas|mediatrice|thales/, 'maths-trace-soir'),
    p('maths-mesure', 'Mesures et conversions', /mesure|conversion|longueur|perimetre|unites?/, 'maths-mesure-soir'),
    p('college-statistiques', 'Données et diagrammes', /statisti|frequence|diagramme|graphique|moyenne|mediane/),
    p('maths-calcul', 'Calcul et opérations', /calcul|addition|multiplication|division|soustraction|equation|nombres? relatifs/, 'maths-calcul-soir')],
  francais: [p('francais-jour', 'Livres et écriture', undefined, 'francais-soir'), grammaire, theatre, presse,
    cyclope, p('college-fable', 'Fables et animaux', /fables?\b|la fontaine|esope|corbeau|renard/),
    p('college-conte', 'Contes et merveilleux', /\bcontes?\b|merveilleux|chaperon|\bfees?\b|perrault|grimm/), plume, aventure,
    p('atelier-conjugaison', 'Conjugaison', /conjug|imparfait|passe compose|futur simple|conditionnel/, 'atelier-conjugaison-soir'),
    p('atelier-lecteur', 'Lecture et récit', /lectur|recit|roman/, 'atelier-lecteur-soir')],
  histoire_geo: [p('lecon-histoire-geo', 'Atelier d’histoire-géographie'),
    p('lecon-metropole', 'Habiter une métropole', /metropol|urbanis|megapol|ville mondiale|espaces? urbains?/),
    p('lecon-ecritures', 'Les premières écritures', /premieres? ecritures?|cuneiform|tablettes? d.argile|naissance de l.ecriture/),
    p('lecon-premiers-etats', 'Les premiers États', /premiers? etats?|mesopotam|sumerien/),
    montagne, froid, chaud, planisphere,
    ...antiquity, ...ancient, medieval, musee, p('college-industrie', 'Industrialisation et usines', /industriali|revolution industrielle|usines?/), littoral, carte, ...civic, eolienne, train, benevoles],
  physique_chimie: [p('physique-jour', 'Laboratoire de physique-chimie', undefined, 'physique-soir'),
    p('lecon-circuit', 'Réaliser un circuit', /(?:activite|montage|realiser|construire|brancher).*?(?:electri|circuit|dipole)/),
    p('lecon-schema', 'Dessiner un schéma électrique', /(?:schema|symbole).*?(?:electri|circuit|dipole)/),
    chimie, aimant, eolienne,
    p('college-ombre', 'Ombres et propagation de la lumière', /ombre|propagation rectiligne/),
    p('college-prisme', 'Lumière et spectre', /prisme|spectre|dispersion|lumiere|optique/),
    p('college-eau', 'États et changements d’état', /changements? d.etat|etats? (?:physiques?|de la matiere|de l.eau)|fusion|solidific|evapora|condensa/),
    p('college-balance', 'Mesurer une masse', /masse|pesee|balance/),
    p('ciel-orbites', 'Système solaire et orbites', /systeme solaire|orbite|planetes?/)],
  svt: [p('svt-jour', 'Exploration du vivant', undefined, 'svt-soir'),
    p('college-volcan', 'Volcans et éruptions', /volcan|eruption|magma|coulee de lave/),
    p('college-pollen', 'Pollinisation des fleurs', /pollin|pollen|abeille|insecte|fleurs?/),
    p('college-recif', 'Vie des océans', /recif|corail|coraux|ocean|marin|tortue|\bmer\b|poisson/),
    p('college-fossile', 'Fossiles et évolution', /fossil|\bevolution|ammonite|paleontolog|sediment/),
    p('college-seisme', 'Séismes et enregistrement des ondes', /seism|tremblement de terre|sismogr|tectonique/),
    p('college-cellule', 'Observer des cellules au microscope', /cellul|microscop|micro.organism/), milieux,
    p('etude-racines', 'Besoins des plantes et racines', /racine|nutrition des plantes|besoins (?:nutritifs )?des (?:plantes|vegetaux)/),
    p('etude-feuille', 'Feuilles et photosynthèse', /photosynth|feuilles? des plantes/)],
  anglais: [p('anglais-jour', 'Port anglophone', undefined, 'anglais-soir'),
    p('etude-traversees', 'Routines et fréquence', /frequency|adverbes de frequence|routine/),
    p('atelier-anglais', 'Conversation en anglais', /dialogue|conversation|introduce yourself|se presenter/, 'atelier-anglais-soir'),
    ...languages, p('college-canal', 'Paysages britanniques et voyages', /britann|britain|kingdom|england|angleterre|canal|travel/)],
  emc: [discussion, justice, benevoles, vote, presse, conseil, ecrans, sport, ecole, radio],
  education_aux_medias: [presse, photo, radio, studio, puce, discussion, vote, ecrans, musee, carnet],
  technologie: [engrenage, pont, robot, prototype, puce, eolienne, velo, aimant,
    p('lecon-circuit', 'Montage électrique', /circuit|electric/), p('jeu-atelier', 'Moteur et propulsion', /moteur|propuls|helice/)],
  arts_plastiques: [peinture, sculpture, perspective, theatre, rosace, mosaique, photo, carnet, cartes, plume],
  education_musicale: [musique, rythme, studio, opera, direction, piano, chorale, ecoute, danse, radio],
  chant_choral: [chorale, rythme, musique, studio, opera, direction, piano, ecoute, theatre, radio],
  eps: [athletisme, nage, equipe, p('falaise-jour', 'Escalade en falaise', /escalad|grimp/, 'falaise-soir'),
    p('college-basket', 'Basket-ball et tir au panier', /basket|panier/), danse,
    p('college-tennis-table', 'Tennis de table', /tennis|ping.pong|raquette/),
    p('college-orientation', 'Course d’orientation', /orientat|boussole|balise/), sport, velo],
  espagnol: [...languages, city('college-madrid', 'Vie de quartier à Madrid', /madrid|madrilene/)],
  allemand: [...languages, city('college-berlin', 'Berlin au bord de la Spree', /berlin|spree/)],
  italien: [...languages, city('college-bologne', 'Place et arcades à Bologne', /bologn/)],
  portugais: [...languages, city('college-lisbonne', 'Port et traversée à Lisbonne', /lisbo/)], langue_vivante: languages,
  langue_regionale: [p('college-langue-orale', 'Transmission orale et territoire', /tradition|oral|transmission/), ...languages, carte], cultures_europeennes: [...languages, musee, carte],
  latin: [forum, ...antiquity, cire, vase, acropole, cyclope, theatre],
  grec: [vase, ...antiquity, acropole, cire, forum, cyclope, theatre],
  histoire_des_arts: [p('college-galerie', 'Œuvres et collections au musée', /musee|galerie|collection/), peinture, sculpture, perspective, vase, theatre, musee, mosaique, rosace, opera, photo],
  enseignement_complementaire: [carnet, presse, robot, milieux, discussion, carte, eolienne, photo, studio, prototype],
};

export function chapterCovers(subject: LessonSubject) {
  return catalog[subject].map(({ id, label }) => ({ id, label }));
}
export function acceptsCover(subject: LessonSubject, key: string) {
  return catalog[subject].some(cover => cover.id === key);
}
export function subjectFromColor(color: string) {
  return (Object.keys(coreColors) as (keyof typeof coreColors)[]).find(subject => coreColors[subject] === color);
}
const plainText = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** Les couvertures que le texte évoque, dans l'ordre du catalogue. */
function matching(subject: LessonSubject, text: string) {
  const covers = catalog[subject], plain = plainText(text);
  const found = covers.filter(cover => cover.match?.test(plain));
  // Les scènes précises passent devant les descriptions génériques de leur discipline.
  const specific = found.find(cover => cover === direction || cover === aqueduc || cover === gradins || cover === mosaique || cover === triere);
  if (specific && specific !== found[0]) return [specific, ...found.filter(cover => cover !== specific)];
  // Un titre qui dit seulement « circuit électrique » évoque le montage.
  return found.length || subject !== 'physique_chimie' || !/electricite|circuits? electriques?|dipoles?|circuits? en (?:serie|derivation)/.test(plain)
    ? found : covers.filter(cover => cover.id === 'lecon-circuit');
}
export function selectLessonCover(subject: LessonSubject, chapter: string, stop?: string, chosen?: string) {
  const covers = catalog[subject];
  return (stop && matching(subject, stop)[0]) || covers.find(cover => cover.id === chosen) || matching(subject, chapter)[0] || covers[0];
}

export interface CoverRequest {
  id: string;
  subject: LessonSubject;
  chapter: string;
  /** La couverture choisie à la préparation (cover_theme). */
  chosen?: string;
  part?: { number: number };
  /** Ce qui distingue cette leçon de ses voisines : son objectif, puis les titres de ses escales. */
  focus?: string[];
}
/**
 * On réserve les images liées à une notion avant de répartir les titres génériques.
 * Dans chaque chapitre, on épuise les scènes avant de recommencer un tour.
 * D'un chapitre à l'autre, les couvertures sans thème se partagent les images les
 * moins utilisées de la matière. Aucun tirage au rechargement ou au changement de tri.
 */
export function lessonCovers(lessons: readonly CoverRequest[]): Map<string, string> {
  const result = new Map<string, string>();
  const chapters = new Map<string, CoverRequest[]>();
  const usage = new Map<LessonSubject, Map<string, number>>();
  for (const lesson of lessons) {
    const key = lesson.subject + '|' + plainText(lesson.chapter);
    const group = chapters.get(key);
    if (group) group.push(lesson);
    else chapters.set(key, [lesson]);
  }

  type Slot = { lesson: CoverRequest; covers: Cover[]; taken: Set<string>; counts: Map<string, number> };
  const pending: Slot[] = [];
  const assign = ({ lesson, taken, counts }: Slot, cover: Cover) => {
    taken.add(cover.id);
    counts.set(cover.id, (counts.get(cover.id) ?? 0) + 1);
    result.set(lesson.id, cover.id);
  };
  for (const group of chapters.values()) {
    const subject = group[0].subject;
    // Une vue de Madrid ne doit pas illustrer le Mexique au seul motif que la leçon est en espagnol.
    const covers = catalog[subject].filter(cover => !cover.city || group.some(lesson =>
      lesson.chosen === cover.id || [lesson.chapter, ...(lesson.focus ?? [])].some(text => cover.match?.test(plainText(text)))));
    const counts = usage.get(subject) ?? new Map<string, number>();
    usage.set(subject, counts);
    group.sort((a, b) => (a.part?.number ?? Number.MAX_SAFE_INTEGER) - (b.part?.number ?? Number.MAX_SAFE_INTEGER) || byId(a, b));
    const title = matching(subject, group[0].chapter);
    let taken = new Set<string>();
    for (const [index, lesson] of group.entries()) {
      if (index > 0 && index % covers.length === 0) taken = new Set<string>();
      const slot = { lesson, covers, taken, counts };
      const chosen = covers.find(cover => cover.id === lesson.chosen && !taken.has(cover.id));
      const fromTitle = title.find(cover => !taken.has(cover.id));
      // Une partie peut avoir un objectif plus précis que le thème commun du chapitre.
      const fromFocus = () => {
        for (const text of lesson.focus ?? []) {
          const match = matching(subject, text).find(cover => !taken.has(cover.id));
          if (match) return match;
        }
      };
      const preferred = group.length > 1 ? fromFocus() ?? chosen ?? fromTitle : chosen ?? fromTitle ?? fromFocus();
      if (preferred) assign(slot, preferred);
      else pending.push(slot);
    }
  }

  // Ordre stable même si l'API, le cartable ou le lecteur familial trient autrement.
  pending.sort((a, b) => byId(a.lesson, b.lesson));
  for (const slot of pending) {
    const unused = slot.covers.filter(cover => !slot.taken.has(cover.id));
    const count = (cover: Cover) => slot.counts.get(cover.id) ?? 0;
    assign(slot, unused.reduce((best, cover) => count(cover) < count(best) ? cover : best));
  }
  return result;
}

function byId(a: CoverRequest, b: CoverRequest) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Ce que la règle des couvertures lit d'une leçon reçue (ImportedLesson ou leçon jouable). */
export interface CoverSource {
  lessonId: string;
  chapterTitle: string;
  subjectBridgeColor: string;
  lessonSubject?: LessonSubject;
  coverTheme?: string;
  part?: { number: number };
  objective?: string;
  stopovers: readonly { title: string }[];
}
export function coverRequestOf(lesson: CoverSource): CoverRequest | undefined {
  const subject = lesson.lessonSubject ?? subjectFromColor(lesson.subjectBridgeColor);
  if (!subject) return undefined;
  return { id: lesson.lessonId, subject, chapter: lesson.chapterTitle, chosen: lesson.coverTheme, part: lesson.part,
    // Une leçon enregistrée par une version plus ancienne peut manquer d'escales lisibles : la règle n'en dépend pas.
    focus: [lesson.objective ?? '', ...(Array.isArray(lesson.stopovers) ? lesson.stopovers.map(stop => stop?.title ?? '') : [])] };
}
/** La couverture de chaque leçon d'un même enfant, ses parties de chapitre comprises. */
export function coversOf(lessons: readonly CoverSource[]) {
  return lessonCovers(lessons.flatMap(lesson => coverRequestOf(lesson) ?? []));
}
