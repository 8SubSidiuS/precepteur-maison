/**
 * [JALON 3 — TOME 1 §2.4 & TOME 6] Moteur des 3 Gabarits Scolaires Compensatoires de 6e
 * 1. Pose d'Opérations en Colonnes Assistée (Grille Anti-Décalage, virgule fixe, curseur Droite -> Gauche, Boîtes à retenues barrables).
 * 2. Entonnoir de Résolution à 3 Étages & Tableau de Conversion / Proportionnalité Interactif (km..mm avec complétion de zéros en 1 clic).
 * 3. Trousse de Géométrie Magnétique (« Zéro Double Tâche Manuelle » : aimantation sommets, Équerre Clic-Verrou sur rail + angle droit codé, Compas/Rapporteur à saisie directe).
 */

export type ColumnPlaceId =
  | 'MILLIERS'
  | 'CENTAINES'
  | 'DIZAINES'
  | 'UNITES'
  | 'VIRGULE'
  | 'DIXIEMES'
  | 'CENTIEMES';

export const COLUMN_PLACES_ORDER: ColumnPlaceId[] = [
  'MILLIERS',
  'CENTAINES',
  'DIZAINES',
  'UNITES',
  'VIRGULE',
  'DIXIEMES',
  'CENTIEMES',
];

export const COLUMN_PLACE_LABELS: Record<ColumnPlaceId, { short: string; full: string }> = {
  MILLIERS: { short: 'M', full: 'Milliers' },
  CENTAINES: { short: 'C', full: 'Centaines' },
  DIZAINES: { short: 'D', full: 'Dizaines' },
  UNITES: { short: 'U', full: 'Unités' },
  VIRGULE: { short: ',', full: 'Virgule fixe' },
  DIXIEMES: { short: 'd', full: 'Dixièmes (1/10)' },
  CENTIEMES: { short: 'c', full: 'Centièmes (1/100)' },
};

export type OperationType6e = 'ADDITION' | 'SOUSTRACTION' | 'MULTIPLICATION';

export interface CarryBoxState {
  columnId: ColumnPlaceId;
  value: string;
  isCrossedOut: boolean;
}

export interface ColumnarOperationPreset {
  id: string;
  title: string;
  contextHint: string;
  operatorSymbol: '+' | '-' | '×';
  operationType: OperationType6e;
  operandA: string;
  operandB: string;
  expectedResult: string;
  expectedCarries: Partial<Record<ColumnPlaceId, string>>;
}

export interface ColumnarGridModel {
  presetId: string;
  title: string;
  operatorSymbol: '+' | '-' | '×';
  operationType: OperationType6e;
  rowACells: Record<ColumnPlaceId, string>;
  rowBCells: Record<ColumnPlaceId, string>;
  expectedResultCells: Record<ColumnPlaceId, string>;
  editableColumnsRightToLeft: ColumnPlaceId[];
}

export const PRESET_6E_COLUMNAR_OPERATIONS: ColumnarOperationPreset[] = [
  {
    id: 'op-ferry-pont-146-35',
    title: 'Pont Garage du Ferry : 146,00 − 3,50',
    contextHint:
      'Longueur utile du Pont Garage (146 m moins les 3,5 m de la rampe de sécurité). Alignement automatique sur la virgule !',
    operatorSymbol: '-',
    operationType: 'SOUSTRACTION',
    operandA: '146,00',
    operandB: '3,50',
    expectedResult: '142,50',
    expectedCarries: { UNITES: '1' },
  },
  {
    id: 'op-escalade-cordes-1845-680',
    title: 'Équipement d’Escalade : 18,45 + 6,80',
    contextHint:
      'Masse totale des dégaines et de la corde sèche. Addition décimale posée de droite à gauche avec retenues.',
    operatorSymbol: '+',
    operationType: 'ADDITION',
    operandA: '18,45',
    operandB: '6,80',
    expectedResult: '25,25',
    expectedCarries: { UNITES: '1', DIZAINES: '1' },
  },
  {
    id: 'op-ferry-voitures-375-8',
    title: 'Convoi de 8 Voitures : 3,75 × 8',
    contextHint:
      'Longueur occupée par 8 voitures de 3,75 m chacune. Pose la multiplication de droite à gauche et barre tes retenues au fur et à mesure !',
    operatorSymbol: '×',
    operationType: 'MULTIPLICATION',
    operandA: '3,75',
    operandB: '8',
    expectedResult: '30,00',
    expectedCarries: { DIXIEMES: '4', UNITES: '6' },
  },
];

/**
 * Assainit un opérande décimal 6e en gérant les virgules/points multiples ("12,5,3" -> "12,53"),
 * les virgules isolées ("," -> "0") et les décimaux sans zéro initial (",5" -> "0,5").
 */
export function sanitizeDecimalOperand6e(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(/\./g, ',').replace(/[^\d,]/g, '');
  if (!cleaned || !/\d/.test(cleaned)) {
    return '0';
  }
  const parts = cleaned.split(',');
  const intRaw = parts[0] ?? '';
  const decRaw = parts.slice(1).join('').slice(0, 2);
  const intNormalized = (intRaw.replace(/^0+(?=\d)/, '') || '0').slice(0, 4);
  if (parts.length > 1 && decRaw.length > 0) {
    return `${intNormalized},${decRaw}`;
  }
  return intNormalized;
}

/**
 * Décompose un nombre décimal (ex: "146,50" ou "3.75") dans les colonnes fixes de la grille anti-décalage.
 */
