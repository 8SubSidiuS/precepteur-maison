'use client';

import { useMemo, useRef, useState } from 'react';
import {
  evaluatePrerequisiteErrorForDetour,
  INVISIBLE_DETOUR_90S_CATALOG,
  type PrerequisiteTopicId,
} from '@/engines/scaffolding-6e/invisible-detour-90s';
import {
  arbitratePassion2080Injection,
  buildPassionThreeLayerMatrix,
  computePassionDviAndWearState,
  type AuthorizedPassionMomentType,
} from '@/engines/scaffolding-6e/passion-weaver-20-80';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Button, Segmented, Toggle } from '@/ui/kit';
import { Callout, KeyValue, Section, Subhead } from '../../blocks';
import { plainText } from '../../format';
import { useChildLabel } from '@/ui/childLabel';
import { de, que } from '@/ui/text';

const TOPIC_LABELS: Record<PrerequisiteTopicId, string> = {
  DECIMAL_CURSOR_SHIFT_X10_100: 'Multiplier par 10 ou 100',
  DECIMAL_SUBTRACTION_ZERO_PADDING: 'Soustraire des décimaux',
  FRENCH_INVERTED_OR_DISTANT_SUBJECT: 'Sujet inversé ou éloigné',
};

/** Au bout de trois habillages passés très vite d'affilée, le moteur réduit l'habillage. */
const MAX_SIMULATED_SKIPS = 3;

const MOMENT_LABELS: Record<AuthorizedPassionMomentType, string> = {
  MOMENT_1_ABSTRACT_CHAPTER_HOOK: 'Début de chapitre',
  MOMENT_2_REAL_BLOCK_ANALOGY: 'Vrai blocage',
  MOMENT_3_HORS_PISTE_EXPLORATION: 'Loisirs',
  ORDINARY_STEP_NEUTRAL_80_PCT: 'Étape ordinaire',
};

/**
 * Deux mécanismes discrets en simulation : le « détour invisible » de 90 secondes quand une base manque,
 * et le dosage des passions (20 % d’univers, 80 % de langage direct) avec son suivi d’usure.
 */
