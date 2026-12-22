import { searchable } from './searchTerms';
export { searchable } from './searchTerms';
import { isSkyQuestion, skyQuestions } from '@/ui/cosmos/questionCatalogue';
import { freeDestinations } from '@/ui/cosmos/freeDestinations';
import { isPlanetId, PLANET_IDS, PLANET_NAMES, type PlanetId } from '@/engines/cosmos/labs/planets';
import { modelHref } from '@/ui/cosmos/modelTopics';
import { childSessionStorage } from '@/stores/childStorage';
import { useFamilyStore } from '@/stores/useFamilyStore';

const keywords = {
  'ciel-local': 'date du jour maintenant ville position ciel local lune lunaison croissant pleine lune phases lunaires phases de la lune quelle lune puis je voir de chez moi aujourd hui',
  'vol-planetaire': 'voyager voler de planète en planète voyage libre naviguer explorer le cosmos soleil voie lactée galaxie andromède sagittaire magellan',
  bouclier: 'pourquoi la capsule chauffe autant en traversant l’air comprimé onde de choc chaleur échauffement bouclier thermique température vitesse atmosphère rentrée spatiale astronautes',
  retour: 'comment les astronautes font ils pour rentrer sur terre revenir retour capsule ralentir freiner freinage orbite trajectoire atterrir atterrissage parachute bouclier atmosphère rentrée spatiale station',
  station: 'si la terre attire toujours les astronautes pourquoi ils flottent dans la station spatiale ISS espace apesanteur impesanteur microgravité gravité ballon lâcher chute libre orbite',
  'orbite-lune': 'si la terre attire aussi la lune pourquoi elle ne nous tombe pas dessus lancer ballon de côté orbite chute libre élan vitesse gravité',
  ballon: 'pourquoi lorsque je lâche mon ballon il tombe chute gravité pesanteur poids attraction basket terre lune',
  'lunation-2026-05': 'lunaison phases lune archive mai juin 2026',
  'eclipse-solaire-2026-08-12': 'éclipses solaires solaire annulaire totalité',
  'eclipse-lunaire-2025-03-14': 'éclipses lunaires ombre terrestre',
  'systeme-solaire': 'système solaire planètes photos',
  'fuseaux-horaires': 'heure décalage ville jour nuit horloge monde fuseau horaire',
  crepuscule: 'soleil coucher ciel rouge orange nuit crépuscule terre atmosphère horizon nuages ombres sommets globe géographie zoom coucher du soleil',
  marees: 'océan marée lune',
  cometes: 'comète halley noyau queue',
  saisons: 'hiver printemps été automne inclinaison hémisphères solstice équinoxe durée du jour rayons soleil',
  orbites: 'gravitation trajectoire orbite',
  galaxies: 'galaxie carte groupe local',
  'matiere-noire': 'halo rotation galactique',
  m31: 'm31 galaxie galaxies',
} satisfies Record<keyof typeof freeDestinations, string>;

const entry = { id: 'ciel', title: 'Observatoire cosmique', href: '/observatoire?depuis=recherche&mode=libre' };
const index = (Object.keys(keywords) as Array<keyof typeof keywords>).map(id => ({
  id, title: freeDestinations[id], href: modelHref('recherche', id),
  question: isSkyQuestion(id) ? searchable(skyQuestions[id].label) : null,
  text: searchable(`${freeDestinations[id]} ${keywords[id]}`),
}));
const entryWords = searchable('observatoire cosmique astronomie espace ciel').split(' ');

type SkyResult = { id: string; title: string; href: string; planet?: PlanetId };
const planetResults = PLANET_IDS.map(id => {
  const name = searchable(PLANET_NAMES[id]);
  return { id, title: PLANET_NAMES[id], planet: id, name, text: `${name} photo photographie image fiche de la planete systeme solaire`,
    href: modelHref('recherche', 'systeme-solaire') + `&planete=${id}` };
});

export function findSkyPlaces(terms: string[]): SkyResult[] {
  if (!terms.some(term => term.length >= 2)) return [];
  const question = index.find(place => place.question === terms.join(' '));
  if (question) return [question];
  const topics = terms.filter(term => !entryWords.includes(term));
  if (topics.length === 0 || terms.every(term => entryWords.some(word => word.startsWith(term)))) return [entry];
  const named = planetResults.filter(planet => topics.some(term => term.length >= 2 && planet.name.startsWith(term)) &&
    topics.every(term => planet.text.includes(term)));
  const archiveRequested = topics.some(term => ['archive', 'mai', 'juin', '2026'].includes(term));
  return [...named, ...index.filter(place => (place.id !== 'lunation-2026-05' || archiveRequested) &&
    topics.every(term => place.text.includes(term)))];
}

// L’entrée d’historique garde son propre résultat pour « Précédent ». Le retour explicite depuis
// l’Observatoire peut traverser plusieurs scènes : il retrouve le dernier départ de cet enfant dans cet onglet.
const sessionKey = 'precepteur-recherche-ciel';
export const skySearchFragment = '#recherche-ciel';

export function rememberSkyResult(query: string, id: string) {
  const result = { query, id, profile: useFamilyStore.getState().activeProfileId };
  childSessionStorage.setItem(sessionKey, JSON.stringify(result));
  window.history.replaceState({ skySearch: result }, '', skySearchFragment);
}

export function forgetSkyReturn() {
  childSessionStorage.removeItem(sessionKey);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
}

export function readSkyReturn(): { query: string; id: string } | null {
  if (window.location.hash !== skySearchFragment) return null;
  const value = childSessionStorage.getItem(sessionKey);
  try {
    const result = window.history.state?.skySearch ?? (typeof value === 'string' && JSON.parse(value));
    if (result && result.profile === useFamilyStore.getState().activeProfileId &&
        typeof result.query === 'string' && (result.id === entry.id || isPlanetId(result.id) || Object.hasOwn(freeDestinations, result.id))) return result;
  } catch { /* L’accès à la recherche reste possible sans indice de retour. */ }
  return null;
}
