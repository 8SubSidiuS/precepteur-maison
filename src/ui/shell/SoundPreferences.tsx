'use client';

import { CloudRain, VolumeX, Waves } from 'lucide-react';
import { useProfileStore, type AmbientSound } from '@/stores/useProfileStore';
import { Segmented, Toggle } from '@/ui/kit';
import { playUiSound } from '@/ui/lib/sound';
import { PICTOS } from '@/ui/pictos';

const AMBIENTS = [
  { value: 'off', label: 'Aucun', icon: <VolumeX /> },
  { value: 'brun', label: 'Bruit doux', icon: PICTOS.bruitDoux },
  { value: 'pluie', label: 'Pluie', icon: <CloudRain /> },
  { value: 'vagues', label: 'Vagues', icon: <Waves /> },
] satisfies Array<{ value: AmbientSound; label: string; icon: React.ReactNode }>;

export function ambientButtonLabel(ambient: AmbientSound): string {
  const name = AMBIENTS.find(option => option.value === ambient)?.label;
  return !name || ambient === 'off' ? 'Sons et voix' : `Sons et voix · fond sonore · ${name.toLowerCase()}`;
}

/** Les mêmes réglages dans « Mon confort » et pendant une activité. Aucune copie locale. */
export function SoundPreferences({ simple = false }: { simple?: boolean }) {
  const ambient = useProfileStore(s => s.ambient);
  const setAmbient = useProfileStore(s => s.setAmbient);
  const sounds = useProfileStore(s => s.soundOn);
  const setSounds = useProfileStore(s => s.setSoundOn);
  return (
    <div className="sound-picker">
      <p className="text-sm text-ink-soft">Cette édition fonctionne sans voix enregistrée.</p>
      {!simple && (
        <div className="space-y-1.5 border-t border-line/60 pt-3">
          <p data-page-stop="Fond sonore" className="font-semibold">Fond sonore</p>
          <Segmented<AmbientSound> className="sound-background" label="Fond sonore" value={ambient} onChange={setAmbient} options={AMBIENTS} />
        </div>
      )}
      <Toggle checked={sounds} label="Petits sons des boutons" onChange={on => {
        setSounds(on);
        if (on) playUiSound('unlock', true);
      }} />
    </div>
  );
}
