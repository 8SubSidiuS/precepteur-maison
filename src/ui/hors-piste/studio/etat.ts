/**
 * État d’un parcours de Studio (fonctions pures) : brouillon vide, brief effectif, validation
 * de chaque étape et choix repris dans la proposition locale.
 */

import type { StudioWorkshopPreset } from '@/engines/daily-life/studio-director';
import type { BrouillonStudio } from '../progression';
import {
  amorceBrief,
  briefDepuisDecisions,
  libelleChoix,
  LIMITE_ADAPTATION_REEL,
  mondesSurprise,
  MONDES_ATELIER,
  phraseEtincelle,
  type Monde,
} from '../donnees-studio';

export const ETAPES_STUDIO = ['Étincelle', 'Projet', 'Esquisses', 'Retouches', 'Test du réel', 'Carte'] as const;

export const BROUILLON_VIDE: BrouillonStudio = {
  etape: 0,
  mondeA: null,
  mondeB: null,
  brief: '',
  decisions: [],
  esquisse: null,
  actions: [],
  clichePrecise: '',
  crashTest: null,
  croquis: [],
};

/**
 * Un brouillon relu du stockage, remis d'aplomb : une sauvegarde d'une autre version (ou abîmée) peut avoir une étape hors des six
 * (-2, 2,5), une liste qui n'en est pas une ou des champs absents ; l'atelier ne doit pas planter, il reprend ce qui est lisible.
 */
export function brouillonSain(brut: unknown): BrouillonStudio {
  const b = (brut !== null && typeof brut === 'object' ? brut : {}) as Record<string, unknown>;
  const texte = (v: unknown) => (typeof v === 'string' ? v : '');
  const optionnel = (v: unknown) => (typeof v === 'string' && v !== '' ? v : null);
  const liste = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const etape = typeof b.etape === 'number' && Number.isInteger(b.etape) ? Math.max(0, Math.min(ETAPES_STUDIO.length - 1, b.etape)) : 0;
  const adaptationReel = typeof b.adaptationReel === 'string' ? b.adaptationReel : undefined;
  const ideeARelire = adaptationReel !== undefined && (!adaptationReel.trim() || adaptationReel.trim().length > LIMITE_ADAPTATION_REEL);
  return {
    etape: etape === 5 && ideeARelire ? 4 : etape,
    mondeA: optionnel(b.mondeA),
    mondeB: optionnel(b.mondeB),
    brief: texte(b.brief),
    decisions: liste(b.decisions),
    esquisse: b.esquisse === 'A' || b.esquisse === 'B' ? b.esquisse : null,
    actions: liste(b.actions) as BrouillonStudio['actions'],
    clichePrecise: texte(b.clichePrecise),
    detailPersonnel: texte(b.detailPersonnel),
    titreCreation: texte(b.titreCreation),
    relecture: b.relecture === 'a-relire' || b.relecture === 'detail-ajoute' || b.relecture === 'version-courte' || b.relecture === 'proposition-fidele' || b.relecture === 'croquis-garde' ? b.relecture : undefined,
    versionRelecture: b.versionRelecture === 2 ? 2 : undefined,
    crashTest: optionnel(b.crashTest),
    adaptationReel,
    croquis: liste(b.croquis),
  };
}

/** Vrai tant que l'enfant n'a encore rien fait dans l'atelier : il n'y a alors rien à reprendre. */
export function brouillonVide(b: BrouillonStudio): boolean {
  return (
    b.etape === 0 &&
    !b.mondeA &&
    !b.mondeB &&
    b.brief.trim() === '' &&
    b.decisions.length === 0 &&
    b.esquisse === null &&
    b.actions.length === 0 &&
    b.clichePrecise.trim() === '' &&
    !b.detailPersonnel?.trim() &&
    !b.titreCreation?.trim() &&
    b.crashTest === null &&
    !b.adaptationReel?.trim() &&
    b.croquis.length === 0
  );
}

/** Retrouve un monde choisi même si les passions ont changé entre-temps. */
export function trouverMonde(id: string | null, liste: Monde[]): Monde | null {
  return id ? liste.find((m) => m.id === id) ?? null : null;
}

export function etincelleDe(
  b: BrouillonStudio,
  atelier: StudioWorkshopPreset,
  passions: Array<{ id: string; label: string }>
): string | null {
  const tous = [...MONDES_ATELIER[atelier.id], ...mondesSurprise(passions, 6)];
  const a = trouverMonde(b.mondeA, tous);
  const monde = trouverMonde(b.mondeB, tous);
  return a && monde ? phraseEtincelle(a, monde) : null;
}

export function ideePersonnelle(b: BrouillonStudio): string {
  return b.detailPersonnel?.trim() ?? '';
}

