'use client';

/** Le composant de chaque outil : la boîte à outils et la feuille « Mes outils » d'un devoir ouvrent exactement les mêmes. */

import type { ComponentType } from 'react';
import type { ToolId } from '@/ui/dojo/curriculum';
import { ConjugationTool } from './ConjugationTool';
import { ConversionsTool } from './ConversionsTool';
import { EnglishTool } from './EnglishTool';
import { FractionsTool } from './FractionsTool';
import { GlobeTool } from './GlobeTool';
import { GeometryTool } from './GeometryTool';
import { MicroTools } from './MicroTools';
import { NumberLineTool } from './NumberLineTool';
import { OperationsTool } from './OperationsTool';
import { ReaderTool } from './ReaderTool';
import { TablesTool } from './TablesTool';

export const TOOL_COMPONENTS: Record<ToolId, ComponentType> = {
  operations: OperationsTool,
  tables: TablesTool,
  conversions: ConversionsTool,
  geometrie: GeometryTool,
  fractions: FractionsTool,
  droite: NumberLineTool,
  lecteur: ReaderTool,
  conjugaison: ConjugationTool,
  anglais: EnglishTool,
  globe: GlobeTool,
  micro: MicroTools,
};