export function decomposeNumberIntoColumnPlaces(
  rawNumber: string,
  padDecimalsToTwo: boolean = false
): Record<ColumnPlaceId, string> {
  const cells: Record<ColumnPlaceId, string> = {
    MILLIERS: '',
    CENTAINES: '',
    DIZAINES: '',
    UNITES: '',
    VIRGULE: '',
    DIXIEMES: '',
    CENTIEMES: '',
  };

  const normalized = rawNumber.trim().replace(/\s+/g, '').replace(/\./g, ',');
  if (!normalized || !/\d/.test(normalized)) return cells;

  const parts = normalized.split(',');
  const hasComma = parts.length > 1;
  const intPartRaw = parts[0] ?? '';
  const decPartRaw = parts.slice(1).join('');
  let intDigits = intPartRaw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  let decDigits = decPartRaw.replace(/\D/g, '').slice(0, 2);

  if (intDigits === '' && decDigits.length > 0) {
    intDigits = '0';
  }

  if (padDecimalsToTwo) {
    decDigits = decDigits.padEnd(2, '0').slice(0, 2);
  }

  // Remplissage de la partie entière de droite à gauche (UNITES -> DIZAINES -> CENTAINES -> MILLIERS)
  const intPlacesRightToLeft: ColumnPlaceId[] = ['UNITES', 'DIZAINES', 'CENTAINES', 'MILLIERS'];
  for (let i = 0; i < intDigits.length && i < intPlacesRightToLeft.length; i++) {
    const digit = intDigits[intDigits.length - 1 - i];
    cells[intPlacesRightToLeft[i]] = digit;
  }

  if (hasComma || decDigits.length > 0) {
    cells.VIRGULE = ',';
    if (decDigits.length >= 1) cells.DIXIEMES = decDigits[0];
    if (decDigits.length >= 2) cells.CENTIEMES = decDigits[1];
  }

  return cells;
}

/**
 * Construit le modèle complet de la grille d'opération posée (alignée sur la virgule fixe).
 */
export function buildColumnarOperationGrid(preset: ColumnarOperationPreset): ColumnarGridModel {
  const hasDecimals =
    preset.operandA.includes(',') ||
    preset.operandA.includes('.') ||
    preset.operandB.includes(',') ||
    preset.operandB.includes('.') ||
    preset.expectedResult.includes(',') ||
    preset.expectedResult.includes('.');

  const rowACells = decomposeNumberIntoColumnPlaces(
    preset.operandA,
    hasDecimals && preset.operationType !== 'MULTIPLICATION'
  );
  const rowBCells = decomposeNumberIntoColumnPlaces(
    preset.operandB,
    hasDecimals && preset.operationType !== 'MULTIPLICATION'
  );
  const expectedResultCells = decomposeNumberIntoColumnPlaces(
    preset.expectedResult,
    hasDecimals && preset.operationType !== 'MULTIPLICATION'
  );

  // Colonnes éditables dans l'ordre du calcul posé : de DROITE à GAUCHE !
  const allDigitColumnsRightToLeft: ColumnPlaceId[] = [
    'CENTIEMES',
    'DIXIEMES',
    'UNITES',
    'DIZAINES',
    'CENTAINES',
    'MILLIERS',
  ];

  const editableColumnsRightToLeft = allDigitColumnsRightToLeft.filter(
    (col) => expectedResultCells[col] !== ''
  );

  return {
    presetId: preset.id,
    title: preset.title,
    operatorSymbol: preset.operatorSymbol,
    operationType: preset.operationType,
    rowACells,
    rowBCells,
    expectedResultCells,
    editableColumnsRightToLeft,
  };
}

/**
 * Règle clinique Tome 1 (Compétence 4.1) :
 * Déplacement automatique du curseur de DROITE à GAUCHE (sens du calcul posé, inverse du sens de l'écriture !).
 */
export function getNextRightToLeftColumn(
  currentColumn: ColumnPlaceId,
  editableColumnsRightToLeft: ColumnPlaceId[]
): ColumnPlaceId | null {
  const currentIndex = editableColumnsRightToLeft.indexOf(currentColumn);
  if (currentIndex === -1) {
    return editableColumnsRightToLeft[0] ?? null;
  }
  if (currentIndex + 1 < editableColumnsRightToLeft.length) {
    return editableColumnsRightToLeft[currentIndex + 1];
  }
  return null;
}

/**
 * Permet de revenir d'un cran vers la DROITE avec `Flèche Droite` dans la grille d'opération posée.
 */
export function getPreviousLeftToRightColumn(
  currentColumn: ColumnPlaceId,
  editableColumnsRightToLeft: ColumnPlaceId[]
): ColumnPlaceId | null {
  const currentIndex = editableColumnsRightToLeft.indexOf(currentColumn);
  if (currentIndex > 0) {
    return editableColumnsRightToLeft[currentIndex - 1];
  }
  return null;
}

/**
 * Calcule dynamiquement les retenues attendues (`expectedCarries`) pour n'importe quelle opération posée (presets ou opération personnalisée).
 */