export function DetourPassionsSection() {
  const childName = useChildLabel();
  const passions = usePrecepteurStore((s) => s.passions);
  const directMode = usePrecepteurStore((s) => s.directModeTonightActive);
  const toggleDirect = usePrecepteurStore((s) => s.toggleDirectModeTonight);
  // Les habillages passés très vite sont SIMULÉS ici : le compteur du store n'a pas d'autre écriture que ce bouton, et au
  // troisième il abaissait le dosage choisi par l'enfant (« Souvent, ça m'aide » -> « Juste un peu »), pour de bon.
  const [skips, setSkips] = useState(0);
  const simulateSkip = useRef<HTMLButtonElement>(null);

  const [topic, setTopic] = useState<PrerequisiteTopicId>('DECIMAL_CURSOR_SHIFT_X10_100');
  const [errors, setErrors] = useState(2);
  const [moment, setMoment] = useState<AuthorizedPassionMomentType>('MOMENT_2_REAL_BLOCK_ANALOGY');
  const [narrative, setNarrative] = useState(false);

  const detour = evaluatePrerequisiteErrorForDetour({ topicId: topic, consecutiveErrorsCount: errors });
  const decision = useMemo(
    () =>
      arbitratePassion2080Injection({
        momentType: moment,
        statementHasOwnNarrativeUniverse: narrative,
        directModeTonightActive: directMode,
        passionTurnsAlreadyUsedInSession: 0,
        totalTurnsInSession: 5,
        availableMatrices: passions.map((p) => buildPassionThreeLayerMatrix({ passionName: p.label, expertDetailNote: p.nuance })),
        consecutiveFastSkipsUnder2s: skips,
      }),
    [moment, narrative, directMode, passions, skips]
  );
  const wear = useMemo(
    () =>
      computePassionDviAndWearState({
        passionId: passions[0]?.id ?? 'escalade',
        passionName: passions[0]?.label ?? 'Escalade',
        neutralMedianTtfkMs: 11200,
        passionMedianTtfkMs: 5800,
        consecutiveFastSkipsUnder2s: skips,
        directModeTonightActive: directMode,
        daysSinceLastRenewal: 12,
      }),
    [passions, skips, directMode]
  );

  return (
    <Section
      id="detour-passions"
      title="Petit détour et exemples tirés des passions"
      lead={`Deux aides discrètes. Ces essais montrent ce ${que(childName)} verrait.`}
    >
      <Callout tone="care">
        <p>
          Attention : « Mode direct ce soir » change vraiment la soirée {de(childName)}. Tout le reste est un essai, sans effet sur
          ses choix.
        </p>
      </Callout>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-card border border-line/70 bg-raised p-4">
          <Subhead>Quand une base manque</Subhead>
          <p className="text-[0.85rem] text-ink-soft">
            À la première erreur, Précepteur pense à une étourderie. À la deuxième, il propose un petit rappel de 90 secondes,
            présenté comme une astuce.
          </p>
          <Segmented<PrerequisiteTopicId>
            label="Notion de base"
            value={topic}
            onChange={setTopic}
            options={(Object.keys(INVISIBLE_DETOUR_90S_CATALOG) as PrerequisiteTopicId[]).map((id) => ({
              value: id,
              label: TOPIC_LABELS[id],
            }))}
          />
          <Segmented<number>
            label="Nombre d’erreurs à la suite"
            value={errors}
            onChange={setErrors}
            options={[
              { value: 1, label: '1re erreur' },
              { value: 2, label: '2e erreur' },
            ]}
          />
          <div role="status" aria-live="polite" className="space-y-1.5 rounded-btn bg-bg-deep/40 p-3 text-[0.85rem]">
            <p className="font-semibold text-ink">
              {plainText(detour.detourModule.valorizingBadgeLabel, childName)} · {plainText(detour.detourModule.title, childName)}
            </p>
            <p className="text-ink-soft">{plainText(detour.immediateMessageChild, childName)}</p>
            {detour.shouldOpenInvisibleDetour90s ? (
              <p className="text-ink-soft">
                <span className="font-medium text-ink">Mini-exercice proposé : </span>
                {plainText(detour.detourModule.microPracticeQuestion.prompt, childName)}
              </p>
            ) : null}
          </div>
        </div>

        <div className="space-y-3 rounded-card border border-line/70 bg-raised p-4">
          <Subhead>Exemples tirés des passions</Subhead>
          <p className="text-[0.85rem] text-ink-soft">
            Les passions de votre enfant ne servent d’exemple qu’à quelques moments. Le reste du temps, les phrases sont simples et
            directes. S’il passe vite ces exemples plusieurs fois, il en voit moins.
          </p>
          <Segmented<AuthorizedPassionMomentType>
            label="Moment de la séance"
            value={moment}
            onChange={setMoment}
            options={(Object.keys(MOMENT_LABELS) as AuthorizedPassionMomentType[])
              .filter((id) => id !== 'MOMENT_3_HORS_PISTE_EXPLORATION')
              .map((id) => ({ value: id, label: MOMENT_LABELS[id] }))}
          />
          <Toggle checked={narrative} onChange={setNarrative} label="L’énoncé raconte déjà une histoire" />
          <Toggle checked={directMode} onChange={() => toggleDirect()} label="Mode direct ce soir" description="Change vraiment sa soirée : aucun exemple tiré de ses passions jusqu’à demain." />
          <dl>
            <KeyValue label="Décision">
              {decision.proportionMode === '20_PCT_HIGH_VALUE_PASSION' ? 'Un exemple tiré de ses passions' : 'Des phrases directes'}
            </KeyValue>
            <KeyValue label="Démarrage plus rapide (chiffre inventé)">+{Math.round(wear.dopaminergicVelocityIndexDvi * 100)} %</KeyValue>
            <KeyValue label="Exemples passés très vite (simulés)">{skips} sur 3</KeyValue>
          </dl>
          <p role="status" aria-live="polite" className="rounded-btn bg-bg-deep/40 p-3 text-[0.85rem] text-ink-soft">
            {plainText(decision.generatedMessage, childName)}
          </p>
          {decision.rejectionReasonIfBlocked ? (
            <p className="text-[0.82rem] text-ink-soft">{plainText(decision.rejectionReasonIfBlocked, childName)}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button ref={simulateSkip} size="sm" variant="ghost" onClick={() => setSkips((n) => Math.min(MAX_SIMULATED_SKIPS, n + 1))}>
              Simuler un exemple passé très vite
            </Button>
            {skips > 0 ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSkips(0);
                  // Ce bouton disparaît : le focus va au geste voisin.
                  simulateSkip.current?.focus();
                }}
              >
                Remettre à zéro
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </Section>
  );
}
