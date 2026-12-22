/**
 * Carnet de tampons — la logique, sans React ni store (testable).
 *
 * Un tampon n'est jamais « donné » par un écran : il est DÉRIVÉ de ce que l'enfant a réellement fait
 * (mission bouclée, compétence du Permis PC, leçon, dossier du Détective, création du Studio, astuce gardée,
 * semaine à 3 soirs, victoire racontée). Les flux existants ne sont pas modifiés ; on relit leur état.
 *
 * Trois règles de fond (Tome 5 D12) :
 * - jamais de pièces, de boutique ni de rareté tirée au hasard : un tampon = une chose accomplie ;
 * - jamais de série qui punit : un tampon obtenu ne se retire jamais, une semaine sans tampon ne se voit pas ;
 * - jamais de récompense liée au temps passé : on compte des réussites distinctes, pas des minutes.
 */

import { contentKey } from './contentKey';
export { contentKey } from './contentKey';
import { STUDIO_WORKSHOPS_CATALOG } from '@/engines/daily-life/studio-director';
import { libelleChoix } from '@/ui/hors-piste/donnees-studio';
import { DOJO_5_LEVELS_CURRICULUM } from '@/engines/hardware-ergonomics/dojo-engine';
import { addDaysToIsoDay, isIsoDay, localIsoDay } from '@/engines/daily-life/day-clock';
import type { AgeBand } from '@/stores/useProfileStore';
import { SKILL_TEXTS } from '@/ui/dojo/curriculum';
import { DOSSIERS, dossiersPourAge } from '@/ui/hors-piste/donnees';
import type { DossierId } from '@/ui/hors-piste/progression';
import { lireBrief } from '@/ui/hors-piste/texte';
import { listLessons } from '@/ui/lecons/data';
import { deSubject, examSubjectFromBridge } from '@/ui/lecons/subjects';
import { splitChapterTitle } from '@/ui/lecons/text';
import { withFirstOrdinal } from '@/ui/text';
import type { Victory } from '@/ui/moi/exploits';
import type { ResolvedUnivers } from '@/ui/univers';

/* -------------------------------------------------------------------------- */
/* Catégories et pages du carnet                                              */
/* -------------------------------------------------------------------------- */

export type StampCategory =
  | 'mission'
  | 'semaine'
  | 'dojo'
  | 'lecon'
  | 'victoire'
  | 'detective'
  | 'studio'
  | 'astuce';

/** Les « pages » du carnet : trois au plus, pour ne jamais dépasser le nombre de choix du plus jeune palier. */
export type StampPage = 'soirees' | 'savoirs' | 'idees';

/** Encre du tampon : jetons de couleur du kit uniquement. */
export type StampInk = 'kelp' | 'cap' | 'buoy' | 'lilac' | 'wax' | 'accent';
/** Trait de la bordure : trois façons de border un tampon, pour que les pages ne se ressemblent pas toutes. */
export type StampRing = 'pointille' | 'dentele' | 'double';

export interface CategoryMeta {
  /** Mot en arc sur le tampon (majuscules). */
  arc: string;
  /** Titre de la rangée dans le carnet. */
  name: string;
  page: StampPage;
  ink: StampInk;
  ring: StampRing;
}

export const CATEGORY_META: Record<StampCategory, CategoryMeta> = {
  mission: { arc: 'DEVOIR', name: 'Devoirs terminés', page: 'soirees', ink: 'kelp', ring: 'pointille' },
  semaine: { arc: 'SEMAINE', name: 'Semaines à 3 soirs', page: 'soirees', ink: 'accent', ring: 'dentele' },
  dojo: { arc: 'PERMIS PC', name: 'Permis PC', page: 'savoirs', ink: 'cap', ring: 'double' },
  lecon: { arc: 'LEÇON', name: 'Leçons', page: 'savoirs', ink: 'lilac', ring: 'pointille' },
  victoire: { arc: 'VICTOIRE', name: 'Victoires', page: 'savoirs', ink: 'wax', ring: 'dentele' },
  detective: { arc: 'DÉTECTIVE', name: 'Dossiers du Détective', page: 'idees', ink: 'buoy', ring: 'double' },
  studio: { arc: 'STUDIO', name: 'Créations du Studio', page: 'idees', ink: 'lilac', ring: 'dentele' },
  astuce: { arc: 'ASTUCE', name: 'Astuces gardées', page: 'idees', ink: 'cap', ring: 'pointille' },
};