export function computeExpectedCarriesForOperation(
  operandA: string,
  operandB: string,
  operationType: OperationType6e
): Partial<Record<ColumnPlaceId, string>> {
  const safeA = sanitizeDecimalOperand6e(operandA);
  const safeB = sanitizeDecimalOperand6e(operandB);
  const hasDecimals = safeA.includes(',') || safeB.includes(',');

  const padDec = hasDecimals && operationType !== 'MULTIPLICATION';
  const cellsA = decomposeNumberIntoColumnPlaces(safeA, padDec);
  const cellsB = decomposeNumberIntoColumnPlaces(safeB, padDec);

  const digitColsRightToLeft: ColumnPlaceId[] = [
    'CENTIEMES',
    'DIXIEMES',
    'UNITES',
    'DIZAINES',
    'CENTAINES',
    'MILLIERS',
  ];

  const carries: Partial<Record<ColumnPlaceId, string>> = {};

  if (operationType === 'ADDITION') {
    let carry = 0;
    for (let i = 0; i < digitColsRightToLeft.length - 1; i++) {
      const col = digitColsRightToLeft[i];
      const nextCol = digitColsRightToLeft[i + 1];
      const hasAnyValue =
        cellsA[col] !== '' || cellsB[col] !== '' || carry > 0;
      if (!hasAnyValue) continue;
      const dA = Number(cellsA[col] || '0');
      const dB = Number(cellsB[col] || '0');
      const sum = dA + dB + carry;
      carry = Math.floor(sum / 10);
      if (carry > 0) {
        carries[nextCol] = String(carry);
      }
    }
  } else if (operationType === 'SOUSTRACTION') {
    let highestNonEmptyIdxA = -1;
    for (let k = digitColsRightToLeft.length - 1; k >= 0; k--) {
      if (cellsA[digitColsRightToLeft[k]] !== '') {
        highestNonEmptyIdxA = k;
        break;
      }
    }
    let borrow = 0;
    for (let i = 0; i < digitColsRightToLeft.length - 1; i++) {
      if (highestNonEmptyIdxA >= 0 && i >= highestNonEmptyIdxA) break;
      const col = digitColsRightToLeft[i];
      const nextCol = digitColsRightToLeft[i + 1];
      const hasAnyValue =
        cellsA[col] !== '' || cellsB[col] !== '' || borrow > 0;
      if (!hasAnyValue) continue;
      const dA = Number(cellsA[col] || '0');
      const dB = Number(cellsB[col] || '0') + borrow;
      if (dA < dB) {
        borrow = 1;
        carries[nextCol] = '1';
      } else {
        borrow = 0;
      }
    }
  } else if (operationType === 'MULTIPLICATION') {
    const numA = parseFloat(safeA.replace(',', '.'));
    const numB = parseFloat(safeB.replace(',', '.'));
    const isASingleInt = Number.isInteger(numA) && numA >= 2 && numA <= 9;
    const isBSingleInt = Number.isInteger(numB) && numB >= 2 && numB <= 9;

    if (!isASingleInt && !isBSingleInt) {
      return {};
    }

    const rawCellsA = decomposeNumberIntoColumnPlaces(safeA, false);
    const rawCellsB = decomposeNumberIntoColumnPlaces(safeB, false);
    const occupiedA = digitColsRightToLeft.filter((c) => rawCellsA[c] !== '').length;
    const occupiedB = digitColsRightToLeft.filter((c) => rawCellsB[c] !== '').length;

    const aIsMultiplier =
      isASingleInt && (!isBSingleInt || occupiedA < occupiedB);

    const multiplicandStr = aIsMultiplier ? safeB : safeA;
    const multiplierInt = Math.round(aIsMultiplier ? numA : numB);
    if (multiplierInt <= 1) return {};

    const multCells = decomposeNumberIntoColumnPlaces(multiplicandStr, false);
    let highestMultColIdx = -1;
    for (let k = digitColsRightToLeft.length - 1; k >= 0; k--) {
      if (multCells[digitColsRightToLeft[k]] !== '') {
        highestMultColIdx = k;
        break;
      }
    }

    let carry = 0;
    for (let i = 0; i < digitColsRightToLeft.length - 1; i++) {
      if (highestMultColIdx >= 0 && i >= highestMultColIdx) break;
      const col = digitColsRightToLeft[i];
      const nextCol = digitColsRightToLeft[i + 1];
      if (multCells[col] === '' && carry === 0) continue;
      const dA = Number(multCells[col] || '0');
      const prod = dA * multiplierInt + carry;
      carry = Math.floor(prod / 10);
      if (carry > 0) {
        carries[nextCol] = String(carry);
      }
    }
  }

  return carries;
}

/**
 * Construit un preset d'opération posée personnalisé avec gestion propre des espaces, décimales et retenues.
 */
