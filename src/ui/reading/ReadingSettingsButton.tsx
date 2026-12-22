'use client';

import { ListFilter, Settings2 } from 'lucide-react';
import { useState } from 'react';
import { useAgeUi } from '@/ui/age';
import { Button, Sheet } from '@/ui/kit';
import { ReaderSettingsPanel } from '@/ui/outils/lecteur/ReaderSettingsPanel';
import { sizeIndex } from './settings';
import { useReadingSettings } from './useReadingSettings';
import { useReadingMarks } from './useReadingMarks';
import { useStudyReading } from './StudyReading';
import { containReadingKeys } from './keyboard';

export function ReadingSettingsButton({ inline = false }: { inline?: boolean }) {
  const study = useStudyReading();
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useReadingSettings();
  const { band, maxChoices } = useAgeUi();
  const status = useReadingMarks('', settings.groupes || settings.muettes);
  const panel = (
    <div className="space-y-5">
      <p className="text-[0.95rem] text-ink-soft">Ces choix s’appliquent aussi aux autres leçons, aux devoirs et au Lecteur.</p>
      <ReaderSettingsPanel settings={study ? { ...settings, regle: study.guided } : settings} sizeIndex={sizeIndex(settings, band)} maxChoices={maxChoices} scope="contenus"
        onChange={(patch) => {
          if (study) study.setGuided(patch.regle ?? study.guided);
          setSettings((previous) => ({
            ...previous,
            ...patch,
            // Sur PC, le premier clic sur la règle peut reprendre la valeur par défaut du Lecteur.
            ...(patch.regle !== undefined ? { miseEnPageAuto: false } : {}),
          }));
        }} />
      {status.failed ? <p role="status" className="text-sm text-ink-soft">
        Les repères de lettres ne sont pas disponibles pour l’instant. Les autres aides restent utilisables.
        <Button variant="ghost" size="sm" onClick={status.retry}>Réessayer les repères</Button>
      </p> : null}
    </div>
  );
  // Dans l’énoncé déjà ouvert en feuille, un volet repliable évite d’empiler deux pièges de focus.
  if (inline) return <details className="w-full rounded-btn border border-line px-3 py-1" onKeyDown={containReadingKeys}>
    <summary className="tap min-h-11 cursor-pointer py-2.5 text-[0.95rem] font-semibold leading-6 text-ink-soft">Mes aides de lecture</summary>
    <div className="pb-2 pt-3">{panel}</div>
  </details>;
  return <div className="contents" onKeyDown={containReadingKeys}>
    {study && settings.regle && settings.mode === 'estomper' ? (
      <Button variant={study.guided ? 'secondary' : 'ghost'} size="sm" icon={<ListFilter />}
        data-reading-navigation="" aria-pressed={study.guided} onClick={() => study.setGuided(!study.guided)}>Ligne par ligne</Button>
    ) : null}
    <Button variant="ghost" size="sm" icon={<Settings2 />} onClick={() => setOpen(true)}>Mes aides de lecture</Button>
    <Sheet open={open} onClose={() => setOpen(false)} title="Mes aides de lecture">
      {panel}
    </Sheet>
  </div>;
}