export const PAGES: ReadonlyArray<{ id: StampPage; label: string; categories: readonly StampCategory[] }> = [
  { id: 'soirees', label: 'Mes soirées', categories: ['mission', 'semaine'] },
  { id: 'savoirs', label: 'Ce que je sais', categories: ['dojo', 'lecon', 'victoire'] },
  { id: 'idees', label: 'Enquêtes et idées', categories: ['detective', 'studio', 'astuce'] },
];

export const ALL_CATEGORIES: readonly StampCategory[] = PAGES.flatMap((page) => page.categories);

/* -------------------------------------------------------------------------- */
/* Ce que l'on relit (entrées de la dérivation)                               */
/* -------------------------------------------------------------------------- */

export interface MissionSource {
  missionId: string;
  /** Titre court déjà nettoyé (`missionShortTitle`). */
  title: string;
  reference: string;
  stepCount: number;
  /** Étapes faites ET Défi Flash passé. */
  finished: boolean;
  /** `false` : ce devoir n'a pas de Défi Flash (il se fait entièrement sur le cahier ou le manuel). */
  flash?: boolean;
}

export interface PostcardSource {
  postcardId: string;
  workshopId: string;
  workshopTitle: string;
  /** Ce que l'enfant a demandé (son brief de directeur). */
  brief: string;
  reviewedChoicesFr?: string[];
  creationTitleFr?: string;
  projectTextFr?: string;
  drawingKey?: string;
  adaptationReelFr?: string;
  sketchId: string;
  createdAtIso: string;
}

export interface TipSource {
  copyId: string;
  title: string;
  text: string;
  keptAt: string;
}

export interface StampSources {
  missions: MissionSource[];
  /** `completedDojoSkills` du store pédagogique. */
  dojoDone: Record<string, boolean>;
  /** `done` du store des leçons. */
  lessonsDone: Record<string, { count: number; lastDay: string }>;
  /** `resolus` du Hors-Piste (date de résolution ISO). */
  dossiersResolus: Partial<Record<DossierId, string>>;
  postcards: PostcardSource[];
  tips: TipSource[];
  /** `workedDays` du profil (AAAA-MM-JJ). */
  workedDays: string[];
  /** Victoires racontées (nœuds épisodiques du graphe). */
  victories: Victory[];
}

export const EMPTY_SOURCES: StampSources = {
  missions: [],
  dojoDone: {},
  lessonsDone: {},
  dossiersResolus: {},
  postcards: [],
  tips: [],
  workedDays: [],
  victories: [],
};

/* -------------------------------------------------------------------------- */
/* Tampons                                                                    */
/* -------------------------------------------------------------------------- */

/** Un tampon tel que la dérivation le voit : sans date si la source n'en donne pas. */
export interface DerivedStamp {
  /** Identifiant stable : il ne dépend jamais de l'ordre ni d'un identifiant régénéré (voir `contentKey`). */
  id: string;
  category: StampCategory;
  title: string;
  /** Ce que l'enfant a accompli, en une phrase. */
  detail: string;
  dateIso?: string;
}

/** Un tampon rangé dans le carnet : il y reste pour toujours, même si sa source disparaît. */
export interface StoredStamp {
  id: string;
  category: StampCategory;
  title: string;
  detail: string;
  /** Jour (AAAA-MM-JJ). */
  dateIso: string;
  /**
   * Vrai si le jour est celui où le tampon a été obtenu : la date de la source, ou le jour où on l'a vu
   * arriver. Faux pour un tampon déjà gagné avant l'ouverture du carnet et dont la source ne donne pas de
   * date : on ne la connaît pas, `dateIso` est alors seulement le jour où il a été rangé.
   */
  dateKnown: boolean;
  /**
   * L'univers du jour où le tampon a été obtenu : sa marque et, pour une mission, son dessin. Un souvenir garde l'univers du jour où il a
   * été gagné (Tome 14, K7, C-17). Absent d'un tampon rangé avant ce champ, ou déjà acquis avant l'ouverture du carnet : il prend alors
   * l'univers du moment, comme avant (voir `stampUnivers`).
   */
  universId?: ResolvedUnivers;
}