/** Projet écrit ou composé, utilisé aussi pour relire les anciennes cartes. */
export function briefEffectif(b: BrouillonStudio, etincelle: string | null, explorateur: boolean): string {
  // Les choix sont écrits avec les mots de l'enfant (ceux de l'écran), pas avec ceux du moteur.
  if (explorateur) {
    const choix = briefDepuisDecisions(etincelle ?? '', b.decisions.map(libelleChoix));
    return [choix, ideePersonnelle(b)].filter(Boolean).join(' ');
  }
  return b.brief;
}

/** L’enfant peut commencer par ses propres mots, un dessin ou trois choix du Studio. */
export function briefSuffisant(b: BrouillonStudio, etincelle: string | null): boolean {
  return Boolean(consigneEcrite(b, etincelle) || ideePersonnelle(b) || aUnDessin(b) || b.decisions.length >= 3);
}

/** Texte retenu sur la carte. Une idée trop longue reste entière dans le brouillon pour être corrigée. */
export function adaptationReelDe(b: BrouillonStudio): string | undefined {
  const texte = b.adaptationReel?.trim();
  return texte && texte.length <= LIMITE_ADAPTATION_REEL ? texte : undefined;
}

/** L’étape peut-elle être validée pour passer à la suivante ? */
export function etapeValide(
  etape: number,
  b: BrouillonStudio,
  atelier: StudioWorkshopPreset,
  etincelle: string | null = null
): boolean {
  switch (etape) {
    case 0:
      return Boolean(b.mondeA && b.mondeB);
    case 1:
      return briefSuffisant(b, etincelle);
    case 2:
      return b.esquisse !== null;
    case 3:
      if (dessinSeul(b, etincelle)) return b.relecture === 'croquis-garde';
      return b.actions.length > 0 && (b.relecture !== 'a-relire' || choixAPresenter(b, etincelle).length === 0);
    case 4:
      return Boolean(adaptationReelDe(b)) &&
        atelier.realWorldCrashTest.options.some((o) => o.id === b.crashTest && o.isPhysicallyValid);
    default:
      return true;
  }
}

/** Ce que reçoit chaque étape du parcours. */
export interface PropsEtape {
  atelier: StudioWorkshopPreset;
  b: BrouillonStudio;
  maj: (patch: Partial<BrouillonStudio>) => void;
  /** Version « dessine ton idée » des 6-8 ans (le brief est composé à partir de leurs décisions). */
  explorateur: boolean;
  etincelle: string | null;
}

/** Récupère la consigne personnelle entière, sans découper les conditions de l’enfant. */
export function consigneEcrite(b: BrouillonStudio, etincelle: string | null): string {
  if (!etincelle) return b.brief.trim();
  if (b.brief.trim() === amorceBrief(etincelle).trim()) return '';
  const amorce = `${etincelle} `;
  if (b.brief.startsWith(amorce)) return b.brief.slice(amorce.length).trim();
  return b.brief.trim() === etincelle ? '' : b.brief.trim();
}

export function choixAPresenter(b: BrouillonStudio, etincelle: string | null): string[] {
  const choix = b.decisions.map(libelleChoix);
  // Avec une consigne en texte libre, le Studio peut aussi garder les quelques choix sélectionnés.
  const phrase = b.versionRelecture === 2 || choix.length < 3 ? consigneEcrite(b, etincelle) : '';
  return [...new Set([...choix, phrase, ideePersonnelle(b)].filter(Boolean))];
}

export function aUnDessin(b: BrouillonStudio): boolean {
  return b.croquis.some(trait => Boolean(trait.split('|')[1]?.trim()));
}

export function dessinSeul(b: BrouillonStudio, etincelle: string | null): boolean {
  return aUnDessin(b) && choixAPresenter(b, etincelle).length === 0;
}

/**
 * La scène reste stable à la reprise. Selon les deux mondes et le modèle choisi,
 * le Studio reprend tous les éléments ou en omet un, à une position variable.
 */
export function detailOmis(b: BrouillonStudio, choix: string[]): string | undefined {
  // Quand l’enfant a choisi la voie personnelle en style Ludique, le modèle doit reprendre son unique idée.
  if (choix.length === 1 && choix[0] === ideePersonnelle(b) && !b.brief.trim() && b.decisions.length === 0) return undefined;
  if (b.versionRelecture !== 2 || choix.length === 0) return choix.at(-1);
  const scene = `${b.mondeA}|${b.mondeB}|${b.esquisse}`;
  let numero = 0;
  for (const lettre of scene) numero = (Math.imul(numero, 31) + lettre.charCodeAt(0)) >>> 0;
  if (numero % 3 === 0) return undefined;
  return choix[Math.floor(numero / 3) % choix.length];
}

export function choixDeLaProposition(b: BrouillonStudio, etincelle: string | null): string[] {
  const choix = choixAPresenter(b, etincelle);
  if (b.relecture === 'detail-ajoute') return choix;
  const omis = detailOmis(b, choix);
  return choix.filter((detail) => detail !== omis);
}
