/**
 * Utilitaires de texte du Hors-Piste (fonctions pures, testées).
 * Les moteurs `critical-ai` et `studio-director` contiennent des contenus rédigés pour un profil
 * précis (prénom en dur, accords au féminin, « mon père »…). On les adapte ici, à l’affichage,
 * sans toucher aux moteurs.
 */

import { de, que } from '@/ui/text';

export interface ContexteTexte {
  childName: string;
  /** Surnom du parent (« Papa », « Maman »…) ; vide si non renseigné. */
  parentNickname: string;
}

/** Formulations au féminin (ou trop datées) remplacées par des tournures neutres. */
const NEUTRALISATIONS: Array<[RegExp, string]> = [
  [/Je suis sûre/g, 'Je parie'],
  [/pour être sûre que/g, 'pour être sûr que'],
  [/comme commandante de bord/g, 'aux commandes'],
  [/Le vrai plaisir de créatrice, c’est quand/g, 'Le vrai plaisir, quand on invente un jeu, c’est quand'],
  [/validé par la Directrice/g, 'validé par toi'],
  [/professeur de 6e/g, 'prof'],
  [/ton cours de 6e/g, 'ton cours'],
  [/ 6e\b/g, ''],
  [/réflexe de grimpeuse/g, 'réflexe de grimpe'],
  [/Repérer toute seule/g, 'Repérer par toi-même'],
  [/ tes sauts d’intuition en arborescence/g, ' tes sauts d’intuition'],
  // L'enfant n'est pas forcément une fille : « c'est toi qui valides », pas « la Juge Suprême ».
  [/c’est toi la Juge Suprême qui valide ou rejette/g, 'c’est toi qui valides ou rejettes'],
  // Le bandeau du faux fabriqué est dessiné en ambre (jamais de rouge dans l'interface) : la consigne le dit aussi.
  [/bandeau rouge/g, 'bandeau orange'],
  // Un chiffre sans source n'a pas sa place dans un dossier qui apprend à se méfier des chiffres sans source.
  [/Piège cognitif\s*:\s*80\s*%\s*des adultes additionnent/g, 'Piège classique : on additionne souvent'],
];