const plural = (n: number, one: string, many: string) => (n > 1 ? many : one);

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/**
 * Le jour (AAAA-MM-JJ) d'une date de source. Un instant (« 2026-10-14T23:30:00.000Z », écrit en UTC par les astuces,
 * les dossiers et les cartes postales) se lit en jour LOCAL, comme tout le reste de l'application : sinon un tampon
 * obtenu à 21 h 30 en Martinique, ou à 0 h 30 en France, porterait la date de la veille ou du lendemain.
 * Un simple jour (« 2026-10-14 ») reste tel quel.
 */
function dayOf(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (value.length > 10) {
    const instant = new Date(value);
    if (!Number.isNaN(instant.getTime())) return localIsoDay(instant);
  }
  const day = value.slice(0, 10);
  return isIsoDay(day) ? day : undefined;
}

/* ------------------------------ Semaines à 3 soirs ------------------------------ */

/** Nombre de soirs travaillés dans une même semaine pour obtenir le tampon (objectif de « Ta semaine »). */
export const WEEK_EVENINGS = 3;

/** Lundi (AAAA-MM-JJ) de la semaine d'un jour. */
export function mondayOf(isoDay: string): string {
  const [y, m, d] = isoDay.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay(); // 0 = dimanche
  return addDaysToIsoDay(isoDay, -((weekday + 6) % 7));
}

/** Semaines (lundi → dimanche) où au moins `WEEK_EVENINGS` soirs ont été travaillés. */
export function weeksWithEnoughEvenings(workedDays: readonly string[]): Array<{ monday: string; days: string[] }> {
  const byWeek = new Map<string, Set<string>>();
  for (const day of workedDays) {
    if (!isIsoDay(day)) continue;
    const monday = mondayOf(day);
    const days = byWeek.get(monday) ?? new Set<string>();
    days.add(day);
    byWeek.set(monday, days);
  }
  return Array.from(byWeek.entries())
    .map(([monday, days]) => ({ monday, days: Array.from(days).sort() }))
    .filter((week) => week.days.length >= WEEK_EVENINGS)
    .sort((a, b) => a.monday.localeCompare(b.monday));
}

function frenchDayMonth(isoDay: string): string {
  const date = new Date(`${isoDay}T12:00:00`);
  return withFirstOrdinal(date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }), date);
}

/* ------------------------------ Dérivation ------------------------------ */

const LESSONS = () => listLessons();
const choixDuStudio = new Set(STUDIO_WORKSHOPS_CATALOG.flatMap((atelier) => atelier.suggestedConstraints.map(libelleChoix)));

function dojoSkillInfo(skillId: string): { level: number; title: string; gesture: string[] } | null {
  for (const level of DOJO_5_LEVELS_CURRICULUM) {
    const skill = level.subSkills.find((s) => s.skillId === skillId);
    if (skill) {
      const text = SKILL_TEXTS[skillId];
      return {
        level: level.level,
        title: text?.title ?? skill.exerciseName,
        gesture: text?.gesture ?? [skill.shortcutOrGesture],
      };
    }
  }
  return null;
}

