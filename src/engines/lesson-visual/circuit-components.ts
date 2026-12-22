import { z } from 'zod';

export const lamp = z.enum(['L1', 'L2', 'L3']);
export const component = z.enum(['L1', 'L2', 'L3', 'K1', 'K2']);
export type ComponentId = z.infer<typeof component>;
export const isLamp = (id: ComponentId) => id.startsWith('L');
