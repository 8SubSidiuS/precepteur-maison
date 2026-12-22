import { newProjectIdentifier } from '@/stores/projects/types';
import { profileRestoreStatus } from '@/stores/profileCleanup';
import { isSyncChildKey } from '@/stores/syncRecipients';
import { ATELIER_GENERATION_KEY, browserLocalStorage, childStorageKey, FAMILY_STORAGE_KEY } from '@/stores/storageKeys';
import { cleAtelier, decoderProjets, estProjet, memeCode, memeProjet, titreCopie, type ProjetCodex } from './stockage';
import { avecVerrouAtelier } from './transactions';
import { espaceAtelier } from './identite';

const PREFIXE = 'precepteur-atelier-codex-op:';
const cleEtat = (profil: string) => childStorageKey('precepteur-atelier-codex-etat', profil);
const cleOperation = (profil: string, id: string) => childStorageKey(PREFIXE + id, profil);

function estOperationDuProfil(cle: string, profil: string): boolean {
  return cle.startsWith(PREFIXE) && cle.slice(cle.indexOf('@') + 1) === profil;
}

export function estCleAtelier(profil: string, cle: string | null): boolean {
  return cle === null || cle === cleAtelier(profil) || cle === cleEtat(profil) ||
    estOperationDuProfil(cle, profil);
}

interface Changement {
  avant?: ProjetCodex;
  apres?: ProjetCodex;
  branche: string;
}

interface Operation {
  id: string;
  horloge: number;
  changements: Changement[];
  condition?: 'code';
  reprise?: string;
  repriseRemplacee?: string;
}

interface RecuReprise {
  id: string;
  copies: [string, string][];
  refuses: string[];
}

interface Etat {
  projets: ProjetCodex[];
  historique: (ProjetCodex | string)[];
  branchesHistoriques?: [string, string][];
  horloge: number;
  absorbees: string[];
  reprises: RecuReprise[];
}

function historiqueDuPoint(etat: Etat): ProjetCodex[] {
  const parId = new Map(etat.projets.map(p => [p.id, p]));
  return etat.historique.map(entree => {
    const p = typeof entree === 'string' ? parId.get(entree) : entree;
    if (!estProjet(p)) throw new Error('Historique des projets illisible');
    return p;
  });
}

function stockage(): Storage {
  const disque = browserLocalStorage();
  if (!disque) throw new Error('Stockage indisponible');
  return disque;
}

export class ProfilAtelierAbsent extends Error {}
export class VerificationCodeIndisponible extends Error {}

export function destinataireAtelier(entree?: { demo?: boolean; syncChildKey?: unknown }): string | null {
  return entree && !entree.demo && isSyncChildKey(entree.syncChildKey) ? entree.syncChildKey : null;
}

export function profilAtelierPresent(profil: string, enfant?: string | null): boolean {
  return profilExiste(stockage(), profil, enfant);
}

function profilExiste(disque: Storage, profil: string, enfant?: string | null): boolean {
  const brut = disque.getItem(FAMILY_STORAGE_KEY);
  if (brut === null) return false;
  const profils = JSON.parse(brut)?.state?.profiles;
  if (!Array.isArray(profils) || !profils.every(p => typeof p?.id === 'string')) throw new Error('Registre familial illisible');
  const entree = profils.find(p => espaceAtelier(p) === profil);
  if (!entree || (enfant !== undefined && destinataireAtelier(entree) !== enfant)) return false;
  // Un onglet peut encore montrer l’ancien registre alors que la restauration a déjà changé de génération.
  const generation = disque.getItem(childStorageKey(ATELIER_GENERATION_KEY, entree.id));
  if (generation !== null && generation !== entree.atelierGeneration) return false;
  const statut = profileRestoreStatus(entree.id);
  if (statut === 'unavailable') throw new Error('Impossible de vérifier la suppression du profil');
  return statut === 'allowed';
}

function changements(avant: ProjetCodex[], apres: ProjetCodex[], branche: (id: string) => string): Changement[] {
  const restants = new Map(avant.map(p => [p.id, p]));
  const resultat: Changement[] = [];
  for (const p of apres) {
    const precedent = restants.get(p.id);
    if (!precedent || !memeProjet(p, precedent)) resultat.push({ avant: precedent, apres: p, branche: branche(p.id) });
    restants.delete(p.id);
  }
  for (const p of restants.values()) resultat.push({ avant: p, branche: branche(p.id) });
  return resultat;
}