/** Tous les tampons que l'état actuel permet d'obtenir (aucun effet de bord, aucune date inventée). */
export function deriveStamps(sources: StampSources): DerivedStamp[] {
  const stamps: DerivedStamp[] = [];

  for (const mission of sources.missions) {
    if (!mission.finished) continue;
    const steps = mission.stepCount;
    stamps.push({
      id: `mission:${mission.missionId}`,
      category: 'mission',
      title: mission.title,
      detail: `${mission.reference ? `${mission.reference} : ` : ''}${steps} ${plural(steps, 'étape terminée', 'étapes terminées')}${mission.flash === false ? '' : ', et le Défi Flash réussi'}.`,
    });
  }

  for (const week of weeksWithEnoughEvenings(sources.workedDays)) {
    stamps.push({
      id: `semaine:${week.monday}`,
      category: 'semaine',
      title: `Semaine du ${frenchDayMonth(week.monday)}`,
      detail: `${week.days.length} soirs travaillés dans la même semaine.`,
      // Le tampon tombe le soir où l'objectif est atteint.
      dateIso: week.days[WEEK_EVENINGS - 1],
    });
  }

  for (const [skillId, done] of Object.entries(sources.dojoDone)) {
    if (!done) continue;
    const info = dojoSkillInfo(skillId);
    if (!info) continue;
    // Ce texte est gardé dans le carnet et lu sur tous les appareils : « Ctrl + Z » serait faux sur un Mac (⌘ Z). Ces gestes n'y sont pas écrits.
    const gestures = info.gesture.filter((gesture) => !gesture.startsWith('Ctrl'));
    stamps.push({
      id: `dojo:${skillId}`,
      category: 'dojo',
      title: info.title,
      detail: `Niveau ${info.level} du Permis PC${gestures.length > 0 ? ` · ${gestures.join(', ')}` : ''}.`,
    });
  }

  for (const lesson of LESSONS()) {
    const done = sources.lessonsDone[lesson.lessonId];
    if (!done || done.count < 1) continue;
    const subject = examSubjectFromBridge(lesson.subjectBridgeColor);
    stamps.push({
      id: `lecon:${lesson.lessonId}`,
      category: 'lecon',
      title: splitChapterTitle(lesson.chapterTitle).main,
      detail: `Leçon ${deSubject(subject)} terminée${done.count > 1 ? `, ${done.count} fois` : ''}.`,
      dateIso: dayOf(done.lastDay),
    });
  }

  for (const victory of sources.victories) {
    // L'identifiant suit le contenu : le moteur remplace un souvenir identique par un nœud neuf.
    stamps.push({
      id: `victoire:${contentKey(`${victory.concept ?? ''}|${victory.quote ?? victory.headline}`)}`,
      category: 'victoire',
      title: victory.headline,
      detail: victory.quote ? `Tu avais dit : « ${clip(victory.quote, 140)} »` : 'Un déclic noté dans tes victoires.',
      dateIso: dayOf(victory.dateIso),
    });
  }

  for (const dossier of DOSSIERS) {
    const resolvedAt = sources.dossiersResolus[dossier.id];
    if (!resolvedAt) continue;
    stamps.push({
      id: `detective:${dossier.id}`,
      category: 'detective',
      title: dossier.titre,
      detail: 'Tu as mené ce dossier du Détective jusqu’au bout.',
      dateIso: dayOf(resolvedAt),
    });
  }

  for (const postcard of sources.postcards) {
    // Le brief enregistré porte, à la suite du texte de l'enfant, ses choix et sa note « trop cliché » entre crochets :
    // le tampon ne cite que ses mots. L'identifiant, lui, suit le brief entier (il doit rester celui des tampons déjà rangés).
    const idee = typeof postcard.projectTextFr === 'string' ? postcard.projectTextFr : lireBrief(postcard.brief).brief;
    const historique = `${postcard.brief}|${postcard.sketchId}`;
    const choix = Array.isArray(postcard.reviewedChoicesFr)
      ? postcard.reviewedChoicesFr.filter((detail) => typeof detail === 'string' && detail.trim())
      : [];
    const versionRelue = choix.length > 0 ? `${historique}|${JSON.stringify(choix)}` : historique;
    const titre = typeof postcard.creationTitleFr === 'string' ? postcard.creationTitleFr.trim() : '';
    const adaptation = typeof postcard.adaptationReelFr === 'string' ? postcard.adaptationReelFr.trim() : '';
    const versionNommee = titre || adaptation ? JSON.stringify([versionRelue, titre, adaptation]) : versionRelue;
    const contenu = postcard.drawingKey ? JSON.stringify([versionNommee, postcard.drawingKey]) : versionNommee;
    const personnels = choix.filter((detail) => !choixDuStudio.has(detail));
    const extrait = personnels.length ? personnels.join(' · ') : choix.join(' · ') || idee;
    const dessinSeul = postcard.drawingKey && Array.isArray(postcard.reviewedChoicesFr) && !choix.length;
    const detail = dessinSeul ? 'Ton dessin est dans ton carnet de créations.'
      : extrait ? `${choix.length ? 'Détails retenus' : 'Ton idée'} : « ${clip(extrait, 120)} »`
      : 'Une création terminée au Studio d’idées.';
    stamps.push({
      id: `studio:${postcard.workshopId}:${contentKey(contenu)}`,
      category: 'studio',
      title: titre || postcard.workshopTitle,
      detail,
      dateIso: dayOf(postcard.createdAtIso),
    });
  }

  for (const tip of sources.tips) {
    stamps.push({
      id: `astuce:${tip.copyId}`,
      category: 'astuce',
      title: tip.title,
      detail: clip(tip.text, 160),
      dateIso: dayOf(tip.keptAt),
    });
  }

  return stamps;
}

