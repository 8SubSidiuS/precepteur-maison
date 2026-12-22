'use client';

/**
 * Les paliers du carnet : quand le carnet se remplit, un extra purement décoratif s'ouvre et l'enfant
 * le choisit elle-même (motif pour l'écharpe du compagnon, motif pour sa route, tenue). Aperçu en
 * direct, changement possible à tout moment. Rien ne s'achète, rien ne se perd, aucun « dernier » palier.
 */

import { Gift } from 'lucide-react';
import { ACCENT_VAR, Card, Companion, RouteMap, Segmented, type RouteStep } from '@/ui/kit';
import { useNomParure } from '@/ui/bienvenue/useParure';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi } from '@/ui/age';
import { de } from '@/ui/text';
import { useReturnToCard } from '@/ui/hooks';
import { useUnivers } from '@/ui/univers';
import {
  isMilestoneOpen,
  milestoneCopy,
  MOTIF_OPTIONS,
  OUTFIT_OPTIONS,
  optionsForUnivers,
  relevantMilestones,
  SCARF_OPTIONS,
  type Milestone,
} from './milestones';
import { PuceMotifEcharpe } from './cosmetics';

const PREVIEW_STEPS: RouteStep[] = [
  { label: 'Départ', status: 'done' },
  { label: 'En route', status: 'current' },
  { label: 'Arrivée', status: 'todo' },
];

/** Un palier ouvert : titre, aide, aperçu en direct et choix. */
function OpenMilestone({ milestone }: { milestone: Milestone }) {
  const { band } = useAgeUi();
  const parure = useNomParure();
  const univers = useUnivers();
  const companion = useProfileStore((s) => s.companion);
  const cosmetics = useProfileStore((s) => s.carnetCosmetics);
  const setCosmetics = useProfileStore((s) => s.setCarnetCosmetics);
  const copy = milestoneCopy(milestone.kind, companion.name, band, parure);

  return (
    <Card tone="tinted" className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-[1.1rem] text-ink">{copy.title}</h3>
        <p className="text-[0.88rem] text-ink-soft">{copy.hint}</p>
      </div>

      {milestone.kind === 'motif' ? (
        // La route PLEINE, pas sa bande de 64 px : à cette taille le motif (14 % d'opacité) disparaissait et les six aperçus étaient identiques (C-22).
        <div className="overflow-hidden rounded-card border border-line/60 bg-surface px-3 py-2">
          <RouteMap steps={PREVIEW_STEPS} showLabels={false} />
        </div>
      ) : (
        <div className="moi-essayage">
          <Companion light="soleil" mood="joie" size={band === 'explorateur' ? 150 : 112} univers={univers.id} scene="moment" />
        </div>
      )}

      {milestone.kind === 'echarpe' ? (
        <Segmented
          label={parure === 'anneau' ? 'Motif de l’anneau du compagnon' : 'Motif de l’écharpe du compagnon'}
          value={cosmetics.scarf}
          onChange={(scarf) => setCosmetics({ scarf })}
          options={SCARF_OPTIONS.map((option) => ({
            value: option.value,
            label: option.label,
            icon: <PuceMotifEcharpe motif={option.value} couleur={ACCENT_VAR[companion.accent]} />,
          }))}
        />
      ) : null}
      {milestone.kind === 'motif' ? (
        <Segmented
          label="Motif de ta route"
          value={cosmetics.motif}
          onChange={(motif) => setCosmetics({ motif })}
          options={optionsForUnivers(MOTIF_OPTIONS, univers.id).map((o) => ({ value: o.value, label: o.label }))}
        />
      ) : null}
      {milestone.kind === 'tenue' ? (
        <Segmented
          label="Tenue du compagnon"
          value={cosmetics.outfit}
          onChange={(outfit) => setCosmetics({ outfit })}
          options={optionsForUnivers(OUTFIT_OPTIONS, univers.id).map((o) => ({ value: o.value, label: o.label }))}
        />
      ) : null}
    </Card>
  );
}

/** Un palier pas encore ouvert : une invitation, sans compte à rebours. */
function ClosedMilestone({ milestone }: { milestone: Milestone }) {
  const { band } = useAgeUi();
  const parure = useNomParure();
  const companion = useProfileStore((s) => s.companion);
  const copy = milestoneCopy(milestone.kind, companion.name, band, parure);
  return (
    <li className="rounded-card border-2 border-dashed border-line p-4">
      <p className="text-[0.92rem] text-ink-soft">
        <span className="font-semibold text-ink">Avec {milestone.at} tampons</span>, tu peux choisir {copy.title.charAt(0).toLowerCase()}
        {copy.title.slice(1)}.
      </p>
    </li>
  );
}

export function Rewards({ stampCount }: { stampCount: number }) {
  const parure = useNomParure();
  const companion = useProfileStore((s) => s.companion);
  // « Décorer » arrive après le chargement du carnet. Cibler le titre, pas la section
  // entière qui peut dépasser de plusieurs écrans sur un téléphone.
  useReturnToCard('mes-paliers');
  const relevant = relevantMilestones({ parure, companionVisible: companion.visible });
  const open = relevant.filter((m) => isMilestoneOpen(m, stampCount));
  const closed = relevant.filter((m) => !isMilestoneOpen(m, stampCount));

  return (
    <section aria-labelledby="mes-paliers" className="space-y-4">
      <div className="flex items-center gap-2 text-ink">
        <Gift className="size-5 text-accent" aria-hidden="true" />
        <h2 id="mes-paliers" tabIndex={-1} className="scroll-mt-6 text-[1.25rem]">
          Mes décorations
        </h2>
      </div>
      <p className="reading text-[0.92rem] text-ink-soft">
        Plus tu as de tampons, plus tu débloques de décorations. Tu gardes tous tes tampons.
      </p>
      {!companion.visible ? (
        <p className="text-[0.88rem] text-ink-soft">
          Pour retrouver les décorations {de(companion.name)}, affiche-le dans « Mon compagnon ».
        </p>
      ) : null}
      {open.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {open.map((milestone) => (
            <OpenMilestone key={milestone.id} milestone={milestone} />
          ))}
        </div>
      ) : null}
      {closed.length > 0 ? (
        <details className="child-options">
          <summary>Voir les prochaines décorations</summary>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {closed.map(milestone => <ClosedMilestone key={milestone.id} milestone={milestone} />)}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