function appliquer(projets: ProjetCodex[], operation: Operation, historique = false) {
  const courants = new Map(projets.map(p => [p.id, p]));
  const ajouts: string[] = [];
  const copiesLocales = new Map<string, string>();
  const refuses = new Set<string>();
  const ajouter = (p: ProjetCodex) => { ajouts.push(p.id); courants.set(p.id, p); };
  for (const [index, { avant, apres, branche }] of operation.changements.entries()) {
    const id = (avant ?? apres)!.id;
    const courant = courants.get(branche) ?? courants.get(id);
    if (courant && courant.id !== id) copiesLocales.set(id, courant.id);
    const titreAttendu = avant && courant && courant.id !== id && courant.titre === titreCopie(avant.titre)
      ? courant.titre : avant?.titre;

    if (!apres) {
      // L’ancien onglet ne voit pas le suffixe ajouté à sa branche lors de la copie.
      if (courant && avant && courant.titre === (historique ? titreAttendu : avant.titre) && memeCode(avant, courant)) {
        courants.delete(courant.id);
      } else if (courant) {
        refuses.add(id);
      }
      continue;
    }
    if (operation.condition === 'code' && (!courant || !avant || !memeCode(avant, courant))) {
      refuses.add(id);
      continue;
    }
    if (!courant && !avant) {
      ajouter(apres);
      continue;
    }

    const changerTitre = !avant || avant.titre !== apres.titre;
    const changerCode = !avant || !memeCode(avant, apres);
    const titre = changerTitre || !courant ? apres.titre : courant.titre;
    const code = changerCode || !courant ? apres : courant;
    const conflitTitre = changerTitre && courant?.titre !== titreAttendu && courant?.titre !== apres.titre;
    const conflitCode = changerCode && courant && (!avant || !memeCode(avant, courant)) && !memeCode(apres, courant);
    if (!courant || conflitTitre || conflitCode) {
      // Les relectures de cette opération retrouvent la même copie.
      let copie = courant?.id === branche ? operation.id + '-' + index : branche;
      if (historique && courants.has(branche)) {
        // Un nouveau conflit historique ne peut pas reprendre l’identifiant d’une copie existante.
        const prefixe = `historique-copie:${JSON.stringify(id)}:`;
        let numero = 1;
        while (courants.has(prefixe + numero)) numero++;
        copie = prefixe + numero;
      }
      ajouter({ ...code, id: copie, titre: titreCopie(titre) });
      copiesLocales.set(id, copie);
    } else {
      courants.set(courant.id, { ...code, id: courant.id, titre });
    }
  }
  const nouveaux = new Set(ajouts);
  return { projets: [...ajouts, ...projets.map(p => p.id).filter(id => !nouveaux.has(id))]
    .flatMap(id => courants.has(id) ? [courants.get(id)!] : []), copiesLocales, refuses };
}

function lister(disque: Storage, profil: string): string[] {
  const cles: string[] = [];
  for (let i = 0; i < disque.length; i++) {
    const cle = disque.key(i);
    if (cle !== null && estOperationDuProfil(cle, profil)) cles.push(cle);
  }
  return cles.sort();
}