/* ------------------------------ Rangement ------------------------------ */

/**
 * Range les tampons dérivés dans le carnet. Un tampon déjà rangé garde sa date et son univers
 * (sa date de première vue ne bouge pas, même si la source change ou disparaît).
 * Renvoie le même objet quand rien n'est nouveau.
 *
 * `baseline` : premier relevé du carnet. Un tampon sans date de source y est « déjà acquis » (date inconnue) ;
 * ensuite, un tampon sans date de source est vu arriver : le jour de première vue est celui où il a été obtenu.
 * `universId` : l'univers du moment ; un tampon VU ARRIVER le garde (K7). Au premier relevé, les tampons déjà gagnés ne savent plus de quel
 * univers ils sont : ils ne reçoivent rien et suivent l'univers du moment, comme avant.
 */
export function mergeStamps(
  stored: Readonly<Record<string, StoredStamp>>,
  derived: readonly DerivedStamp[],
  today: string,
  baseline = false,
  universId?: ResolvedUnivers
): { stamps: Record<string, StoredStamp>; added: string[] } {
  const added: string[] = [];
  let next: Record<string, StoredStamp> | null = null;
  for (const stamp of derived) {
    const present = next?.[stamp.id] ?? stored[stamp.id];
    if (present) {
      if (stamp.category === 'studio' && (present.title !== stamp.title || present.detail !== stamp.detail)) {
        next ??= { ...stored };
        next[stamp.id] = { ...present, title: stamp.title, detail: stamp.detail };
      }
      continue;
    }
    next ??= { ...stored };
    next[stamp.id] = {
      id: stamp.id,
      category: stamp.category,
      title: stamp.title,
      detail: stamp.detail,
      dateIso: stamp.dateIso ?? today,
      dateKnown: Boolean(stamp.dateIso) || !baseline,
      ...(!baseline && universId ? { universId } : {}),
    };
    added.push(stamp.id);
  }
  return { stamps: next ?? (stored as Record<string, StoredStamp>), added };
}

/**
 * Du plus récent au plus ancien. À date égale, les dates connues passent avant les « déjà acquis », puis
 * l'ordre alphabétique garde l'affichage stable.
 */
export function sortStamps(stamps: readonly StoredStamp[]): StoredStamp[] {
  return [...stamps].sort(
    (a, b) =>
      b.dateIso.localeCompare(a.dateIso) ||
      Number(b.dateKnown) - Number(a.dateKnown) ||
      a.title.localeCompare(b.title, 'fr')
  );
}

/**
 * Les tampons que cette version sait dessiner. Un carnet venu d'une version plus récente (sauvegarde restaurée, retour en arrière)
 * peut en contenir d'une catégorie inconnue : ils restent rangés dans le carnet, mais ne s'affichent pas (et ne font pas planter l'écran).
 */
