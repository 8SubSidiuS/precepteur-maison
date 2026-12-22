'use client';

import { useState } from 'react';
import { Code2, RotateCcw } from 'lucide-react';
import { Button } from '@/ui/kit';

/** Maquette du petit programme EXEMPLE. Aucun projet créé avant l’ouverture du code. */
export function PremierEssai({ ouvrir }: { ouvrir: () => void }) {
  const [change, setChange] = useState(false);
  return (
    <section className="code-intro" aria-labelledby="titre-essai">
      <div className="code-invitation">
        <p className="work-kind">Premiers pas</p>
        <h2 id="titre-essai">Mon premier bouton</h2>
        <p>Essaie le bouton. Puis touche « Ouvrir un exemple » : tu verras son code et tu inventeras tes deux messages.</p>
      </div>
      <div className="code-toy">
        <p aria-live="polite">{change ? 'À toi d’inventer la suite !' : 'Bonjour !'}</p>
        <Button size="sm" variant="secondary" icon={change ? <RotateCcw /> : undefined}
          onClick={() => setChange(!change)}>
          {change ? 'Rejouer' : 'Change le message'}
        </Button>
      </div>
      <Button variant="primary" icon={<Code2 />} onClick={ouvrir}>Ouvrir un exemple</Button>
    </section>
  );
}