function projeter(profil: string, observer?: string) {
  const disque = stockage();
  const cleHistorique = cleAtelier(profil);
  for (let essai = 0; essai < 8; essai++) {
    const brut = disque.getItem(cleEtat(profil));
    const brutHistorique = disque.getItem(cleHistorique);
    const cles = lister(disque, profil);
    const valeurs = cles.map(cle => disque.getItem(cle));
    // Le point, les opérations et le tableau encore utilisé par l’ancien onglet doivent décrire la même lecture.
    if (valeurs.some(v => v === null) || disque.getItem(cleEtat(profil)) !== brut ||
      cles.join('\n') !== lister(disque, profil).join('\n') ||
      disque.getItem(cleHistorique) !== brutHistorique) continue;

    const historique = decoderProjets(brutHistorique);
    const etat: Etat = brut === null ? { historique, projets: historique, absorbees: [], horloge: 0, reprises: [] } : JSON.parse(brut);
    if (!Array.isArray(etat.projets) || !etat.projets.every(estProjet) || !Array.isArray(etat.historique) ||
      !Number.isSafeInteger(etat.horloge) || !Array.isArray(etat.absorbees) || !Array.isArray(etat.reprises) ||
      (etat.branchesHistoriques !== undefined && (!Array.isArray(etat.branchesHistoriques) ||
        !etat.branchesHistoriques.every(paire => Array.isArray(paire) && paire.length === 2 &&
          typeof paire[0] === 'string' && typeof paire[1] === 'string')))) {
      throw new Error('Enregistrement de l’atelier illisible');
    }
    const branchesHistoriques = new Map(etat.branchesHistoriques);
    const anciennes = changements(historiqueDuPoint(etat), historique, id => branchesHistoriques.get(id) ?? 'historique-' + id);
    let projets = etat.projets;
    if (anciennes.length) {
      const suite = appliquer(projets, { id: 'historique', horloge: 0, changements: anciennes }, true);
      projets = suite.projets;
      for (const [id, copie] of suite.copiesLocales) branchesHistoriques.set(id, copie);
    }
    const absorbees = new Set(etat.absorbees);
    const reprises = new Map(etat.reprises.map(recu => [recu.id, recu]));
    const nouvelles: Operation[] = [];
    for (let i = 0; i < valeurs.length; i++) {
      const op: Operation = JSON.parse(valeurs[i]!);
      if (cleOperation(profil, op.id) !== cles[i] || !Number.isSafeInteger(op.horloge) || !Array.isArray(op.changements) ||
        !op.changements.every(c => c && typeof c.branche === 'string' && (c.avant || c.apres) &&
          (!c.avant || estProjet(c.avant)) && (!c.apres || estProjet(c.apres)) &&
          (!c.avant || !c.apres || c.avant.id === c.apres.id))) {
        throw new Error('Écriture de projet illisible');
      }
      if (!absorbees.has(op.id)) nouvelles.push(op);
    }
    nouvelles.sort((a, b) => a.horloge - b.horloge || (a.id < b.id ? -1 : 1));
    let resultat: ReturnType<typeof appliquer> | undefined;
    let horloge = etat.horloge;
    for (const op of nouvelles) {
      absorbees.add(op.id);
      horloge = Math.max(op.horloge, horloge);
      if (op.reprise && reprises.has(op.reprise)) continue;
      const suite = appliquer(projets, op);
      projets = suite.projets;
      if (op.id === observer) resultat = suite;
      if (op.reprise) {
        const recu = { id: op.reprise, copies: [...suite.copiesLocales], refuses: [...suite.refuses] };
        reprises.set(op.reprise, recu);
        if (typeof op.repriseRemplacee === 'string' && !reprises.has(op.repriseRemplacee)) {
          reprises.set(op.repriseRemplacee, { ...recu, id: op.repriseRemplacee });
        }
      }
    }
    return { projets, historique, branchesHistoriques, cles, horloge, reprises, resultat, aCompacter: anciennes.length > 0 || nouvelles.length > 0 };
  }
  throw new Error('Les projets sont en cours d’enregistrement dans une autre fenêtre');
}

export function lireAtelier(profil: string): ProjetCodex[] {
  return projeter(profil).projets;
}

export function lireRepriseAtelier(profil: string, reprise: string) {
  const vue = projeter(profil);
  const recu = vue.reprises.get(reprise);
  return recu ? { projets: vue.projets, copiesLocales: new Map(recu.copies), refuses: new Set(recu.refuses) } : null;
}

/** Seul le compactage remplace une liste complète. Un ajout concurrent garde sa propre clé. */
export function compacterAtelier(profil: string): Promise<void> {
  return avecVerrouAtelier(profil, () => {
    const disque = stockage();
    if (!profilExiste(disque, profil)) return;
    const vue = projeter(profil);
    if (vue.aCompacter) {
      // L’ancien tableau reste accessible aux onglets déjà ouverts. Pour un projet identique,
      // une référence suffit et évite une deuxième copie de son code dans l’instantané.
      const parId = new Map(vue.projets.map(p => [p.id, p]));
      const historique = vue.historique.map(p => {
        const actuel = parId.get(p.id);
        return actuel && memeProjet(p, actuel) ? p.id : p;
      });
      const branchesHistoriques = vue.historique.flatMap(({ id }): [string, string][] => {
        const copie = vue.branchesHistoriques.get(id);
        return copie ? [[id, copie]] : [];
      });
      const etat: Etat = { projets: vue.projets, historique, horloge: vue.horloge,
        ...(branchesHistoriques.length > 0 && { branchesHistoriques }),
        absorbees: vue.cles.map(cle => cle.slice(PREFIXE.length, -profil.length - 1)), reprises: [...vue.reprises.values()] };
      disque.setItem(cleEtat(profil), JSON.stringify(etat));
      if (!profilExiste(disque, profil)) {
        disque.removeItem(cleEtat(profil));
        return;
      }
    }
    for (const cle of vue.cles) disque.removeItem(cle);
  });
}

