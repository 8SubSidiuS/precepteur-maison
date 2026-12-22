/**
 * Les unités du tableau de conversion : longueurs, masses, contenances, aires et volumes.
 * Chaque unité a un « rang » (`exp`) : la puissance de dix de l'unité par rapport à l'unité de base.
 * Le chiffre des unités d'un nombre se pose à ce rang ; changer d'unité, c'est déplacer la virgule.
 */

import { groupThousands } from './rational';

export type SystemId = 'longueur' | 'masse' | 'contenance' | 'aire' | 'volume';

export interface UnitDef {
  symbol: string;
  name: string;
  /** Puissance de dix de l'unité, par rapport à l'unité de base (km : 3, m : 0, mm : −3). */
  exp: number;
  /** Colonne ajoutée seulement à la demande (la tonne et le quintal). */
  optional?: boolean;
}

export interface UnitSystem {
  id: SystemId;
  /** « Longueurs ». */
  label: string;
  /** Ce que mesure l'unité de base : « mètre ». */
  baseName: string;
  /** Chiffres par colonne : 1, 2 pour les aires (m² = 100 dm²), 3 pour les volumes (m³ = 1 000 dm³). */
  width: 1 | 2 | 3;
  /** Du plus grand au plus petit. */
  units: UnitDef[];
  /** Rangs d'une colonne sans nom, entre les colonnes optionnelles et le reste (le myriagramme de la masse). */
  blankExps: number[];
}

export const UNIT_SYSTEMS: Record<SystemId, UnitSystem> = {
  longueur: {
    id: 'longueur',
    label: 'Longueurs',
    baseName: 'mètre',
    width: 1,
    blankExps: [],
    units: [
      { symbol: 'km', name: 'kilomètre', exp: 3 },
      { symbol: 'hm', name: 'hectomètre', exp: 2 },
      { symbol: 'dam', name: 'décamètre', exp: 1 },
      { symbol: 'm', name: 'mètre', exp: 0 },
      { symbol: 'dm', name: 'décimètre', exp: -1 },
      { symbol: 'cm', name: 'centimètre', exp: -2 },
      { symbol: 'mm', name: 'millimètre', exp: -3 },
    ],
  },
  masse: {
    id: 'masse',
    label: 'Masses',
    baseName: 'gramme',
    width: 1,
    blankExps: [4],
    units: [
      { symbol: 't', name: 'tonne', exp: 6, optional: true },
      { symbol: 'q', name: 'quintal', exp: 5, optional: true },
      { symbol: 'kg', name: 'kilogramme', exp: 3 },
      { symbol: 'hg', name: 'hectogramme', exp: 2 },
      { symbol: 'dag', name: 'décagramme', exp: 1 },
      { symbol: 'g', name: 'gramme', exp: 0 },
      { symbol: 'dg', name: 'décigramme', exp: -1 },
      { symbol: 'cg', name: 'centigramme', exp: -2 },
      { symbol: 'mg', name: 'milligramme', exp: -3 },
    ],
  },
  contenance: {
    id: 'contenance',
    label: 'Contenances',
    baseName: 'litre',
    width: 1,
    blankExps: [],
    units: [
      { symbol: 'kL', name: 'kilolitre', exp: 3 },
      { symbol: 'hL', name: 'hectolitre', exp: 2 },
      { symbol: 'daL', name: 'décalitre', exp: 1 },
      { symbol: 'L', name: 'litre', exp: 0 },
      { symbol: 'dL', name: 'décilitre', exp: -1 },
      { symbol: 'cL', name: 'centilitre', exp: -2 },
      { symbol: 'mL', name: 'millilitre', exp: -3 },
    ],
  },
  aire: {
    id: 'aire',
    label: 'Aires',
    baseName: 'mètre carré',
    width: 2,
    blankExps: [],
    units: [
      { symbol: 'km²', name: 'kilomètre carré', exp: 6 },
      { symbol: 'hm²', name: 'hectomètre carré', exp: 4 },
      { symbol: 'dam²', name: 'décamètre carré', exp: 2 },
      { symbol: 'm²', name: 'mètre carré', exp: 0 },
      { symbol: 'dm²', name: 'décimètre carré', exp: -2 },
      { symbol: 'cm²', name: 'centimètre carré', exp: -4 },
      { symbol: 'mm²', name: 'millimètre carré', exp: -6 },
    ],
  },
  // Du mètre cube au millimètre cube : ce sont les seules unités de volume utiles au collège, et douze cases tiennent à l'écran.
  volume: {
    id: 'volume',
    label: 'Volumes',
    baseName: 'mètre cube',
    width: 3,
    blankExps: [],
    units: [
      { symbol: 'm³', name: 'mètre cube', exp: 0 },
      { symbol: 'dm³', name: 'décimètre cube', exp: -3 },
      { symbol: 'cm³', name: 'centimètre cube', exp: -6 },
      { symbol: 'mm³', name: 'millimètre cube', exp: -9 },
    ],
  },
};

export const SYSTEM_IDS: SystemId[] = ['longueur', 'masse', 'contenance', 'aire', 'volume'];

/** Le système qui contient cette unité (« cm » : longueur), ou `null` (les durées ont leur propre outil). */
export function systemOfUnit(symbol: string): SystemId | null {
  return SYSTEM_IDS.find((id) => UNIT_SYSTEMS[id].units.some((u) => u.symbol === symbol)) ?? null;
}

export function findUnit(system: UnitSystem, symbol: string): UnitDef | undefined {
  return system.units.find((u) => u.symbol === symbol);
}

/** L'unité de base du système (m, g, L, m²). */
export function baseUnit(system: UnitSystem): UnitDef {
  return system.units.find((u) => u.exp === 0) ?? system.units[0];
}

/** Les unités à proposer : sans la tonne ni le quintal tant que l'enfant ne les a pas demandés. */
export function visibleUnits(system: UnitSystem, withOptional: boolean): UnitDef[] {
  return system.units.filter((u) => withOptional || !u.optional);
}

export interface TableColumn {
  key: string;
  /** `null` pour la colonne sans nom. */
  unit: UnitDef | null;
  /** Rangs des chiffres de la colonne, de gauche à droite (deux rangs pour une aire, trois pour un volume). */
  positions: number[];
}

/** Les colonnes du tableau, de gauche à droite. */
export function tableColumns(system: UnitSystem, withOptional: boolean): TableColumn[] {
  const columns: TableColumn[] = [];
  const firstRegular = system.units.find((u) => !u.optional);
  for (const unit of system.units) {
    if (unit.optional && !withOptional) continue;
    if (!unit.optional && withOptional && firstRegular === unit) {
      // Les colonnes sans nom se placent entre les colonnes optionnelles et la première colonne ordinaire.
      for (const exp of system.blankExps) columns.push({ key: `blanc-${exp}`, unit: null, positions: [exp] });
    }
    const positions = Array.from({ length: system.width }, (_, i) => unit.exp + system.width - 1 - i);
    columns.push({ key: unit.symbol, unit, positions });
  }
  return columns;
}

/** Tous les rangs du tableau, de gauche à droite. */
export function tablePositions(columns: TableColumn[]): number[] {
  return columns.flatMap((c) => c.positions);
}

/** Dit « 1 m = 100 cm » : combien de petites unités dans une grande. */
export function relationText(big: UnitDef, small: UnitDef): string {
  const factor = `1${'0'.repeat(Math.max(0, big.exp - small.exp))}`;
  return `1 ${big.symbol} = ${groupThousands(factor)} ${small.symbol}`;
}
