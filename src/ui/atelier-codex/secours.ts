import { browserSessionStorage, childStorageKey } from '@/stores/storageKeys';
import { memoireOngletParProfil } from './memoireOnglet';
import { MAX_CODE, MAX_TITRE, type ProjetCodex } from './stockage';

interface SecoursAtelier {
  base: ProjetCodex[];
  projets: ProjetCodex[];
  reprise?: string;
  remplace?: string;
  volatile?: true;
  sessionARevoir?: true;
}

// newProjectIdentifier utilise le préfixe « project- » quand randomUUID est indisponible.
const ID_REPRISE = /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|project-[a-z0-9]{1,12}-[a-z0-9]{0,12})$/i;

const secoursVolatils = memoireOngletParProfil<SecoursAtelier>();
const secoursSessionConnus = new Map<string, string>();
export const oublierSecoursVolatile = secoursVolatils.oublier;

function cleSecours(profil: string): string {
  return childStorageKey('precepteur-atelier-codex-secours', profil);
}

function objet(valeur: unknown): valeur is Record<string, unknown> {
  return typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur);
}

function validerProjets(valeur: unknown): ProjetCodex[] | null {
  if (!Array.isArray(valeur)) return null;
  const projets: ProjetCodex[] = [];
  const ids = new Set<string>();
  for (const projet of valeur as unknown[]) {
    if (!objet(projet)) return null;
    const { id, titre, source, sourceAvantCodex } = projet;
    if (typeof id !== 'string' || !id.trim() || ids.has(id) ||
      typeof titre !== 'string' || titre.length > MAX_TITRE ||
      typeof source !== 'string' || source.length > MAX_CODE ||
      (sourceAvantCodex !== undefined && (typeof sourceAvantCodex !== 'string' || sourceAvantCodex.length > MAX_CODE))) return null;
    ids.add(id);
    projets.push({ id, titre, source, sourceAvantCodex });
  }
  return projets;
}

export function lireSecoursOnglet(profil: string, lectureRefusee?: () => void): SecoursAtelier | null {
  return secoursVolatils.lire(profil) ?? lireSecours(profil, lectureRefusee);
}

export function repriseRemplaceeParSecours(profil: string, reprise: string | null): string | undefined {
  const volatile = secoursVolatils.lire(profil);
  return volatile && volatile.reprise === reprise ? volatile.remplace : undefined;
}

export function lireSecours(profil: string, lectureRefusee?: () => void): SecoursAtelier | null {
  let brut: string | null | undefined;
  try {
    brut = browserSessionStorage()?.getItem(cleSecours(profil));
  } catch { /* Une lecture refusée peut redevenir possible dans le même onglet. */ }
  if (brut === undefined) {
    lectureRefusee?.();
    return null;
  }
  secoursSessionConnus.delete(profil);
  if (!brut) return null;
  try {
    const valeur: unknown = JSON.parse(brut);
    if (!objet(valeur)) return null;
    const base = validerProjets(valeur.base);
    const projets = validerProjets(valeur.projets);
    // Un lot partiel fausserait la comparaison avec le stockage principal et pourrait être pris pour une suppression.
    if (!base || !projets) return null;
    const { reprise } = valeur;
    if (typeof reprise === 'string' && ID_REPRISE.test(reprise)) {
      secoursSessionConnus.set(profil, reprise);
      return { base, projets, reprise };
    }
    return { base, projets };
  } catch {
    return null;
  }
}

export function garderSecours(profil: string, base: ProjetCodex[], projets: ProjetCodex[], reprise?: string): boolean {
  const stockage = browserSessionStorage();
  if (!stockage) return false;
  try {
    stockage.setItem(cleSecours(profil), JSON.stringify({ base, projets, reprise } satisfies SecoursAtelier));
    if (reprise) secoursSessionConnus.set(profil, reprise);
    else secoursSessionConnus.delete(profil);
    oublierSecoursVolatile(profil);
    return true;
  } catch {
    return false;
  }
}

export function garderSecoursOnglet(
  profil: string, base: ProjetCodex[], projets: ProjetCodex[], reprise: string, precedente?: string | null,
  sessionARevoir = false,
): boolean {
  if (!sessionARevoir && garderSecours(profil, base, projets, reprise)) return true;
  const ancien = secoursVolatils.lire(profil);
  // Une lecture refusée n’invalide pas la dernière écriture réussie dans ce document.
  if (precedente && (!ancien || ancien.reprise !== precedente)) lireSecours(profil);
  const remplace = ancien && ancien.reprise === precedente
    ? ancien.remplace
    : precedente && precedente !== reprise && secoursSessionConnus.get(profil) === precedente ? precedente : undefined;
  secoursVolatils.garder(profil, { base, projets, reprise, volatile: true, ...(remplace && { remplace }),
    ...(sessionARevoir && { sessionARevoir: true }),
  });
  return false;
}

export function effacerSecours(profil: string): boolean {
  try {
    const stockage = browserSessionStorage();
    if (!stockage) return false;
    stockage.removeItem(cleSecours(profil));
    secoursSessionConnus.delete(profil);
    oublierSecoursVolatile(profil);
    return true;
  } catch {
    // Le navigateur peut également refuser la suppression de la copie de secours.
    return false;
  }
}

export function secoursSessionAbsent(profil: string): boolean {
  try {
    return browserSessionStorage()?.getItem(cleSecours(profil)) === null;
  } catch {
    return false;
  }
}
