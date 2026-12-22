'use client';

/**
 * « Voir l'énoncé complet » : le texte brut du devoir, avec les verbes d'action et les données surlignés.
 * Au palier 1 (le plus guidé), les ciseaux montrent « où je coupe » pendant 5 secondes à l'ouverture.
 * Le plan personnel reste éditable à tous les paliers, avec une proposition facultative (Tome 12, P1).
 */

import { Scissors } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { isComfortNeedEnabled } from '@/engines/telemetry-n1/universal-vector-6d';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { cn } from '@/ui/cn';
import { Button, Chip, Sheet } from '@/ui/kit';
import { HighlightedText } from './Highlighted';
import { ActiveDecomposition } from './ActiveDecomposition';
import { StatementNumberCues } from './StatementNumberCues';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';
import { ReadingSettingsButton } from '@/ui/reading/ReadingSettingsButton';

const CUTS_MS = 5000;

function DecompositionDetails({ mission }: { mission: SlicedHomeworkMission }) {
  const [isOpen, setIsOpen] = useState(() => {
    const saved = usePrecepteurStore.getState().decompositionPlans[mission.missionId]?.plan;
    return Boolean(
      saved &&
      saved.sourceText === mission.rawStatementText &&
      (saved.steps.length > 0 ||
        saved.selectedDataIds.length > 0 ||
        saved.explanation.trim().length > 0 ||
        saved.items.some((item) => item.id.startsWith('custom-')))
    );
  });

  return (
    <details
      open={isOpen}
      onToggle={(event) => setIsOpen(event.currentTarget.open)}
      className="rounded-card border border-line/70 bg-surface px-4 py-2"
    >
      <summary className="tap flex min-h-11 cursor-pointer items-center text-[0.95rem] font-medium text-ink-soft hover:text-ink">
        Préparer mon plan d’étapes (facultatif)
      </summary>
      <div className="pb-2 pt-3">
        <ActiveDecomposition mission={mission} />
      </div>
    </details>
  );
}

export function StatementViewer({
  open,
  onClose,
  mission,
  lineHeight,
  letterSpacingEm,
}: {
  open: boolean;
  onClose: () => void;
  mission: SlicedHomeworkMission;
  lineHeight: number;
  letterSpacingEm: number;
}) {
  const tier = usePrecepteurStore((s) => s.activeAutonomyTier);
  const welcomeLengths = usePrecepteurStore(s => s.welcomeTrials.length?.useCue);
  const numberCues = usePrecepteurStore((s) => isComfortNeedEnabled(s.multiProfileToolkit, 'REPERES_NOMBRES'));
  const recordStatementPointerX = usePrecepteurStore((s) => s.recordStatementPointerX);
  const [cuts, setCuts] = useState(false);
  const lastMoveAt = useRef(0);

  // Une seule minuterie à la fois : un « Revoir les étapes » pendant les 5 premières secondes (ou un 2e clic)
  // ne doit pas se faire effacer par la minuterie précédente.
  const cutsTimer = useRef<number | null>(null);
  const showCutsForAWhile = useCallback(() => {
    if (cutsTimer.current !== null) window.clearTimeout(cutsTimer.current);
    setCuts(true);
    cutsTimer.current = window.setTimeout(() => {
      cutsTimer.current = null;
      setCuts(false);
    }, CUTS_MS);
  }, []);
  const hideCuts = useCallback(() => {
    if (cutsTimer.current !== null) window.clearTimeout(cutsTimer.current);
    cutsTimer.current = null;
    setCuts(false);
  }, []);

  // Palier 1 : les ciseaux apparaissent 5 secondes à l'ouverture, puis s'effacent.
  useEffect(() => {
    if (!open || tier !== 1) {
      hideCuts();
      return;
    }
    showCutsForAWhile();
    return hideCuts;
  }, [open, tier, showCutsForAWhile, hideCuts]);

  return (
    <Sheet open={open} onClose={onClose} title="L’énoncé complet" size="lg">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <ReadingSettingsButton inline />
          <Chip tone="kelp">Verbes d’action</Chip>
          <Chip tone="wax">Données</Chip>
          {tier === 1 ? (
            <Button variant="ghost" size="sm" icon={<Scissors />} onClick={showCutsForAWhile}>
              {cuts ? 'Voici les étapes' : 'Revoir les étapes'}
            </Button>
          ) : null}
        </div>
        <p
          className={cn('reading text-[1.05rem] text-ink', mission.aidsSource === 'agent' && 'whitespace-pre-wrap break-words')}
          style={{ lineHeight, letterSpacing: `${letterSpacingEm}em` }}
          onPointerMove={(event) => {
            const now = performance.now();
            if (now - lastMoveAt.current < 60) return;
            lastMoveAt.current = now;
            recordStatementPointerX(event.clientX);
          }}
        >
          <ReadingPassage text={mission.rawStatementText} label="Énoncé complet" lineHeightMultiplier={lineHeight}><HighlightedText
            text={mission.rawStatementText}
            verbs={mission.detectedActionVerbs}
            data={mission.highlightedDataTokens}
            showCuts={cuts}
            preserveData={mission.aidsSource === 'agent'}
          /></ReadingPassage>
        </p>
        {open && (numberCues || welcomeLengths) ? <StatementNumberCues text={mission.rawStatementText} system={numberCues ? undefined : 'longueur'} /> : null}
        {open ? <DecompositionDetails key={`${mission.missionId}:${mission.rawStatementText}`} mission={mission} /> : null}
      </div>
    </Sheet>
  );
}
