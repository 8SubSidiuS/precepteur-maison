'use client';

/**
 * Le petit panneau d'aide de la multiplication : le tableau des tables, sous les yeux, sans quitter le calcul.
 * Toucher une case allume sa ligne et sa colonne et lit le résultat.
 */

import { useState } from 'react';
import { PythagoreGrid, type Cell } from '../tables/PythagoreGrid';

export function TablesHelp() {
  const [cell, setCell] = useState<Cell | null>(null);
  return (
    <div className="space-y-2">
      <p className="min-h-6 font-display text-[1.1rem] tabular-nums text-ink" role="status" aria-live="polite">
        {cell ? `${cell[0]} × ${cell[1]} = ${cell[0] * cell[1]}` : <span className="font-body text-[0.95rem] text-ink-soft">Touche une case pour lire un résultat.</span>}
      </p>
      <PythagoreGrid selected={cell} onSelect={setCell} />
    </div>
  );
}