/** Remplace le prénom codé en dur, les parents « père » et les formulations genrées. */
export function personnaliser(text: string, contexte: ContexteTexte): string {
  const { childName, parentNickname } = contexte;
  const parent = parentNickname.trim();
  let result = text;
  for (const [pattern, replacement] of NEUTRALISATIONS) {
    result = result.replace(pattern, replacement);
  }
  const prenom = childName.trim();
  result = result
    .replace(/\bton père\b/g, parent || 'ta famille')
    .replace(/\bmon père\b/g, parent || 'quelqu’un de ma famille');
  if (prenom) {
    // « d’EleveModele » → « d’Inès » / « de Karim » (élision selon le prénom réel).
    result = result
      .replace(/\b(?:d[’']|de )EleveModele\b/g, de(prenom))
      .replace(/\b(?:qu[’']|que )EleveModele\b/g, que(prenom));
  }
  return result.replace(/\bEleveModele\b/g, prenom || 'toi');
}

/** Retire les pictogrammes (aucun emoji dans l’interface de l’enfant, à aucun âge : K4) et nettoie les espaces laissés. */
export function sansEmoji(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.])/g, '$1')
    .trim();
}

/** « Tamis A (Intuition…) : Ton idée… » devient « Ton idée… » (le jargon reste côté parents). */
export function sansEtiquette(text: string): string {
  const match = text.match(/^[^:]{0,80}Tamis [AB][^:]*:\s*(.+)$/su);
  return match ? match[1].trim() : text;
}

/** Première lettre en majuscule (les phrases du moteur sont parfois coupées après « : »). */
export function majuscule(text: string): string {
  return text.length === 0 ? text : text[0].toLocaleUpperCase('fr-FR') + text.slice(1);
}

/** Retire un préfixe jusqu’au premier « : » (ex. « À vue de nez (…) : la suite »). */
export function apresDeuxPoints(text: string): string {
  const index = text.indexOf(':');
  return index === -1 ? text : text.slice(index + 1).trim();
}

/** Coupe une réponse numérotée « 1. … 2. … » en intro + points. */
export function decouperPoints(reply: string): { intro: string; points: string[] } {
  const parts = reply.split(/\s(?=\d\.\s)/u);
  const intro = parts[0] && !/^\d\.\s/.test(parts[0]) ? parts.shift()! : '';
  return {
    intro,
    points: parts.map((p) => p.replace(/^\d\.\s*/, '').trim()).filter(Boolean),
  };
}

/** « « Je dis… » (suite) » : retire les guillemets français externes. */
export function sansGuillemets(text: string): string {
  return text.replace(/^[«\s]+/u, '').replace(/[»\s]+$/u, '').trim();
}

export interface MorceauBluff {
  texte: string;
  estBluff: boolean;
}

/**
 * Découpe un texte en 2 à `max` morceaux cliquables, dont exactement un contient le bluff.
 * On coupe aux ponctuations (en protégeant « av. J.-C. »), puis on fusionne les petits morceaux.
 */
export function decouperEnMorceaux(text: string, bluff: string, max = 4): MorceauBluff[] {
  const protege = text.replace(/av\. J\.-C\./g, 'av. J.-C.');
  let pieces = protege
    .split(/(?<=[.!?,;:»]) +/u)
    .map((p) => p.trim())
    .filter(Boolean);

  const contientBluff = (piece: string) => piece.toLocaleLowerCase('fr-FR').includes(bluff.toLocaleLowerCase('fr-FR'));
  const mots = (piece: string) => piece.split(/\s+/).length;

  // 1) Un morceau trop court est rattaché à son voisin.
  const fusionnes: string[] = [];
  for (const piece of pieces) {
    const precedent = fusionnes[fusionnes.length - 1];
    if (precedent !== undefined && (mots(piece) < 3 || mots(precedent) < 3)) {
      fusionnes[fusionnes.length - 1] = `${precedent} ${piece}`;
    } else {
      fusionnes.push(piece);
    }
  }
  pieces = fusionnes;

  // 2) Trop de morceaux : on fusionne la paire voisine la plus courte.
  while (pieces.length > max) {
    let meilleur = 0;
    let longueur = Number.POSITIVE_INFINITY;
    for (let i = 0; i < pieces.length - 1; i += 1) {
      const total = mots(pieces[i]) + mots(pieces[i + 1]);
      if (total < longueur) {
        longueur = total;
        meilleur = i;
      }
    }
    pieces.splice(meilleur, 2, `${pieces[meilleur]} ${pieces[meilleur + 1]}`);
  }

  if (pieces.filter(contientBluff).length === 1 && pieces.length >= 2) {
    return pieces.map((texte) => ({ texte, estBluff: contientBluff(texte) }));
  }

  // Repli : avant / bluff / après.
  const index = text.toLocaleLowerCase('fr-FR').indexOf(bluff.toLocaleLowerCase('fr-FR'));
  if (index === -1) return [{ texte: text, estBluff: true }];
  const avant = text.slice(0, index).trim();
  const apres = text.slice(index + bluff.length).trim();
  return [avant, text.slice(index, index + bluff.length), apres]
    .filter(Boolean)
    .map((texte, i, all) => ({
      texte,
      estBluff: all.length === 3 ? i === 1 : texte.toLocaleLowerCase('fr-FR').includes(bluff.toLocaleLowerCase('fr-FR')),
    }));
}

/** Nombre de mots d’un texte (pour l’affichage progressif). */
export function compterMots(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Formate un nombre à la française (142,5) en retirant les zéros inutiles. */
export function nombreFr(value: number): string {
  return value.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
}

export interface BriefLu {
  brief: string;
  contraintes: string[];
  cliche: string | null;
}

/** Sépare le brief écrit par l’enfant de ses décisions et de la note « trop cliché » (carte postale). */
export function lireBrief(directorBriefFr: string): BriefLu {
  let reste = directorBriefFr.trim();
  let contraintes: string[] = [];
  let cliche: string | null = null;

  const constraintes = reste.match(/\s*\[Contraintes\s*:\s*([^\]]*)\]\s*$/u);
  if (constraintes) {
    contraintes = constraintes[1].split('•').map((c) => c.trim()).filter(Boolean);
    reste = reste.slice(0, constraintes.index).trim();
  }
  const note = reste.match(/\s*\[Trop cliché\s*:\s*([^\]]*)\]\s*$/u);
  if (note) {
    cliche = note[1].trim() || null;
    reste = reste.slice(0, note.index).trim();
  }
  return { brief: reste, contraintes, cliche };
}

/** Assemble le brief enregistré : texte, puis note éventuelle, puis décisions (toujours en dernier). */
export function assemblerBrief(brief: string, cliche: string, contraintes: string[]): string {
  const base = brief.trim();
  const note = cliche.trim() ? ` [Trop cliché : ${cliche.trim().replace(/[\[\]]/g, '')}]` : '';
  const liste = contraintes.length > 0 ? ` [Contraintes : ${contraintes.join(' • ')}]` : '';
  return `${base}${note}${liste}`;
}

/** Retire l’étiquette « [FAUX CONTRÔLÉ …] » du texte d’un faux fabriqué : ici, l’info doit paraître vraie. */
export function texteDuFaux(brut: string): string {
  return sansGuillemets(brut.replace(/^[^\[]*\[[^\]]*\]\s*:\s*/u, ''));
}