export function knownStamps(stamps: Readonly<Record<string, StoredStamp>>): StoredStamp[] {
  return Object.values(stamps).filter((stamp) => Boolean(stamp) && Object.prototype.hasOwnProperty.call(CATEGORY_META, stamp.category));
}

/** Les univers qu'une marque de tampon sait dessiner (une valeur d'une autre version est écartée). */
const UNIVERS_DE_TAMPON: readonly string[] = ['traversee', 'falaise', 'orbite', 'circuit', 'horizon'];

/**
 * L'univers qui habille un tampon : celui du jour où il a été obtenu (K7, C-17 : « ils restent dans ton carnet pour toujours »), sinon,
 * pour un tampon rangé avant ce champ ou déjà acquis avant l'ouverture du carnet, l'univers du moment (`actuel`), comme avant.
 */
export function stampUnivers(stamp: Pick<StoredStamp, 'universId'>, actuel: ResolvedUnivers): ResolvedUnivers {
  return stamp.universId && UNIVERS_DE_TAMPON.includes(stamp.universId) ? stamp.universId : actuel;
}

/** Le niveau (1 à 5) du Permis PC d'une compétence, ou `undefined` (compétence inconnue de ce parcours). */
export function dojoLevelOfSkill(skillId: string): number | undefined {
  return DOJO_5_LEVELS_CURRICULUM.find((level) => level.subSkills.some((skill) => skill.skillId === skillId))?.level;
}

/** Le niveau du Permis PC d'un tampon `dojo` (qui choisit son glyphe : pointeur, clavier, éclair, règle et équerre, classeur), sinon `undefined`. */
export function stampNiveau(stamp: Pick<StoredStamp, 'id' | 'category'>): number | undefined {
  return stamp.category === 'dojo' && stamp.id.startsWith('dojo:') ? dojoLevelOfSkill(stamp.id.slice(5)) : undefined;
}

/** Le niveau d'une silhouette du Permis PC (sa clé est `dojo:<compétence>`). */
export function upcomingNiveau(item: Pick<UpcomingStamp, 'key' | 'category'>): number | undefined {
  return item.category === 'dojo' && item.key.startsWith('dojo:') ? dojoLevelOfSkill(item.key.slice(5)) : undefined;
}

/**
 * Au plus `n` tampons de CATÉGORIES DIFFÉRENTES d'abord (dans l'ordre reçu), puis, s'il en manque, les suivants : la carte d'accueil du
 * carnet n'empile plus trois fois le même tampon (A-12, K10). Les tampons reçus sont triés du plus récent au plus ancien.
 */
export function diversifyStamps(stamps: readonly StoredStamp[], n = 3): StoredStamp[] {
  const choisis: StoredStamp[] = [];
  for (const stamp of stamps) {
    if (choisis.length < n && !choisis.some((c) => c.category === stamp.category)) choisis.push(stamp);
  }
  for (const stamp of stamps) {
    if (choisis.length < n && !choisis.includes(stamp)) choisis.push(stamp);
  }
  return choisis;
}

export function stampsOfCategory(stamps: readonly StoredStamp[], category: StampCategory): StoredStamp[] {
  return sortStamps(stamps.filter((stamp) => stamp.category === category));
}

export function countOfPage(stamps: readonly StoredStamp[], page: StampPage): number {
  const categories = PAGES.find((p) => p.id === page)?.categories ?? [];
  return stamps.filter((stamp) => categories.includes(stamp.category)).length;
}

/* -------------------------------------------------------------------------- */
/* Les prochains tampons (silhouettes)                                        */
/* -------------------------------------------------------------------------- */

export interface UpcomingStamp {
  /** Clé stable de la silhouette (jamais un identifiant de tampon obtenu). */
  key: string;
  category: StampCategory;
  /** Une phrase : « Il arrive quand… ». Jamais un reproche, jamais un compte à rebours. */
  howTo: string;
}

