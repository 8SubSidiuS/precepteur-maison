/**
 * Ce que cette version de l'application ne sait pas lire, gardé pour une autre.
 *
 * À la relecture (`merge` de `persist`), tout enregistrement qui ne passe pas le contrôle de cette version est écarté, sinon l'écran qui
 * parcourt la liste plante. Mais le contrôle est strict (un schéma `.strict()`, une liste fermée de genres d'événements) : un
 * enregistrement écrit par une version PLUS RÉCENTE (un bundle resté en cache dans un onglet ou l'application installée relit ce qu'une
 * fenêtre à jour a écrit) ne le passe pas non plus, et la première écriture suivante le faisait disparaître du disque, en silence.
 *
 * Ces enregistrements restent donc en réserve, hors de l'état que les écrans lisent : `partialize` les réécrit à la suite des
 * enregistrements lus, et la version qui les comprend les retrouve. On ne garde que des objets qui portent leur identifiant, et au plus
 * `FOREIGN_RECORDS_MAX` par liste : un fichier abîmé ne fait pas grossir le stockage sans fin. Rien de ce qui est en réserve n'est
 * jamais montré ni compté.
 *
 * Module PUR (aucune dépendance au navigateur ni à React). Une réserve par store ; chaque relecture repart de zéro.
 */

import { isRecord } from './persistedShape';

/** Au plus autant d'enregistrements étrangers gardés par liste. */
export const FOREIGN_RECORDS_MAX = 25;
/** Au-delà, un enregistrement étranger n'est pas gardé (un objet énorme n'est pas un enregistrement d'une version plus récente). */
const FOREIGN_RECORD_MAX_CHARS = 30_000;

type IdKind = 'string' | 'number';

function smallRecord(item: unknown): item is Record<string, unknown> {
  if (!isRecord(item)) return false;
  try {
    return JSON.stringify(item).length <= FOREIGN_RECORD_MAX_CHARS;
  } catch {
    return false;
  }
}

function keepable(item: unknown, idKey: string, idKind: IdKind): item is Record<string, unknown> {
  return smallRecord(item) && typeof item[idKey] === idKind;
}

export interface ForeignHold {
  /** Début d'une relecture : la réserve de la précédente est vidée. */
  begin: () => void;
  /** Garde en réserve ces éléments de la liste `field` (des objets, que l'appelant a reconnus comme étrangers, pas abîmés). */
  holdItems: (field: string, items: unknown[]) => void;
  /**
   * Garde en réserve, pour la liste `field`, les éléments de `original` que le contrôle n'a pas retenus : ceux dont l'identifiant
   * (`idKey`) ne figure pas dans `kept`. `kept` : la liste après contrôle.
   */
  holdRejected: (field: string, original: unknown, kept: unknown, idKey: string, idKind?: IdKind) => void;
  /** Idem pour une table `clé -> valeur` : les entrées que le contrôle a écartées. */
  holdRejectedEntries: (field: string, original: unknown, kept: unknown) => void;
  /** Pour `partialize` : la liste lue, suivie de la réserve de `field`. */
  withHeld: <T>(field: string, list: T[]) => T[];
  /** Pour `partialize` : la table lue, avec la réserve de `field` (une entrée lue l'emporte sur une entrée gardée). */
  withHeldEntries: <T extends Record<string, unknown>>(field: string, table: T) => T;
}

export function createForeignHold(): ForeignHold {
  const lists = new Map<string, unknown[]>();
  const tables = new Map<string, Record<string, unknown>>();

  return {
    begin: () => {
      lists.clear();
      tables.clear();
    },

    holdItems: (field, items) => {
      const records = items.filter(smallRecord);
      if (records.length > 0) lists.set(field, records.slice(0, FOREIGN_RECORDS_MAX));
    },

    holdRejected: (field, original, kept, idKey, idKind = 'string') => {
      if (!Array.isArray(original)) return;
      const keptIds = new Set(Array.isArray(kept) ? kept.map((item) => (isRecord(item) ? item[idKey] : undefined)) : []);
      const rejected = original.filter((item) => keepable(item, idKey, idKind) && !keptIds.has(item[idKey]));
      if (rejected.length > 0) lists.set(field, rejected.slice(0, FOREIGN_RECORDS_MAX));
    },

    holdRejectedEntries: (field, original, kept) => {
      if (!isRecord(original)) return;
      const keptKeys = new Set(isRecord(kept) ? Object.keys(kept) : []);
      const rejected = Object.entries(original).filter(([key]) => !keptKeys.has(key)).slice(0, FOREIGN_RECORDS_MAX);
      if (rejected.length > 0) tables.set(field, Object.fromEntries(rejected));
    },

    withHeld: <T>(field: string, list: T[]): T[] => {
      const held = lists.get(field);
      return held && Array.isArray(list) ? [...list, ...(held as T[])] : list;
    },

    withHeldEntries: <T extends Record<string, unknown>>(field: string, table: T): T => {
      const held = tables.get(field);
      return held && isRecord(table) ? ({ ...held, ...table } as T) : table;
    },
  };
}