const compactages = new Set<string>();
function planifierCompactage(profil: string) {
  if (compactages.has(profil)) return;
  compactages.add(profil);
  void compacterAtelier(profil).catch(() => {
    // Les entrées durables restent lisibles si le verrou ou l’espace temporaire manque.
  }).finally(() => compactages.delete(profil));
}

// Le journal a pu évoluer entre notre écriture et sa relecture. Retrouver la version visible
// de chaque projet, y compris la copie créée si la première branche avait déjà été modifiée.
function resultatVisible(projets: ProjetCodex[], operation: Operation) {
  const parId = new Map(projets.map(p => [p.id, p]));
  const copiesLocales = new Map<string, string>();
  const refuses = new Set<string>();
  for (const [index, { avant, apres, branche }] of operation.changements.entries()) {
    const id = (avant ?? apres)!.id;
    const courant = parId.get(operation.id + '-' + index) ?? parId.get(branche) ?? parId.get(id);
    if (courant && courant.id !== id) copiesLocales.set(id, courant.id);
    if (!apres && courant) refuses.add(id);
    if (apres && operation.condition === 'code' && (!courant || !memeCode(apres, courant))) refuses.add(id);
  }
  return { projets, copiesLocales, refuses };
}

export function enregistrerChangements(
  profil: string, avant: ProjetCodex[], apres: ProjetCodex[], branches?: ReadonlyMap<string, string>,
  condition?: 'code', reprise?: string, repriseRemplacee?: string,
) {
  const disque = stockage();
  if (!profilExiste(disque, profil)) throw new ProfilAtelierAbsent('Profil indisponible');
  const vue = projeter(profil);
  const id = newProjectIdentifier();
  const delta = changements(avant, apres, projet => branches?.get(projet) ?? (reprise ? reprise + '-' + projet : newProjectIdentifier()));
  const operation: Operation = { id, horloge: vue.horloge + 1, changements: delta, condition, reprise, repriseRemplacee };
  const recu = reprise ? vue.reprises.get(reprise) : undefined;
  if ((!delta.length && !(reprise && repriseRemplacee)) || recu) {
    return { projets: vue.projets, copiesLocales: new Map<string, string>(recu?.copies), refuses: new Set<string>(recu?.refuses) };
  }
  // La sauvegarde est acquise dès ce setItem, même si la page ferme avant le compactage.
  const cle = cleOperation(profil, id);
  disque.setItem(cle, JSON.stringify(operation));
  try {
    if (!profilExiste(disque, profil)) {
      try { disque.removeItem(cle); } catch { /* Le profil supprimé reste inaccessible. */ }
      throw new ProfilAtelierAbsent('Profil supprimé');
    }
    const derniere = projeter(profil, id);
    const dejaRepris = reprise ? derniere.reprises.get(reprise) : undefined;
    if (dejaRepris) return {
      projets: derniere.projets, copiesLocales: new Map(dejaRepris.copies), refuses: new Set(dejaRepris.refuses),
    };
    const resultat = derniere.resultat;
    if (resultat && (!condition || resultat.projets === derniere.projets)) {
      return { ...resultat, projets: derniere.projets };
    }
    const visible = resultatVisible(derniere.projets, operation);
    for (const id of resultat?.refuses ?? []) visible.refuses.add(id);
    return visible;
  } catch (erreur) {
    if (erreur instanceof ProfilAtelierAbsent) throw erreur;
    if (condition) throw new VerificationCodeIndisponible('Impossible de vérifier l’enregistrement.');
    // Le setItem a réussi. Une lecture instable ne transforme pas cet enregistrement en panne d’écriture.
    return appliquer(vue.projets, operation);
  } finally {
    planifierCompactage(profil);
  }
}
