import type { ComponentType } from 'react';
import type { GameProps } from '../scale';
import { AnchorsGame } from './AnchorsGame';
import { BridgesGame } from './BridgesGame';
import { BuoysGame } from './BuoysGame';
import { CartableGame } from './CartableGame';
import { CentralRowGame } from './CentralRowGame';
import { CluesGame } from './CluesGame';
import { ConnectorsGame } from './ConnectorsGame';
import { FerryGame } from './FerryGame';
import { HullGame } from './HullGame';
import { NamingGame } from './NamingGame';
import { RadioGame } from './RadioGame';
import { RogueWaveGame } from './RogueWaveGame';
import { TransshipGame } from './TransshipGame';
import { ZeroMouseGame } from './ZeroMouseGame';

/**
 * Un mini-jeu de 2-3 minutes par compétence. Le niveau 4 n'en a pas ici :
 * ses trois compétences se valident dans la Boîte à outils (/outils).
 */
export const DOJO_GAMES: Record<string, ComponentType<GameProps>> = {
  'dojo-1-1': BuoysGame,
  'dojo-1-2': FerryGame,
  'dojo-1-3': RadioGame,
  'dojo-1-4': RogueWaveGame,
  'dojo-2-1': AnchorsGame,
  'dojo-2-2': CentralRowGame,
  'dojo-2-3': ConnectorsGame,
  'dojo-2-4': ZeroMouseGame,
  'dojo-3-1': HullGame,
  'dojo-3-2': CluesGame,
  'dojo-3-3': TransshipGame,
  'dojo-5-1': BridgesGame,
  'dojo-5-2': NamingGame,
  'dojo-5-3': CartableGame,
};