/**
 * Combien de silhouettes par catégorie : peu, pour que le carnet ne devienne jamais une liste de choses à faire.
 * Une seule pour les 6-8 ans (très visuel) et pour la liste sobre des 13 ans et plus.
 */
export function upcomingPerCategory(band: AgeBand): number {
  return band === 'aventurier' ? 2 : 1;
}

const GENERIC_HOW_TO: Record<StampCategory, string> = {
  mission: 'Il arrive quand tu finis un devoir et son Défi Flash, une question rapide à la fin.',
  semaine: `Il arrive quand tu travailles ${WEEK_EVENINGS} soirs dans la même semaine.`,
  dojo: 'Il arrive quand tu réussis un défi du Permis PC.',
  lecon: 'Il arrive quand tu termines une leçon.',
  victoire: 'Il arrive quand tu écris une victoire : à la fin d’un devoir, touche « Ajouter un souvenir ».',
  detective: 'Il arrive quand tu résous un dossier du Détective.',
  studio: 'Il arrive quand tu termines une création au Studio d’idées.',
  astuce: 'Il arrive quand tu gardes une astuce après une copie corrigée.',
};

/**
 * Les silhouettes à montrer : ce qui peut arriver ensuite dans chaque catégorie, en une phrase.
 * `ownedIds` : tout ce qui est déjà dans le carnet (on ne montre jamais en silhouette ce qu'on a).
 */
export function upcomingStamps(
  sources: StampSources,
  ownedIds: ReadonlySet<string>,
  band: AgeBand,
  today: string
): UpcomingStamp[] {
  const limit = upcomingPerCategory(band);
  const out: UpcomingStamp[] = [];
  const push = (category: StampCategory, key: string, howTo: string) => out.push({ key, category, howTo });

  // Missions : les prochaines, nommées ; sinon l'invitation générale.
  const openMissions = sources.missions.filter((m) => !m.finished && !ownedIds.has(`mission:${m.missionId}`));
  openMissions.slice(0, limit).forEach((m) => push('mission', `mission:${m.missionId}`, m.flash === false ? `Il arrive quand tu finis « ${m.title} ».` : `Il arrive quand tu finis « ${m.title} » et son Défi Flash, une question rapide à la fin.`));
  if (openMissions.length === 0) push('mission', 'mission:next', GENERIC_HOW_TO.mission);

  // Semaine : une seule invitation, tant que la semaine en cours n'a pas son tampon.
  if (!ownedIds.has(`semaine:${mondayOf(today)}`)) push('semaine', 'semaine:next', GENERIC_HOW_TO.semaine);

  // Permis PC : les prochaines compétences dans l'ordre du parcours.
  const nextSkills: Array<{ skillId: string; title: string }> = [];
  for (const level of DOJO_5_LEVELS_CURRICULUM) {
    for (const skill of level.subSkills) {
      if (sources.dojoDone[skill.skillId] || ownedIds.has(`dojo:${skill.skillId}`)) continue;
      nextSkills.push({ skillId: skill.skillId, title: SKILL_TEXTS[skill.skillId]?.title ?? skill.exerciseName });
    }
  }
  nextSkills.slice(0, limit).forEach((s) => push('dojo', `dojo:${s.skillId}`, `Il arrive quand tu réussis « ${s.title} » au Permis PC.`));

  // Leçons : celles qui ne sont pas encore faites.
  LESSONS()
    .filter((lesson) => !ownedIds.has(`lecon:${lesson.lessonId}`) && !(sources.lessonsDone[lesson.lessonId]?.count > 0))
    .slice(0, limit)
    .forEach((lesson) =>
      push('lecon', `lecon:${lesson.lessonId}`, `Il arrive quand tu termines la leçon « ${splitChapterTitle(lesson.chapterTitle).main} ».`)
    );

  push('victoire', 'victoire:next', GENERIC_HOW_TO.victoire);

  // Détective : les dossiers proposés à cet âge qui ne sont pas encore résolus.
  dossiersPourAge(band)
    .filter((dossier) => !sources.dossiersResolus[dossier.id] && !ownedIds.has(`detective:${dossier.id}`))
    .slice(0, limit)
    .forEach((dossier) => push('detective', `detective:${dossier.id}`, `Il arrive quand tu résous le dossier « ${dossier.titre} ».`));

  push('studio', 'studio:next', GENERIC_HOW_TO.studio);
  push('astuce', 'astuce:next', GENERIC_HOW_TO.astuce);

  return out;
}