export function buildCustomColumnarOperationPreset(
  paramsOrA:
    | string
    | {
        operandA: string;
        operandB: string;
        operatorSymbol?: '+' | '-' | '×';
        operationType?: OperationType6e;
      },
  rawOperandB?: string,
  rawOperationType?: OperationType6e
): ColumnarOperationPreset {
  const inputA = typeof paramsOrA === 'string' ? paramsOrA : paramsOrA.operandA;
  const inputB = typeof paramsOrA === 'string' ? (rawOperandB ?? '0') : paramsOrA.operandB;
  const operationType: OperationType6e =
    typeof paramsOrA === 'string'
      ? (rawOperationType ?? 'SOUSTRACTION')
      : paramsOrA.operationType ??
        (paramsOrA.operatorSymbol === '+'
          ? 'ADDITION'
          : paramsOrA.operatorSymbol === '×'
            ? 'MULTIPLICATION'
            : 'SOUSTRACTION');

  let cleanA = sanitizeDecimalOperand6e(inputA);
  let cleanB = sanitizeDecimalOperand6e(inputB);
  let numA = parseFloat(cleanA.replace(',', '.')) || 0;
  let numB = parseFloat(cleanB.replace(',', '.')) || 0;

  let swappedSubtractionNotice = false;
  if (operationType === 'SOUSTRACTION' && numA < numB) {
    const tmpStr = cleanA;
    cleanA = cleanB;
    cleanB = tmpStr;
    const tmpNum = numA;
    numA = numB;
    numB = tmpNum;
    swappedSubtractionNotice = true;
  }

  let rawUnboundedRes = 0;
  let opSymbol: '+' | '-' | '×' = '-';
  if (operationType === 'ADDITION') {
    rawUnboundedRes = numA + numB;
    opSymbol = '+';
  } else if (operationType === 'SOUSTRACTION') {
    rawUnboundedRes = Math.max(0, numA - numB);
    opSymbol = '-';
  } else {
    rawUnboundedRes = numA * numB;
    opSymbol = '×';
  }

  const rawRes = Math.min(9999.99, rawUnboundedRes);
  const decLenA = (cleanA.split(',')[1] ?? '').length;
  const decLenB = (cleanB.split(',')[1] ?? '').length;
  const hasDec = cleanA.includes(',') || cleanB.includes(',');

  let formattedRes: string;
  if (!hasDec) {
    formattedRes = String(Math.round(rawRes));
  } else if (operationType === 'MULTIPLICATION') {
    const minDec = Math.min(2, Math.max(decLenA, decLenB));
    const maxDec = Math.min(2, decLenA + decLenB);
    const fixedMax = rawRes.toFixed(maxDec);
    const trimmed = fixedMax.replace(/0+$/, '');
    const actualDecLen = (trimmed.split('.')[1] ?? '').length;
    formattedRes = rawRes.toFixed(Math.max(minDec, actualDecLen)).replace('.', ',');
  } else {
    const targetDec = Math.max(decLenA, decLenB, 1);
    formattedRes = rawRes.toFixed(Math.min(2, targetDec)).replace('.', ',');
  }

  const contextHint =
    rawUnboundedRes > 9999.99
      ? '⚠️ La grille 6e comporte 4 colonnes entières (jusqu’aux Milliers = 9 999,99) : résultat plafonné à 9 999,99.'
      : swappedSubtractionNotice
        ? '💡 En 6e, on pose toujours le plus grand nombre en haut pour soustraire : nous avons inversé l’ordre pour toi !'
        : 'Pose personnalisée alignée automatiquement sur la virgule fixe. Ton curseur avance de droite à gauche !';

  return {
    id: 'custom-op-6e',
    title: `Opération Personnalisée : ${cleanA} ${opSymbol} ${cleanB}`,
    contextHint,
    operationType,
    operatorSymbol: opSymbol,
    operandA: cleanA,
    operandB: cleanB,
    expectedResult: formattedRes,
    expectedCarries: computeExpectedCarriesForOperation(cleanA, cleanB, operationType),
  };
}

/**
 * Valide colonne par colonne la pose d'opération de l'enfant sans jamais effacer son travail.
 */
export function validateColumnarOperationResult(params: {
  grid: ColumnarGridModel;
  userResultCells: Partial<Record<ColumnPlaceId, string>>;
}): {
  isAllCorrect: boolean;
  columnStatus: Partial<Record<ColumnPlaceId, 'CORRECT' | 'MISMATCH' | 'EMPTY'>>;
  assembledUserNumber: string;
  diagnosticMessage: string;
} {
  const { grid, userResultCells } = params;
  const columnStatus: Partial<Record<ColumnPlaceId, 'CORRECT' | 'MISMATCH' | 'EMPTY'>> = {};
  const mismatchColumns: string[] = [];
  const emptyColumns: string[] = [];
  const editableSet = new Set<ColumnPlaceId>(grid.editableColumnsRightToLeft);

  for (const col of grid.editableColumnsRightToLeft) {
    const expectedDigit = grid.expectedResultCells[col];
    const userDigit = (userResultCells[col] ?? '').trim();

    if (!userDigit) {
      columnStatus[col] = 'EMPTY';
      emptyColumns.push(COLUMN_PLACE_LABELS[col].full);
    } else if (userDigit === expectedDigit) {
      columnStatus[col] = 'CORRECT';
    } else {
      columnStatus[col] = 'MISMATCH';
      mismatchColumns.push(COLUMN_PLACE_LABELS[col].full);
    }
  }

  // Vérifie qu'aucun chiffre parasite n'a été saisi dans une colonne hors du résultat attendu
  for (const col of COLUMN_PLACES_ORDER) {
    if (col === 'VIRGULE' || editableSet.has(col)) continue;
    const strayDigit = (userResultCells[col] ?? '').trim();
    if (strayDigit && strayDigit !== '0') {
      columnStatus[col] = 'MISMATCH';
      mismatchColumns.push(COLUMN_PLACE_LABELS[col].full);
    }
  }

  // Assemblage du nombre final de gauche à droite
  const rawIntPart = (['MILLIERS', 'CENTAINES', 'DIZAINES', 'UNITES'] as ColumnPlaceId[])
    .map((c) => (userResultCells[c] ?? '').trim())
    .join('');
  const intPart = rawIntPart.replace(/^0+(?=\d)/, '');
  const dixDigit = (userResultCells.DIXIEMES ?? '').trim();
  const centDigit = (userResultCells.CENTIEMES ?? '').trim();
  const decPart = centDigit ? `${dixDigit || '0'}${centDigit}` : dixDigit;

  const assembledUserNumber = decPart ? `${intPart || '0'},${decPart}` : intPart;
  const isAllCorrect = mismatchColumns.length === 0 && emptyColumns.length === 0;

  let diagnosticMessage = '';
  if (isAllCorrect) {
    diagnosticMessage = `✅ Opération posée parfaite (${assembledUserNumber}) ! Tes colonnes sont parfaitement alignées sur la virgule.`;
  } else if (emptyColumns.length > 0 && mismatchColumns.length === 0) {
    diagnosticMessage = `⚓ Continue de droite à gauche : il reste à compléter la colonne « ${emptyColumns[0]} ».`;
  } else {
    diagnosticMessage = `🔍 Presque ! Vérifie uniquement la colonne « ${mismatchColumns[0]} » (pense à regarder ta boîte à retenue tout en haut).`;
  }

  return {
    isAllCorrect,
    columnStatus,
    assembledUserNumber,
    diagnosticMessage,
  };
}

