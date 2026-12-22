'use client';

/**
 * « Ce que voient tes parents » — transparence envers l'enfant (ICO, standard 11) :
 * un signe clair que le suivi existe, la liste en mots simples de ce que l'espace parents montre
 * et de ce qui reste privé. Ici aussi : « Refaire la rencontre ».
 */

import { useRouter } from 'next/navigation';
import {
  BatteryMedium,
  CalendarClock,
  CloudSun,
  Crosshair,
  Eye,
  FileCheck2,
  HandHelping,
  Layers,
  Lock,
  Map as MapIcon,
  RotateCcw,
  ShieldQuestion,
  Sparkles,
  Target,
  Timer,
  Users,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore, useParentLabel } from '@/stores/useProfileStore';
import { RENCONTRE_DUREE } from '@/ui/bienvenue/duree';
import { markRestartFromMoi } from '@/ui/bienvenue/restart';
import { Button, Card, Sheet } from '@/ui/kit';
import { PARENTS_CAN, PARENTS_SEE, STAYS_PRIVATE, type VisibilityIcon } from './parentVisibility';
import { SectionShell } from './SectionShell';
import { SharedAdults } from './SharedAdults';

const ICONS: Record<VisibilityIcon, ReactNode> = {
  missions: <MapIcon />,
  aide: <HandHelping />,
  'premier-coup': <Target />,
  rythme: <Timer />,
  energie: <BatteryMedium />,
  contexte: <CloudSun />,
  controles: <CalendarClock />,
  copies: <FileCheck2 />,
  victoires: <Sparkles />,
  notions: <Layers />,
  'esprit-critique': <ShieldQuestion />,
  rencontre: <Crosshair />,
};

const groups = [
  'Tes devoirs et tes contrôles',
  'Tes progrès et tes découvertes',
  'Ton rythme et les aides',
] as const;
const topic: Record<VisibilityIcon, typeof groups[number]> = {
  missions: groups[0], controles: groups[0], copies: groups[0], rencontre: groups[0],
  'premier-coup': groups[1], notions: groups[1], victoires: groups[1], 'esprit-critique': groups[1],
  rythme: groups[2], energie: groups[2], aide: groups[2], contexte: groups[2],
};

function RestartMeeting() {
  const router = useRouter();
  const restartWelcome = useProfileStore((s) => s.restartWelcome);
  const [confirm, setConfirm] = useState(false);

  const restart = () => {
    markRestartFromMoi();
    restartWelcome();
    router.push('/bienvenue');
  };

  return (
    <>
      <Card tone="plain" className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 space-y-0.5">
          <p className="text-[0.9rem] text-ink-soft">
            La rencontre, ce sont les questions et les petits essais du tout début. Tu peux la refaire sans perdre ton travail.
          </p>
        </div>
        <Button variant="secondary" icon={<RotateCcw />} onClick={() => setConfirm(true)}>
          Refaire la rencontre
        </Button>
      </Card>
      <Sheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Refaire la rencontre ?"
        size="sm"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Annuler
            </Button>
            <Button variant="primary" onClick={restart}>
              Refaire la rencontre
            </Button>
          </div>
        }
      >
        <p className="text-ink-soft">
          Ça dure {RENCONTRE_DUREE}. Tu gardes tes devoirs, tes exploits et ton cartable.
        </p>
      </Sheet>
    </>
  );
}

export function ParentsSection() {
  const parentLabel = useParentLabel();
  const hasPin = useFamilyStore((s) => s.parentPin) !== null;
  const who = parentLabel.charAt(0).toUpperCase() + parentLabel.slice(1);

  return (
    <SectionShell
      title="Ce que voient tes parents"
    >
      {/* Le signe clair que le suivi existe */}
      <Card tone="sea" as="section" aria-labelledby="suivi-actif" className="flex items-start gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-raised text-cap" aria-hidden="true">
          <Eye className="size-6" />
        </span>
        <div className="min-w-0 space-y-1.5">
          <h2 id="suivi-actif" className="text-[1.2rem] text-ink">
            Tes parents peuvent suivre tes progrès
          </h2>
          <p className="text-ink-soft">
            {who} peut lire le résumé de ton travail.
            {hasPin ? ' L’Espace Parents est protégé par un code.' : ''}
          </p>
        </div>
      </Card>

      <SharedAdults />

      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
        <Card tone="plain" as="section" aria-labelledby="ils-voient" className="space-y-4">
          <h2 id="ils-voient" className="text-[1.15rem] text-ink">
            Ce qu’ils voient
          </h2>
          {groups.map(group => (
            <details key={group} name="suivi-des-parents" className="child-options">
              <summary>{group}</summary>
              <ul className="space-y-4 pb-3">
                {PARENTS_SEE.filter(item => topic[item.id] === group).map(item => (
                  <li key={item.id}>
                    <h3 className="flex items-center gap-2 font-semibold">
                      <span className="shrink-0 text-accent-deep dark:text-accent [&>svg]:size-4" aria-hidden="true">
                        {ICONS[item.id]}
                      </span>
                      {item.title}
                    </h3>
                    <p className="text-ink-soft">{item.detail}</p>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </Card>

        <Card tone="kelp" as="section" aria-labelledby="reste-prive" className="space-y-4">
          <h2 id="reste-prive" className="flex items-center gap-2 text-[1.15rem] text-ink">
            <Lock className="size-5 text-kelp" aria-hidden="true" />
            Ta voix, tes idées et tes réponses
          </h2>
          <ul className="space-y-3.5">
            {STAYS_PRIVATE.map((item) => (
              <li key={item.title}>
                <p className="font-medium text-ink">{item.title}</p>
                <p className="text-[0.88rem] text-ink-soft">{item.detail}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card tone="plain" as="section" aria-labelledby="ils-peuvent" className="space-y-2">
        <details className="child-options">
          <summary id="ils-peuvent">
            <Users className="size-5 text-ink-soft" aria-hidden="true" />
            Ce que tes parents peuvent faire
          </summary>
          <ul className="list-disc space-y-2 pl-5 text-ink-soft">
            {PARENTS_CAN.map((line) => (
              <li key={line}>{line}</li>
            ))}
            {/* Le code est déjà posé : la carte du haut le dit, la liste ne le propose pas une seconde fois. */}
            {hasPin ? null : <li>Protéger leur espace avec un code.</li>}
          </ul>
        </details>
      </Card>

      <RestartMeeting />
    </SectionShell>
  );
}
