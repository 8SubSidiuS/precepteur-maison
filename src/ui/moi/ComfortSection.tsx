'use client';

import { Eye, Laptop, Palette, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { TrialPreferences } from '@/ui/bienvenue/TrialPreferences';
import { useAgeUi } from '@/ui/age';
import { Button } from '@/ui/kit';
import { DeviceGroup, LookGroup, ReadingGroup, SoundMotionGroup } from './ComfortGroups';
import { Panels, SectionShell, type PanelDef } from './SectionShell';

export function ComfortSection() {
  const { band } = useAgeUi();
  const [more, setMore] = useState(false);
  const young = band === 'explorateur';
  const simple = young && !more;
  const panels: PanelDef[] = [
    { id: 'look', label: 'Couleurs', icon: <Palette />, content: <LookGroup simple={simple} /> },
    { id: 'lecture', label: 'Lecture', icon: <Eye />, content: <ReadingGroup simple={simple} /> },
    { id: 'sons', label: 'Sons et voix', icon: <Volume2 />, content: <SoundMotionGroup simple={simple} /> },
  ];
  if (!simple) panels.push({ id: 'ordi', label: 'Mon ordinateur', icon: <Laptop />, content: <DeviceGroup /> });

  return (
    <SectionShell title="Mon confort" lead="Essaie un réglage. Tu peux le changer à tout moment.">
      <Panels label="Groupes de réglages" panels={panels} />
      {young && <Button variant="secondary" aria-expanded={more} onClick={() => setMore(!more)}>
        {more ? 'Moins de réglages' : 'Plus de réglages'}
      </Button>}
      <TrialPreferences />
    </SectionShell>
  );
}
