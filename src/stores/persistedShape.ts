/**
 * Garde-fou de la relecture d'un état enregistré (`merge` de `persist`). Ce qui est relu du disque, d'un fichier de
 * sauvegarde ou du coffre de la famille n'est jamais cru sur parole : le format de sauvegarde ne contrôle que les noms des
 * champs et les bornes, pas leur type, et un état écrit par une autre version peut avoir changé de forme. Un champ qui n'a
 * pas le genre de sa valeur de départ (`"x"` là où l'on attend une liste, `null` là où l'on attend un objet) faisait
 * planter l'application à chaque ouverture, jusqu'à « Effacer les données ».
 *
 * Module PUR (aucune dépendance au navigateur ni à React).
 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** « liste », « objet », « rien », ou le `typeof` pour le reste. */
function kindOf(value: unknown): string {
  if (value === null) return 'rien';
  if (Array.isArray(value)) return 'liste';
  return typeof value;
}

/**
 * Les champs de `saved` qui ont le même genre que leur valeur de départ dans `defaults`. Quand la valeur de départ est
 * `null` ou absente, tout est accepté (un champ vide au départ se remplit d'un objet, et une autre version peut ajouter
 * des champs que celle-ci ne connaît pas). `saved` qui n'est pas un objet ne donne rien.
 */
export function keepSameShape<T extends object>(saved: unknown, defaults: T): Partial<T> {
  if (!isRecord(saved)) return {};
  const kept: Record<string, unknown> = {};
  const reference = defaults as Record<string, unknown>;
  for (const [key, value] of Object.entries(saved)) {
    const expected = reference[key];
    if (expected === null || expected === undefined || kindOf(value) === kindOf(expected)) kept[key] = value;
  }
  return kept as Partial<T>;
}

/**
 * Un objet à la forme fixe (génome, boîte à outils, vecteur 6D…) relu champ par champ contre sa valeur de départ :
 * un champ absent ou d'un autre genre reprend la valeur de départ, à tous les niveaux (`keepSameShape` ne regarde que le
 * premier). Les objets imbriqués sont réparés de même ; les listes et les valeurs simples ne sont comparées que par genre.
 * Les champs que la valeur de départ ne connaît pas sont gardés (une autre version peut en ajouter). `saved` qui n'est pas un
 * objet rend la valeur de départ.
 */
export function repairToTemplate<T extends object>(saved: unknown, template: T): T {
  if (!isRecord(saved)) return template;
  const reference = template as Record<string, unknown>;
  const repaired: Record<string, unknown> = { ...saved };
  for (const [key, expected] of Object.entries(reference)) {
    if (expected === null || expected === undefined) continue;
    const value = saved[key];
    if (isRecord(expected)) repaired[key] = repairToTemplate(value, expected);
    else if (kindOf(value) !== kindOf(expected)) repaired[key] = expected;
  }
  return repaired as T;
}

/**
 * Les éléments d'une liste d'objets qui portent leur identifiant (`idKey`, du genre `kind`) : `null`, un nombre, un texte ou
 * un objet vide dans la liste faisaient planter les écrans qui la parcourent. Une valeur qui n'est pas une liste rend `fallback`.
 */
export function keepRecordsWithId<T>(list: unknown, idKey: string, fallback: T[], kind: 'string' | 'number' = 'string'): T[] {
  if (!Array.isArray(list)) return fallback;
  return list.filter((item): item is T => isRecord(item) && typeof item[idKey] === kind);
}