export function upcomingOfCategory(upcoming: readonly UpcomingStamp[], category: StampCategory): UpcomingStamp[] {
  return upcoming.filter((item) => item.category === category);
}

/**
 * Les silhouettes d'une page : au plus `cap` (le nombre de choix du palier d'âge), une par catégorie d'abord,
 * puis une deuxième là où il y en a. Une page ne ressemble jamais à une liste de choses à faire.
 */
export function capUpcomingForPage(
  upcoming: readonly UpcomingStamp[],
  categories: readonly StampCategory[],
  cap: number
): UpcomingStamp[] {
  const perCategory = categories.map((category) => upcomingOfCategory(upcoming, category));
  const kept = new Set<UpcomingStamp>();
  for (let round = 0; kept.size < cap; round += 1) {
    let added = false;
    for (const items of perCategory) {
      const item = items[round];
      if (item && kept.size < cap) {
        kept.add(item);
        added = true;
      }
    }
    if (!added) break;
  }
  return upcoming.filter((item) => kept.has(item));
}

/* -------------------------------------------------------------------------- */
/* Dates affichées                                                            */
/* -------------------------------------------------------------------------- */

/** « 14 OCT. 2026 » pour le bas du tampon ; vide si la date est illisible. */
export function stampArcDate(isoDay: string): string {
  if (!isIsoDay(isoDay)) return '';
  const date = new Date(`${isoDay}T12:00:00`);
  const dayMonth = withFirstOrdinal(date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }), date);
  return `${dayMonth} ${date.getFullYear()}`.toLocaleUpperCase('fr-FR');
}

/** « mardi 14 octobre » (avec l'année si ce n'est pas l'année en cours). */
export function stampLongDate(isoDay: string, today: string): string {
  if (!isIsoDay(isoDay)) return '';
  const date = new Date(`${isoDay}T12:00:00`);
  const sameYear = isoDay.slice(0, 4) === today.slice(0, 4);
  return withFirstOrdinal(date.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  }), date);
}

/** Le bas du tampon : sa date, ou « déjà acquis » quand il date d'avant le carnet et que la date est inconnue. */
export function stampCaption(stamp: Pick<StoredStamp, 'dateIso' | 'dateKnown'>): string {
  return stamp.dateKnown ? stampArcDate(stamp.dateIso) : 'DÉJÀ ACQUIS';
}

/** Date courte d'une liste : « mardi 14 octobre », ou « Déjà acquis » quand la date est inconnue. */
export function stampWhen(stamp: Pick<StoredStamp, 'dateIso' | 'dateKnown'>, today: string): string {
  return stamp.dateKnown ? stampLongDate(stamp.dateIso, today) : 'Déjà acquis';
}

/** La phrase de date du zoom : « Obtenu le… » quand la date est connue, sinon « Ajouté à ton carnet le… ». */
export function stampDateLine(stamp: Pick<StoredStamp, 'dateIso' | 'dateKnown'>, today: string): string {
  const date = stampLongDate(stamp.dateIso, today);
  if (!date) return '';
  return stamp.dateKnown ? `Obtenu le ${date}` : `Déjà acquis, ajouté à ton carnet le ${date}`;
}

/** Inclinaison douce et stable d'un tampon (−7° à +7°), tirée de son identifiant : jamais un hasard à chaque affichage. */
export function stampRotation(id: string, maxDegrees = 7): number {
  const hash = parseInt(contentKey(id).slice(-4), 36);
  const span = maxDegrees * 2 + 1;
  return (Number.isFinite(hash) ? hash % span : 0) - maxDegrees;
}