// ============================================================================
// GABARIT 2 : ENTONNOIR DE RÉSOLUTION & TABLEAU DE CONVERSION 1-CLIC (Compétence 4.2)
// ============================================================================

export type LengthUnit6e = 'km' | 'hm' | 'dam' | 'm' | 'dm' | 'cm' | 'mm';

export const LENGTH_UNITS_6E: LengthUnit6e[] = ['km', 'hm', 'dam', 'm', 'dm', 'cm', 'mm'];

export interface ConversionTableResult {
  originalValue: number;
  fromUnit: LengthUnit6e;
  toUnit: LengthUnit6e;
  convertedValue: number;
  formattedResult: string;
  initialColumnsMap: Record<LengthUnit6e, string>;
  initialCommaAfterUnit: LengthUnit6e | null;
  columnsMap: Record<LengthUnit6e, string>;
  commaAfterUnit: LengthUnit6e | null;
  pedagogicalExplanation: string;
}

/**
 * Tableau de Conversion Interactif de 6e (Tome 1 Compétence 4.2) :
 * Place le chiffre des unités dans la colonne de départ, complète avec des zéros jusqu'à la colonne cible,
 * et déplace la virgule en 1 clic !
 */
export function convertLengthInTableWithZeroFill(params: {
  value: number;
  fromUnit: LengthUnit6e;
  toUnit: LengthUnit6e;
}): ConversionTableResult {
  const { value, fromUnit, toUnit } = params;
  const fromIdx = LENGTH_UNITS_6E.indexOf(fromUnit);
  const toIdx = LENGTH_UNITS_6E.indexOf(toUnit);
  const exponentDiff = toIdx - fromIdx;

  const safeNumericVal = Number.isFinite(value) ? Math.abs(value) : 0;
  const convertedValue = Number((safeNumericVal * Math.pow(10, exponentDiff)).toFixed(8));
  const formattedNumber = convertedValue
    .toFixed(8)
    .replace(/(\.\d*?[1-9])0+$/, '$1')
    .replace(/\.0+$/, '')
    .replace('.', ',');

  // Placement chiffre par chiffre dans les 7 colonnes (km..mm)
  const columnsMap: Record<LengthUnit6e, string> = {
    km: '',
    hm: '',
    dam: '',
    m: '',
    dm: '',
    cm: '',
    mm: '',
  };

  const strVal = safeNumericVal.toFixed(6).replace(/\.?0+$/, '') || '0';
  const [intStr = '0', decStr = ''] = strVal.split('.');

  // Le dernier chiffre de intStr va dans fromIdx ; si débordement à gauche de km (colIdx < 0), préfixé dans km
  for (let i = 0; i < intStr.length; i++) {
    const digit = intStr[intStr.length - 1 - i];
    const colIdx = fromIdx - i;
    if (colIdx >= 0 && colIdx < LENGTH_UNITS_6E.length) {
      columnsMap[LENGTH_UNITS_6E[colIdx]] = digit;
    } else if (colIdx < 0) {
      columnsMap.km = `${digit}${columnsMap.km}`;
    }
  }

  // Les chiffres décimaux vont à droite de fromIdx ; si débordement à droite de mm, concaténés dans mm
  for (let j = 0; j < decStr.length; j++) {
    const colIdx = fromIdx + 1 + j;
    if (colIdx >= 0 && colIdx < LENGTH_UNITS_6E.length) {
      columnsMap[LENGTH_UNITS_6E[colIdx]] = decStr[j];
    } else if (colIdx >= LENGTH_UNITS_6E.length) {
      const existingMm = columnsMap.mm || '0';
      columnsMap.mm = `${existingMm}${decStr[j]}`;
    }
  }

  // Snapshot initial avant complétion/déplacement de la virgule (préserve les '0' appartenant à la valeur saisie)
  const initialColumnsMap: Record<LengthUnit6e, string> = { ...columnsMap };
  let initialCommaAfterUnit: LengthUnit6e | null = decStr.length > 0 ? fromUnit : null;
  if (fromUnit === 'mm' && initialColumnsMap.mm.length > 1) {
    initialColumnsMap.mm = `${initialColumnsMap.mm[0]},${initialColumnsMap.mm.slice(1)}`;
    initialCommaAfterUnit = null;
  }

  // Complétion automatique avec des zéros ("0") entre la valeur d'origine et la colonne cible toIdx
  const minFilledIdx = Math.min(fromIdx, toIdx);
  const maxFilledIdx = Math.max(fromIdx + decStr.length, toIdx);
  for (let idx = minFilledIdx; idx <= maxFilledIdx; idx++) {
    if (idx >= 0 && idx < LENGTH_UNITS_6E.length) {
      const unit = LENGTH_UNITS_6E[idx];
      if (columnsMap[unit] === '') {
        columnsMap[unit] = '0';
      }
    }
  }

  // Nettoyage des zéros de tête non significatifs strictement à gauche de toIdx (ex: 0,5 m -> cm donne dm=5, cm=0 et efface le 0 dans m)
  let seenSignificantLeft = false;
  for (let idx = 0; idx < toIdx; idx++) {
    const unit = LENGTH_UNITS_6E[idx];
    const val = columnsMap[unit];
    if (val !== '' && val !== '0') {
      seenSignificantLeft = true;
    } else if (val === '0' && !seenSignificantLeft) {
      columnsMap[unit] = '';
    }
  }

  // Parcours de DROITE à GAUCHE à droite de toIdx : on garde les zéros intercalaires avant un chiffre non nul (ex: 5 mm -> 0,005 m garde dm=0, cm=0)
  // et on efface uniquement les zéros terminaux tout à droite.
  let hasNonZeroRightOfTarget = false;
  for (let idx = LENGTH_UNITS_6E.length - 1; idx > toIdx; idx--) {
    const unit = LENGTH_UNITS_6E[idx];
    const val = columnsMap[unit];
    if (val !== '' && val !== '0') {
      hasNonZeroRightOfTarget = true;
    } else if (val === '0' && !hasNonZeroRightOfTarget) {
      columnsMap[unit] = '';
    }
  }

  let commaAfterUnit: LengthUnit6e | null = hasNonZeroRightOfTarget ? toUnit : null;
  if (toUnit === 'mm' && columnsMap.mm.length > 1) {
    columnsMap.mm = `${columnsMap.mm[0]},${columnsMap.mm.slice(1)}`;
    commaAfterUnit = null;
  }

  return {
    originalValue: safeNumericVal,
    fromUnit,
    toUnit,
    convertedValue,
    formattedResult: `${formattedNumber} ${toUnit}`,
    initialColumnsMap,
    initialCommaAfterUnit,
    columnsMap,
    commaAfterUnit,
    pedagogicalExplanation:
      fromUnit === toUnit
        ? `Même unité (${fromUnit}) : la valeur reste ${formattedNumber} ${toUnit}.`
        : `Chiffre des unités placé dans « ${fromUnit} », zéros complétés et virgule glissée dans la colonne « ${toUnit} » → ${formattedNumber} ${toUnit}.`,
  };
}

