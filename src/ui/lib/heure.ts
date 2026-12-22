/**
 * L'heure à la française, partout pareille : « 18 h 32 », « 8 h 05 » (jamais « 18:32 » ni « 18h32 »).
 * Les espaces sont insécables : l'heure ne se coupe pas en fin de ligne (« 18 / h 32 »), comme le « % » des pourcentages.
 * Fonctions pures, sans React.
 */

/** « 18 h 32 » pour une date, à l'heure locale de l'appareil. */
export function formatClock(date: Date): string {
  return `${date.getHours()} h ${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * Réécrit les heures collées d'un texte déjà composé (un texte de moteur : « Jeudi 18h45 », « 02h00 ») en « 18 h 45 ».
 * Le zéro devant l'heure tombe (« 02h00 » devient « 2 h 00 »). Une heure invalide (« 25h70 ») ou un nombre suivi de « h »
 * sans minutes (« 48h » de repos) reste tel quel.
 */
export function frenchClockText(text: string): string {
  return text.replace(/(?<![\d:.,])([01]?\d|2[0-3])h([0-5]\d)(?!\d)/gu, (_match, hour: string, minutes: string) => {
    return `${Number(hour)} h ${minutes}`;
  });
}
