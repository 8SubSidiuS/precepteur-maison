/**
 * Textes lus à voix haute : les transformations que l'interface applique à un contenu AVANT de le lire
 * (retirer les émojis décoratifs, couper un préfixe technique, mettre une majuscule, assembler un gabarit de phrase…).
 *
 * Module PUR (aucun React, aucun navigateur) et partagé : l'interface s'en sert pour lire, et l'extracteur des voix
 * enregistrées (`scripts/audio/extraire.mjs`) l'exécute sur les catalogues pour lister exactement ce qui sera prononcé.
 * Toute règle de ce genre vit ici, jamais recopiée dans un script : sinon la phrase enregistrée ne correspondrait plus
 * à la phrase lue.
 *
 * ⚠ Pas d'énumération TypeScript, de classe à propriétés de paramètre, ni d'import avec alias en dehors de `@/` :
 * Node doit pouvoir charger ce fichier tel quel (voir `scripts/audio/ts-loader.mjs`).
 */

import { stripDecor } from '@/ui/lecons/text';

/** Première lettre en majuscule. */
export function capitalizeFirst(text: string): string {
  return text.length > 0 ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/**
 * Le cœur de l'explication d'une affirmation « Vrai ou piège », sans son « Exact ! » ou « Piège ! » d'introduction
 * (le retour de la leçon dit déjà ce qu'il en était).
 */
export function explanationCore(explanation: string): string {
  const core = stripDecor(explanation).replace(/^(?:Exact(?:ement)?\s*[!:]\s*|Piège[^!]{0,40}!\s*)/iu, '');
  return capitalizeFirst(core);
}

/**
 * Assemble des morceaux à lire d'une traite (« Presque ! » + un indice) : chacun finit par une ponctuation, sinon la voix
 * enchaîne « Coup de pouce C'est une seule lettre » sans pause. Les morceaux vides sont ignorés.
 */
export function spokenJoin(...parts: Array<string | null | undefined>): string {
  return parts
    .map((part) => (part ?? '').trim())
    .filter((part) => part.length > 0)
    .map((part) => (/[.!?…:]$/.test(part) ? part : `${part}.`))
    .join(' ');
}

/**
 * La table de `n` dite à voix haute : « 3 fois 1, 3. 3 fois 2, 6. … ». Une phrase par ligne, chacune avec son point,
 * pour que la voix enregistrée dise chaque ligne d'un fichier à part (les tables de 1 à 12 sont enregistrées).
 */
export function spokenTable(n: number, rows: ReadonlyArray<{ factor: number; product: number }>): string {
  return rows.map((row) => `${n} fois ${row.factor}, ${row.product}.`).join(' ');
}

/** Donne une question complète à la voix quand la Potence affiche seulement une opération. */
export function spokenDivisionQuestion(question: string): string {
  const operation = /^([\d,\p{Zs}]+) ([×−]) ([\d,\p{Zs}]+) = \?$/u.exec(question);
  if (!operation) return question;
  const [, gauche, signe, droite] = operation;
  return `Combien font ${gauche} ${signe === '×' ? 'fois' : 'moins'} ${droite} ?`;
}

/** Le guide de l'outil lit le titre avant la consigne, avec une pause. */
export function spokenStepGuide(title: string, text: string): string {
  return `${title}. ${text}`;
}