export interface ResolutionFunnelPreset {
  id: string;
  title: string;
  stage1GivenData: Array<{ label: string; rawValue: string; unit: string; needsConversionTo?: string; convertedValue?: string }>;
  unitWarningAlert: string | null;
  stage2ExpressionLines: Array<{
    stepIndex: number;
    instruction: string;
    expressionTemplate: string;
    expectedValue: string;
  }>;
  stage3SafetyColumnRawResult: string;
  stage3ConclusionSentence: string;
}

export const PRESET_6E_RESOLUTION_FUNNELS: ResolutionFunnelPreset[] = [
  {
    id: 'funnel-ferry-38-voitures',
    title: 'Entonnoir 6e : File de voitures sur le Pont Garage du Ferry',
    stage1GivenData: [
      { label: 'Longueur totale du pont', rawValue: '146', unit: 'm' },
      { label: 'Zone de sécurité rampe', rawValue: '3,5', unit: 'm' },
      {
        label: 'Longueur d’une voiture',
        rawValue: '375',
        unit: 'cm',
        needsConversionTo: 'm',
        convertedValue: '3,75 m',
      },
    ],
    unitWarningAlert:
      '⚠️ Alerte Unités : le pont est en mètres (m) mais la voiture est en centimètres (375 cm) ! Convertis d’abord 375 cm → 3,75 m dans le tableau.',
    stage2ExpressionLines: [
      {
        stepIndex: 1,
        instruction: 'Ligne 1 (Large) : On pose l’expression complète avec les mètres',
        expressionTemplate: '(146 − 3,5) ÷ 3,75',
        expectedValue: '142,5 ÷ 3,75',
      },
      {
        stepIndex: 2,
        instruction: 'Ligne 2 (Milieu de l’entonnoir) : On calcule d’abord la parenthèse (146 − 3,5)',
        expressionTemplate: '142,5 ÷ 3,75',
        expectedValue: '38',
      },
    ],
    stage3SafetyColumnRawResult: '38 voitures',
    stage3ConclusionSentence: 'On peut garer au maximum 38 voitures sur cette file du ferry.',
  },
];

// ============================================================================
// GABARIT 3 : TROUSSE DE GÉOMÉTRIE MAGNÉTIQUE ("ZÉRO DOUBLE TÂCHE MANUELLE" — Compétence 4.3)
// ============================================================================

export interface Point2D {
  id: string;
  label: string;
  x: number;
  y: number;
}

export interface SetSquareRailProjection {
  segmentId: string;
  pointA: Point2D;
  pointB: Point2D;
  targetPointC: Point2D;
  footPointH: { x: number; y: number };
  railParameterT: number;
  perpendicularLineStart: { x: number; y: number };
  perpendicularLineEnd: { x: number; y: number };
  setSquarePolygonPoints: Array<{ x: number; y: number }>;
  rightAngleSquarePoints: Array<{ x: number; y: number }>;
  distanceCHCm: number;
  isSnappedToPointC: boolean;
}

export interface IsoscelesTriangleConstruction {
  basePointA: Point2D;
  basePointB: Point2D;
  apexPointC: Point2D;
  equalSideLengthCm: number;
  baseLengthCm: number;
  vertexAngleDeg: number;
  leftTickMark: { x1: number; y1: x1Type; x2: number; y2: number };
  rightTickMark: { x1: number; y1: number; x2: number; y2: number };
}
type x1Type = number;

