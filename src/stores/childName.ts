/**
 * Prénom d'un enfant, tel qu'il est gardé : une ligne de 24 caractères au plus (en unités UTF-16, la mesure du
 * format de sauvegarde), sans caractère invisible ni de contrôle. Un prénom copié d'une page web ou de Pronote
 * porte souvent une espace de largeur nulle ou une marque de sens d'écriture (caractères « de format »), un
 * emoji en séquence un liant de largeur nulle : ils ne se voient pas, mais le format de sauvegarde les refuse
 * (`backupFormat.ts`, `parseProfileBackup`), et le profil ne pouvait alors plus jamais être sauvegardé, sans
 * un mot. Même nettoyage que le serveur pour la liste famille (`cleanMemberName`, `server/sync/family.ts`).
 */

export const CHILD_NAME_MAX_LENGTH = 24;

export function cleanChildName(raw: string): string {
  const cleaned = raw.replace(/\p{Cf}/gu, '').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim();
  let name = '';
  // Par caractère entier : jamais une paire de substitution coupée en deux.
  for (const char of cleaned) {
    if (name.length + char.length > CHILD_NAME_MAX_LENGTH) break;
    name += char;
  }
  return name.trim();
}
