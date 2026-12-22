/**
 * [TOME 1 & TOME 7] Moteur Ergonomique Clavier AZERTY Windows ("Co-Pilote AZERTY")
 * - Traduction directe de la rangée supérieure AZERTY (& é " ' ( - è _ ç à) en chiffres (1..0) sans maintenir Maj.
 * - Double-Espace -> Point + Espace + Majuscule auto (Tome 1 Compétence 1.3).
 * - Carte topologique de voisinage AZERTY (incluant la rangée supérieure accentuée et la ponctuation) pour distinguer (Tome 7 Pilier 1) :
 *   1) Une faute de frappe motrice sur touche voisine (ex: 'r' au lieu de 't', corrigée en < 650ms)
 *   2) Un effacement sémantique anxieux (rafale de Backspace > 15 caractères).
 * - Calcul des ancres tactiles 'F' (index gauche) et 'J' (index droit) pour le Clavier-Radar à l'écran.
 */

export const AZERTY_TOP_ROW_TO_DIGIT: Record<string, string> = {
  '&': '1',
  'é': '2',
  '"': '3',
  "'": '4',
  '(': '5',
  '-': '6',
  'è': '7',
  '_': '8',
  'ç': '9',
  'à': '0',
};

/**
 * Les rangées d'un clavier AZERTY français (ISO), avec le décalage de la première touche en largeurs de touche : chaque rangée est décalée de la précédente
 * (le « a » est à cheval sur « & » et « é », le « q » un peu plus loin à droite, le « w » un peu plus à gauche).
 */