export interface ProtractorAngleGeometry {
  angleDeg: number;
  rayEndPoint: { x: number; y: number };
  svgArcPath: string;
  labelPosition: { x: number; y: number };
}

/**
 * Calcule la position de l'Équerre « Clic-Verrou » aimantée sur le rail du segment [AB],
 * le pied de la perpendiculaire H passant par C, les sommets vectoriels de l'équerre (compatibles segment incliné)
 * et le carré réglementaire de codage de l'angle droit (Tome 1 Compétence 4.3).
 */
export function computeSetSquareOnSegmentRail(params: {
  pointA: Point2D;
  pointB: Point2D;
  targetPointC: Point2D;
  currentSliderT?: number; // [0..1], si omis se verrouille directement sur la projection orthogonale de C
}): SetSquareRailProjection {
  const { pointA, pointB, targetPointC, currentSliderT } = params;
  const rawDx = pointB.x - pointA.x;
  const rawDy = pointB.y - pointA.y;
  const isDegenerate = Math.hypot(rawDx, rawDy) < 1e-6;
  const dx = isDegenerate ? 160 : rawDx;
  const dy = isDegenerate ? 0 : rawDy;
  const lenSq = dx * dx + dy * dy;
  const segLen = Math.sqrt(lenSq);

  // Paramètre t exact de la projection orthogonale de C sur (AB)
  const exactT = ((targetPointC.x - pointA.x) * dx + (targetPointC.y - pointA.y) * dy) / lenSq;
  const clampedExactT = Math.max(0, Math.min(1, exactT));

  const safeSliderT =
    currentSliderT !== undefined && Number.isFinite(currentSliderT)
      ? Math.max(0, Math.min(1, currentSliderT))
      : undefined;

  const activeT =
    safeSliderT !== undefined
      ? Math.abs(safeSliderT - clampedExactT) <= 0.06
        ? clampedExactT // Aimantation magnétique quand l'équerre passe près de l'aplomb de C !
        : safeSliderT
      : clampedExactT;

  const isSnappedToPointC = Math.abs(activeT - clampedExactT) <= 0.015;

  const footX = pointA.x + activeT * dx;
  const footY = pointA.y + activeT * dy;

  // Vecteur unitaire le long de [AB]
  const ux = dx / segLen;
  const uy = dy / segLen;

  // Vecteur normal unitaire orienté vers le demi-plan de C
  let nx = -uy;
  let ny = ux;
  const toCx = targetPointC.x - footX;
  const toCy = targetPointC.y - footY;
  if (toCx * nx + toCy * ny < 0) {
    nx = -nx;
    ny = -ny;
  }

  const distPx = Math.hypot(targetPointC.x - footX, targetPointC.y - footY);
  const rayLengthPx = Math.max(distPx + 45, 140);

  const perpendicularLineStart = {
    x: Number((footX - nx * 24).toFixed(1)),
    y: Number((footY - ny * 24).toFixed(1)),
  };

  const perpendicularLineEnd = {
    x: Number((footX + nx * rayLengthPx).toFixed(1)),
    y: Number((footY + ny * rayLengthPx).toFixed(1)),
  };

  // Sommets vectoriels de l'équerre (base 95px sur [AB], hauteur 165px le long de la normale)
  const baseWidthPx = 95;
  const heightLegPx = 165;
  const setSquarePolygonPoints = [
    { x: Number(footX.toFixed(1)), y: Number(footY.toFixed(1)) },
    {
      x: Number((footX + ux * baseWidthPx).toFixed(1)),
      y: Number((footY + uy * baseWidthPx).toFixed(1)),
    },
    {
      x: Number((footX + nx * heightLegPx).toFixed(1)),
      y: Number((footY + ny * heightLegPx).toFixed(1)),
    },
  ];

  // Carré réglementaire de codage de l'angle droit (14px de côté)
  const sqSize = 14;
  const rightAngleSquarePoints = [
    { x: Number(footX.toFixed(1)), y: Number(footY.toFixed(1)) },
    { x: Number((footX + ux * sqSize).toFixed(1)), y: Number((footY + uy * sqSize).toFixed(1)) },
    {
      x: Number((footX + ux * sqSize + nx * sqSize).toFixed(1)),
      y: Number((footY + uy * sqSize + ny * sqSize).toFixed(1)),
    },
    { x: Number((footX + nx * sqSize).toFixed(1)), y: Number((footY + ny * sqSize).toFixed(1)) },
  ];

  // Échelle : 40 px = 1 cm
  const distanceCHCm = Number((distPx / 40).toFixed(2));

  return {
    segmentId: `${pointA.label}${pointB.label}`,
    pointA,
    pointB,
    targetPointC,
    footPointH: { x: Number(footX.toFixed(1)), y: Number(footY.toFixed(1)) },
    railParameterT: Number(activeT.toFixed(3)),
    perpendicularLineStart,
    perpendicularLineEnd,
    setSquarePolygonPoints,
    rightAngleSquarePoints,
    distanceCHCm,
    isSnappedToPointC,
  };
}

/**
 * Calcule la demi-droite d'angle et l'arc du rapporteur virtuel centré en A par rapport à [AB].
 */
