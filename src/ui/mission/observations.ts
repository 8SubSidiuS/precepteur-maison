export function compterMots(texte: string): number {
  return texte.match(/\S+/gu)?.length ?? 0;
}

/**
 * Compte les changements lexicaux indépendamment de l’ordre et en conservant les répétitions.
 * Un mot retiré et un mot ajouté peuvent former un remplacement, d’où le maximum des deux comptes.
 */
export function compterMotsModifies(proposition: string, reponse: string): number {
  const mots = (texte: string) => texte.normalize('NFC').toLocaleLowerCase('fr').match(/\S+/gu) ?? [];
  const occurrences = new Map<string, number>();
  let retires = 0;
  let ajoutes = 0;

  for (const mot of mots(proposition)) {
    occurrences.set(mot, (occurrences.get(mot) ?? 0) + 1);
    retires++;
  }
  for (const mot of mots(reponse)) {
    const restant = occurrences.get(mot) ?? 0;
    if (restant > 0) {
      occurrences.set(mot, restant - 1);
      retires--;
    } else {
      ajoutes++;
    }
  }
  return Math.max(retires, ajoutes);
}
