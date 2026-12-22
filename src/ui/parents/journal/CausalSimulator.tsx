'use client';

import { useMemo, useState } from 'react';
import { evaluateFactorialCausalDecomposition, MODEL_WORD_THRESHOLD } from '@/engines/data-intelligence/causal-inference-n1';
import { Card, Meter, Segmented, Toggle } from '@/ui/kit';
import { Callout, Section } from '../blocks';

type Fatigue = 'low' | 'medium' | 'high';
const FATIGUE_VALUES: Record<Fatigue, number> = { low: 0.25, medium: 0.5, high: 0.78 };

/**
 * Simulateur « et si ? » : l’effet d’un énoncé long, de la fatigue et des aides (puces, lecture vocale)
 * sur les chances de réussite estimées. Pure simulation : rien n’est mesuré ni enregistré.
 */
export function CausalSimulator() {
  const [words, setWords] = useState(42);
  const [support, setSupport] = useState(false);
  const [fatigue, setFatigue] = useState<Fatigue>('medium');

  const result = useMemo(
    () =>
      evaluateFactorialCausalDecomposition({
        conceptMasteryTheta: 1.85,
        statementWordCount: words,
        hasAudioTtsOrBulletSlicing: support,
        contextualFatigueK: FATIGUE_VALUES[fatigue],
        hasActivePassionMetaphor: true,
      }),
    [words, support, fatigue]
  );

  // Avec l'aide cochée, le moteur calcule la première ligne AVEC l'aide : l'appeler « sans aide » serait faux (les deux lignes
  // sont alors égales, l'écart est nul).
  // Arrondi à l’unité, et l’écart compté sur les nombres affichés : « 15,4 % » passait pour une mesure, alors que l’exercice est inventé.
  const before = Math.round(result.predictedSuccessProbabilityRaw);
  const after = Math.round(result.predictedSuccessProbabilityWithIntervention);
  const gap = after - before;
  const currentLabel = support ? 'Chances de réussite, aide déjà active' : 'Chances de réussite, sans aide';

  return (
    <Section
      id="simulateur"
      title="Et si l’énoncé était plus court ?"
      lead="Prenez un exercice inventé. Changez la longueur, la fatigue ou l’aide, et regardez comment les chances de réussite bougent."
    >
      <Callout tone="care" title="Comment lire cet exemple">
        <p>Ces chiffres ne parlent pas de votre enfant. Ils viennent d’une formule, la même pour toutes les familles, qui n’utilise pas ses séances.</p>
      </Callout>

      {/* Deux colonnes selon la largeur du bloc (conteneur, en rem), pas celle de la fenêtre : sur une tablette de 1 024 px, texte à 125 %
          et style 6-8 ans, la barre latérale prend 446 px et la seconde colonne sortait de la carte de 28 px. */}
      <div className="@container">
        <div className="grid grid-cols-1 gap-4 @min-[36rem]:grid-cols-[1fr_1.1fr]">
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-[0.88rem] font-medium text-ink">Longueur de l’énoncé</p>
              <Segmented<number>
                label="Longueur de l’énoncé"
                value={words}
                onChange={setWords}
                options={[
                  { value: 24, label: 'Court · 24 mots' },
                  { value: 42, label: 'Long · 42 mots' },
                ]}
              />
              <p className="text-[0.8rem] text-ink-soft">Dans ce calcul, un énoncé est long au-delà de {MODEL_WORD_THRESHOLD} mots.</p>
            </div>
            <div className="space-y-2">
              <p className="text-[0.88rem] font-medium text-ink">Fatigue dans l’exemple</p>
              <Segmented<Fatigue>
                label="Fatigue dans l’exemple"
                value={fatigue}
                onChange={setFatigue}
                options={[
                  { value: 'low', label: 'Légère' },
                  { value: 'medium', label: 'Moyenne' },
                  { value: 'high', label: 'Forte' },
                ]}
              />
            </div>
            <Toggle
              checked={support}
              onChange={setSupport}
              label="Énoncé déjà découpé, lu à voix haute"
              description="Imagine que l’aide est déjà là : il n’y a alors plus d’écart entre les deux résultats."
            />
          </div>

          <div className="space-y-3">
            <Card tone="plain" className="space-y-2 bg-raised p-4">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-[0.88rem] text-ink-soft">{currentLabel}</p>
                <p className="font-display text-[1.4rem] text-ink">environ {before} sur 100</p>
              </div>
              <Meter value={result.predictedSuccessProbabilityRaw} tone="cap" label={support ? 'Aide déjà active' : 'Sans aide'} />
              <div className="flex items-baseline justify-between gap-2 pt-1">
                <p className="text-[0.88rem] text-ink-soft">Chances de réussite, énoncé découpé et lu à voix haute</p>
                <p className="font-display text-[1.4rem] text-ink">
                  environ {after} sur 100
                </p>
              </div>
              <Meter value={result.predictedSuccessProbabilityWithIntervention} tone="kelp" label="Avec aides" />
              <p className="text-[0.82rem] text-ink-soft">
                Écart entre les deux : {gap > 0 ? '+' : ''}
                {gap} {gap >= 2 ? 'points' : 'point'}.
              </p>
            </Card>
            {/* Changer la longueur, la fatigue ou l'aide remplace les chiffres plus bas : la zone d'état, déjà là, les redit en une phrase. */}
            <p role="status" aria-live="polite" className="sr-only">
              {currentLabel} : environ {before} sur 100. Chances de réussite, énoncé découpé et lu à voix haute : environ {after} sur 100.
              Écart entre les deux : {gap > 0 ? '+' : ''}
              {gap} {gap >= 2 ? 'points' : 'point'}.
            </p>
            <p className="reading text-[0.88rem] leading-relaxed text-ink-soft">
              {support ? 'L’aide est active dans les deux cas : le résultat est donc le même.' : result.causalExplanationFr}
            </p>
          </div>
        </div>
      </div>
    </Section>
  );
}
