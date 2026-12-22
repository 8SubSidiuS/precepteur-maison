import type { OperationSymbol } from '@/engines/arithmetic';

export interface Example {
  a: string;
  op: OperationSymbol;
  b: string;
}

export const EXAMPLES: Example[] = [
  { a: '23,4', op: '×', b: '12' },
  { a: '17', op: '÷', b: '4' },
  { a: '146', op: '-', b: '3,5' },
  { a: '4008', op: '÷', b: '4' },
];
export const EXAMPLES_LUDIQUE: Example[] = [
  { a: '12', op: '+', b: '25' },
  { a: '40', op: '-', b: '17' },
];
export const EXAMPLES_LUDIQUE_ALL: Example[] = [...EXAMPLES_LUDIQUE, { a: '6', op: '×', b: '4' }, { a: '12', op: '÷', b: '3' }];
