'use client';

import { useState } from 'react';
import { Button } from '@/ui/kit';
import { GALAXY_TOPICS, type GalaxyLab } from './topics';
import { AndromedaExperience } from './AndromedaExperience';
import { RotationExperience } from './RotationStory';

export const GALAXY_LABS = { 'matiere-noire': RotationExperience, m31: AndromedaExperience };

export function ExcursionLabs() {
  const [selected, setSelected] = useState<GalaxyLab | null>(null);
  const Lab = selected && GALAXY_LABS[selected];
  return <section className="space-y-3" aria-label="Expériences galactiques">
    <h2 className="text-xl font-semibold">Expériences galactiques</h2>
    <div className="flex flex-wrap gap-2">
      {(Object.keys(GALAXY_TOPICS) as GalaxyLab[]).map(id => (
        <Button key={id} variant="soft" aria-expanded={selected === id} aria-controls="experience-galactique"
          onClick={() => setSelected(selected === id ? null : id)}>{GALAXY_TOPICS[id]}</Button>
      ))}
    </div>
    <div id="experience-galactique">{Lab && <Lab />}</div>
  </section>;
}