export function computeProtractorAngleGeometry(params: {
  basePointA: Point2D;
  basePointB: Point2D;
  angleDeg: number;
  rayLengthPx?: number;
}): ProtractorAngleGeometry {
  const { basePointA, basePointB, angleDeg, rayLengthPx = 175 } = params;
  const safeAngle = Number.isFinite(angleDeg) ? angleDeg : 60;
  const clampedAngle = Math.max(5, Math.min(175, safeAngle));
  const baseAngleRad = Math.atan2(basePointB.y - basePointA.y, basePointB.x - basePointA.x);
  // Sens anti-horaire à l'écran (vers le haut du canevas SVG où y diminue)
  const rayAngleRad = baseAngleRad - (clampedAngle * Math.PI) / 180;

  const rayEndPoint = {
    x: Number((basePointA.x + Math.cos(rayAngleRad) * rayLengthPx).toFixed(1)),
    y: Number((basePointA.y + Math.sin(rayAngleRad) * rayLengthPx).toFixed(1)),
  };

  const arcRadius = 46;
  const arcStart = {
    x: Number((basePointA.x + Math.cos(baseAngleRad) * arcRadius).toFixed(1)),
    y: Number((basePointA.y + Math.sin(baseAngleRad) * arcRadius).toFixed(1)),
  };
  const arcEnd = {
    x: Number((basePointA.x + Math.cos(rayAngleRad) * arcRadius).toFixed(1)),
    y: Number((basePointA.y + Math.sin(rayAngleRad) * arcRadius).toFixed(1)),
  };

  const midAngleRad = baseAngleRad - ((clampedAngle / 2) * Math.PI) / 180;
  const labelPosition = {
    x: Number((basePointA.x + Math.cos(midAngleRad) * (arcRadius + 18)).toFixed(1)),
    y: Number((basePointA.y + Math.sin(midAngleRad) * (arcRadius + 18)).toFixed(1)),
  };

  const svgArcPath = `M ${arcStart.x} ${arcStart.y} A ${arcRadius} ${arcRadius} 0 0 0 ${arcEnd.x} ${arcEnd.y}`;

  return {
    angleDeg: clampedAngle,
    rayEndPoint,
    svgArcPath,
    labelPosition,
  };
}

/**
 * Construit un triangle isocèle ABC (sommet principal C avec CA = CB = equalSideLengthCm)
 * via saisie directe de l'écartement du compas au clavier ou à la molette (Tome 1 Compétence 4.3).
 */
export function buildIsoscelesTriangleWithCompass(params: {
  basePointA: Point2D;
  basePointB: Point2D;
  equalSideLengthCm: number; // ex: 5 cm
  pixelsPerCm?: number;
}): IsoscelesTriangleConstruction {
  const { basePointA, basePointB, equalSideLengthCm, pixelsPerCm = 40 } = params;
  const safePixelsPerCm =
    Number.isFinite(pixelsPerCm) && pixelsPerCm > 0 ? pixelsPerCm : 40;
  const rawDx = basePointB.x - basePointA.x;
  const rawDy = basePointB.y - basePointA.y;
  const isDegenerate = Math.hypot(rawDx, rawDy) < 1e-6;
  const dx = isDegenerate ? 160 : rawDx;
  const dy = isDegenerate ? 0 : rawDy;
  const basePx = Math.hypot(dx, dy);
  const baseLengthCm = Number((basePx / safePixelsPerCm).toFixed(2));

  // Garantir l'inégalité triangulaire (CA + CB > AB)
  const numericSideCm = Number.isFinite(equalSideLengthCm) ? equalSideLengthCm : 5;
  const safeSideCm = Math.max(numericSideCm, Number((baseLengthCm * 0.55).toFixed(1)));
  const sidePx = safeSideCm * safePixelsPerCm;

  const midX = isDegenerate ? basePointA.x + 80 : (basePointA.x + basePointB.x) / 2;
  const midY = (basePointA.y + basePointB.y) / 2;
  const halfBasePx = basePx / 2;
  const heightPx = Math.sqrt(Math.max(400, sidePx * sidePx - halfBasePx * halfBasePx));

  // Normale vers le haut du canevas
  const ux = dx / basePx;
  const uy = dy / basePx;
  const nx = uy;
  const ny = -ux;

  const apexPointC: Point2D = {
    id: 'vertex-C-iso',
    label: 'C',
    x: Number((midX + nx * heightPx).toFixed(1)),
    y: Number((midY + ny * heightPx).toFixed(1)),
  };

  // Angle au sommet C (en degrés)
  const sinHalfAngle = Math.min(1, halfBasePx / sidePx);
  const vertexAngleDeg = Number(((2 * Math.asin(sinHalfAngle) * 180) / Math.PI).toFixed(1));

  // Petits traits de codage des segments égaux [AC] et [BC]
  const midACx = (basePointA.x + apexPointC.x) / 2;
  const midACy = (basePointA.y + apexPointC.y) / 2;
  const midBCx = (basePointB.x + apexPointC.x) / 2;
  const midBCy = (basePointB.y + apexPointC.y) / 2;

  return {
    basePointA,
    basePointB,
    apexPointC,
    equalSideLengthCm: safeSideCm,
    baseLengthCm,
    vertexAngleDeg,
    leftTickMark: {
      x1: Number((midACx - 8).toFixed(1)),
      y1: Number((midACy - 4).toFixed(1)),
      x2: Number((midACx + 8).toFixed(1)),
      y2: Number((midACy + 4).toFixed(1)),
    },
    rightTickMark: {
      x1: Number((midBCx - 8).toFixed(1)),
      y1: Number((midBCy + 4).toFixed(1)),
      x2: Number((midBCx + 8).toFixed(1)),
      y2: Number((midBCy - 4).toFixed(1)),
    },
  };
}