const AZERTY_ROWS: ReadonlyArray<{ offset: number; keys: readonly string[] }> = [
  { offset: 1, keys: ['&', 'é', '"', "'", '(', '-', 'è', '_', 'ç', 'à', ')', '='] },
  { offset: 1.5, keys: ['a', 'z', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p', '^', '$'] },
  { offset: 1.75, keys: ['q', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm', 'ù', '*'] },
  { offset: 1.25, keys: ['<', 'w', 'x', 'c', 'v', 'b', 'n', ',', ';', ':', '!'] },
];

/**
 * La carte des touches physiquement adjacentes, calculée d'après la géométrie du clavier et non écrite touche par touche (« l » avait « i » et « ù » pour voisines, alors que
 * « i » est deux touches plus loin et « ù » à une touche de « m ») : deux touches sont voisines quand elles se touchent sur une rangée, ou quand elles se recouvrent d'au moins
 * un quart de touche sur deux rangées qui se suivent. Un chiffre est la touche du symbole d'à côté (« 1 » et « & » ne font qu'une), avec les chiffres des touches voisines.
 */
function buildAzertyNeighborMap(): Record<string, string[]> {
  const placed = AZERTY_ROWS.flatMap((row, r) => row.keys.map((key, i) => ({ key, row: r, start: row.offset + i })));
  const geometric = new Map<string, Set<string>>(placed.map((p) => [p.key, new Set<string>()]));
  for (const a of placed) {
    for (const b of placed) {
      if (a === b) continue;
      const sameRow = a.row === b.row && Math.abs(a.start - b.start) === 1;
      const nextRow = Math.abs(a.row - b.row) === 1 && Math.min(a.start, b.start) + 1 - Math.max(a.start, b.start) >= 0.25;
      if (sameRow || nextRow) geometric.get(a.key)?.add(b.key);
    }
  }
  const digitOf = AZERTY_TOP_ROW_TO_DIGIT;
  const map: Record<string, string[]> = {};
  for (const [key, near] of geometric) {
    const list = new Set(near);
    if (key in digitOf) {
      list.add(digitOf[key]);
      for (const other of near) if (other in digitOf) list.add(digitOf[other]);
    }
    map[key] = [...list];
  }
  for (const [symbol, digit] of Object.entries(digitOf)) {
    const list = new Set<string>([symbol]);
    for (const other of geometric.get(symbol) ?? []) list.add(other in digitOf ? digitOf[other] : other);
    list.delete(digit);
    map[digit] = [...list];
  }
  // La relation va dans les deux sens : si « 0 » touche « ) », alors « ) » touche « 0 ».
  for (const [key, list] of Object.entries(map)) {
    for (const other of list) {
      map[other] ??= [];
      if (!map[other].includes(key)) map[other].push(key);
    }
  }
  return map;
}

// Carte complète des touches physiquement adjacentes sur un clavier AZERTY français sous Windows
export const AZERTY_NEIGHBOR_MAP: Record<string, string[]> = buildAzertyNeighborMap();

export interface AzertyRadarGuidance {
  targetKey: string;
  anchorBar: 'F' | 'J';
  hand: 'MAIN_GAUCHE' | 'MAIN_DROITE';
  directionHint: string;
}

/**
 * Traduit automatiquement un caractère de la rangée supérieure AZERTY en chiffre
 * lorsque le mode numérique/mathématique sans touche Maj est actif (Tome 1).
 */
export function translateAzertyTopRowToDigit(
  char: string,
  autoDigitsWithoutShift: boolean = true
): { translatedChar: string; wasAutoConverted: boolean } {
  if (!autoDigitsWithoutShift) {
    return { translatedChar: char, wasAutoConverted: false };
  }
  const mappedDigit = AZERTY_TOP_ROW_TO_DIGIT[char];
  if (mappedDigit !== undefined) {
    return { translatedChar: mappedDigit, wasAutoConverted: true };
  }
  return { translatedChar: char, wasAutoConverted: false };
}

/**
 * Implémente la règle ergonomique du Tome 1 (Compétence 1.3) :
 * "Double-Espace = Point + Espace (+ Majuscule automatique sur la lettre suivante)"
 * Évite à l'enfant de devoir combiner Maj + ; pour taper un point sur un clavier AZERTY.
 */
export function processAzertyDoubleSpace(
  currentText: string,
  cursorIndex: number,
  delaySinceLastSpaceMs: number
): {
  updatedText: string;
  newCursorIndex: number;
  didInsertPeriod: boolean;
} {
  if (
    delaySinceLastSpaceMs >= 0 &&
    delaySinceLastSpaceMs <= 400 &&
    cursorIndex >= 2 &&
    currentText[cursorIndex - 1] === ' ' &&
    /[\p{L}\p{N})€%°»"]/u.test(currentText[cursorIndex - 2] ?? '')
  ) {
    const beforeSpace = currentText.slice(0, cursorIndex - 1);
    const afterCursor = currentText.slice(cursorIndex);
    const updatedText = `${beforeSpace}. ${afterCursor}`;
    return {
      updatedText,
      newCursorIndex: cursorIndex + 1,
      didInsertPeriod: true,
    };
  }

  return {
    updatedText: currentText,
    newCursorIndex: cursorIndex,
    didInsertPeriod: false,
  };
}

/**
 * Détermine si une correction rapide (Backspace suivi d'une nouvelle lettre)
 * est une simple erreur motrice de voisinage AZERTY (fatigue des doigts, ex. post-escalade)
 * et non une erreur d'orthographe ou d'incompréhension (Tome 7 Pilier 1).
 */
export function isAzertyNeighborMotorTypo(
  deletedChar: string,
  replacementChar: string,
  correctionDelayMs: number
): boolean {
  if (correctionDelayMs > 650) return false;
  const a = deletedChar.toLowerCase();
  const b = replacementChar.toLowerCase();
  if (!a || !b || a === b) return false;
  return Boolean(
    AZERTY_NEIGHBOR_MAP[a]?.includes(b) || AZERTY_NEIGHBOR_MAP[b]?.includes(a)
  );
}

/**
 * Calcule le guidage visuel du "Clavier-Radar" par rapport aux barrettes tactiles F et J
 * afin que l'enfant ne baisse pas les yeux sur son clavier et ne perde pas sa ligne à l'écran.
 */
export function getKeyboardRadarGuidance(targetChar: string): AzertyRadarGuidance {
  if (targetChar === ' ') {
    return {
      targetKey: 'ESPACE',
      anchorBar: 'F',
      hand: 'MAIN_GAUCHE',
      directionHint: 'C’est la grande barre tout en bas, sous tes pouces.',
    };
  }
  if (targetChar === ',') {
    return {
      targetKey: ',',
      anchorBar: 'J',
      hand: 'MAIN_DROITE',
      directionHint: 'En bas à droite de ton repère J, juste à droite du N.',
    };
  }
  if (targetChar === '.') {
    return {
      targetKey: '.',
      anchorBar: 'J',
      hand: 'MAIN_DROITE',
      directionHint: 'Astuce : tape deux fois sur la barre Espace pour faire un point sans Maj !',
    };
  }

  const lower = targetChar.toLowerCase();
  const leftHandKeys = new Set([
    '&',
    '1',
    'é',
    '2',
    '"',
    '3',
    "'",
    '4',
    '(',
    '5',
    'a',
    'z',
    'e',
    'r',
    't',
    'q',
    's',
    'd',
    'f',
    'g',
    'w',
    'x',
    'c',
    'v',
    'b',
  ]);

  if (leftHandKeys.has(lower)) {
    const hints: Record<string, string> = {
      '&': 'Rangée tout en haut, à gauche, avec le petit doigt gauche.',
      '1': 'Rangée tout en haut, à gauche. La touche & écrit 1 sans Maj.',
      'é': 'Rangée tout en haut, au-dessus du Z, avec l’annulaire gauche.',
      '2': 'Rangée tout en haut, au-dessus du Z. La touche é écrit 2 sans Maj.',
      '"': 'Rangée tout en haut, au-dessus du E, avec le majeur gauche.',
      '3': 'Rangée tout en haut, au-dessus du E. La touche " écrit 3 sans Maj.',
      "'": 'Rangée tout en haut, au-dessus du R, avec l’index gauche.',
      '4': "Rangée tout en haut, au-dessus du R. La touche ' écrit 4 sans Maj.",
      '(': 'Rangée tout en haut, au-dessus du T, avec l’index gauche.',
      '5': 'Rangée tout en haut, au-dessus du T. La touche ( écrit 5 sans Maj.',
      f: 'Pile sous ton index gauche (petite barrette en relief F)',
      d: 'Juste à gauche de ton repère F (majeur gauche)',
      g: 'Juste à droite de ton repère F (index gauche)',
      r: 'Un cran au-dessus de ton repère F',
      t: 'En haut à droite de ton repère F',
      e: 'Au-dessus de la touche D (majeur gauche)',
      v: 'Juste en dessous de ton repère F',
      c: 'En bas à gauche de ton repère F',
    };
    return {
      targetKey: lower.toUpperCase(),
      anchorBar: 'F',
      hand: 'MAIN_GAUCHE',
      directionHint: hints[lower] ?? 'Côté gauche autour de ton repère tactile F',
    };
  }

  const rightHints: Record<string, string> = {
    '-': 'Rangée tout en haut, au-dessus du Y, avec l’index droit.',
    '6': 'Rangée tout en haut, au-dessus du Y. La touche - écrit 6 sans Maj.',
    'è': 'Rangée tout en haut, au-dessus du U, avec l’index droit.',
    '7': 'Rangée tout en haut, au-dessus du U. La touche è écrit 7 sans Maj.',
    '_': 'Rangée tout en haut, au-dessus du I, avec le majeur droit.',
    '8': 'Rangée tout en haut, au-dessus du I. La touche _ écrit 8 sans Maj.',
    'ç': 'Rangée tout en haut, au-dessus du O, avec l’annulaire droit.',
    '9': 'Rangée tout en haut, au-dessus du O. La touche ç écrit 9 sans Maj.',
    'à': 'Rangée tout en haut, au-dessus du P, avec le petit doigt droit.',
    '0': 'Rangée tout en haut, au-dessus du P. La touche à écrit 0 sans Maj.',
    j: 'Pile sous ton index droit (petite barrette en relief J)',
    h: 'Juste à gauche de ton repère J (index droit)',
    k: 'Juste à droite de ton repère J (majeur droit)',
    u: 'Un cran au-dessus de ton repère J',
    y: 'En haut à gauche de ton repère J',
    i: 'Au-dessus de la touche K (majeur droit)',
    n: 'En bas à gauche de ton repère J',
    m: 'À droite de la rangée du milieu (petit doigt droit)',
  };

  return {
    targetKey: lower.toUpperCase(),
    anchorBar: 'J',
    hand: 'MAIN_DROITE',
    directionHint: rightHints[lower] ?? 'Côté droit autour de ton repère tactile J',
  };
}
