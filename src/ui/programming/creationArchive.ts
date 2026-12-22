import { z } from 'zod';
import { gameKey, isIsland, type Island } from '@/engines/piko/game';
import { exportProject, importProject, parseProjectExport } from '@/stores/projects';
import { browserLocalStorage, childStorageKey, CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { unwrittenValue } from '@/stores/storageHealth';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { espaceAtelierActif } from '@/ui/atelier-codex/identite';
import { enregistrerChangements, lireAtelier } from '@/ui/atelier-codex/journal';
import { MAX_CODE, MAX_TITRE, nouveauProjet, titreCopie } from '@/ui/atelier-codex/stockage';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';

export const archiveLimit = 12 * 1024 * 1024;
const bundle = z.object({
  format:z.literal('precepteur-creations'), version:z.literal(1),
  studio:z.array(z.string()).max(100),
  codex:z.array(z.object({titre:z.string().max(MAX_TITRE),source:z.string().max(MAX_CODE)}).strict()).max(100),
  island:z.custom<Island>(isIsland).optional(),
}).strict();
export type Creations = z.infer<typeof bundle>;

export function parseCreations(text:string):Creations {
  if (new TextEncoder().encode(text).length > archiveLimit) throw Error('Tes créations dépassent 12 Mo. Télécharge tes projets un par un, avec « Gérer le projet ».');
  let value:unknown;
  try { value=JSON.parse(text); } catch { throw Error('Ce fichier ne peut pas être lu. Choisis un fichier créé avec « Télécharger mes créations ».'); }
  const parsed=bundle.safeParse(value);
  if (!parsed.success) throw Error('Ce fichier est abîmé, ou il contient trop de projets (100 au maximum par atelier). Choisis un fichier créé avec « Télécharger mes créations ».');
  const result=parsed.data;
  if (!result.island && !result.studio.length && !result.codex.length) throw Error('Ce fichier ne contient aucune création.');
  // Valider toutes les archives avant la première écriture, même en cas d’import partiel.
  try { for (const project of result.studio) parseProjectExport(project); }
  catch { throw Error('Un projet de ce fichier est abîmé. Choisis un autre fichier créé avec « Télécharger mes créations ».'); }
  return result;
}

export function sameOwner(owner:string, space:string) {
  const state=useFamilyStore.getState();
  return state.activeProfileId===owner && espaceAtelierActif(state)===space;
}

function check(owner:string,space:string) {
  if (!sameOwner(owner,space)) throw Error('Le profil a changé. Reviens sur ton profil, puis réessaie.');
}

export async function collectCreations(owner:string, space:string, ids:string[]) {
  check(owner,space);
  const island = useToolDraftStore.getState().drafts[gameKey];
  const codex = lireAtelier(space).map(({titre,source})=>({titre,source}));
  const studio:string[]=[];
  let bytes=0;
  if (ids.length>100 || codex.length>100) throw Error('Tu as plus de 100 projets dans un atelier. Télécharge-les un par un, avec « Gérer le projet ».');
  for (const id of ids) {
    const content=await exportProject(owner,id);
    check(owner,space);
    bytes+=new TextEncoder().encode(content).length;
    if (bytes>archiveLimit) throw Error('Tes créations dépassent 12 Mo. Télécharge tes projets un par un, avec « Gérer le projet ».');
    studio.push(content);
  }
  const text=JSON.stringify({format:'precepteur-creations',version:1,studio,codex,island});
  parseCreations(text);
  return text;
}

export async function restoreCreations(owner:string,space:string,archive:Creations) {
  let count=0;
  const report=()=>count+' création'+(count===1 ? ' reprise' : 's reprises');
  try {
    for (const text of archive.studio) {
      check(owner,space);
      await importProject(owner,text);
      count++;
    }
    check(owner,space);
    if (archive.codex.length) {
      const current=lireAtelier(space);
      const copies=archive.codex.map(({titre,source})=>nouveauProjet(source,
        current.some(p=>p.titre===titre) ? titreCopie(titre) : titre));
      const saved=enregistrerChangements(space,current,[...current,...copies]);
      const added=copies.filter(c=>saved.projets.some(p=>p.id===c.id));
      count+=added.length;
      if (added.length!==copies.length) throw Error('Copie du code incomplète.');
    }
    if (archive.island) {
      check(owner,space);
      const key=childStorageKey(CHILD_STORAGE_KEYS.outils,owner);
      const store=useToolDraftStore.getState();
      const disk=browserLocalStorage();
      if (!disk || unwrittenValue(key)!==null) throw Error('Stockage indisponible.');
      const previous=disk.getItem(key);
      if (store.drafts[gameKey]!==undefined || (previous && JSON.parse(previous)?.state?.drafts?.[gameKey]!==undefined))
        return report()+'. Tu gardes ton île Piko actuelle.';
      store.setDraft(gameKey,archive.island);
      if (unwrittenValue(key)!==null) return report()+'. Ton île Piko n’est pas encore enregistrée : il n’y a plus assez de place sur cet appareil. Garde cette page ouverte.';
      count++;
    }
    return report()+'. Tes autres projets n’ont pas changé.';
  } catch {
    return report()+'. La copie s’est arrêtée avant la fin. Regarde dans « Mes projets » ce qui est déjà là, puis réessaie.';
  }
}
