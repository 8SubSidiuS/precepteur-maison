'use client';

import { useRef, useState } from 'react';
import { evaluateAntiSpoonfeedingQuadrant, type AntiSpoonfeedingDecision } from '@/engines/scaffolding-6e/fading-4-stages';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Button, Segmented } from '@/ui/kit';
import { Callout, Section, Subhead } from '../../blocks';
import { plainText, plural } from '../../format';
import { CRAN_EFFECT_NOTE, cranText, FATIGUE_HEADLINES } from '../../labels';
import { de } from '@/ui/text';
import { useChildLabel } from '@/ui/childLabel';

const DURATIONS = [6, 10, 22];

const QUADRANTS = [
  { fluid: true, flash: true, title: 'Exercice facile, Défi Flash réussi', detail: 'Tout va bien. Voyez si cela marche aussi sur un autre exercice.' },
  { fluid: true, flash: false, title: 'Exercice facile, Défi Flash raté', detail: 'Cherchez ce qui manque avant de proposer une aide.' },
  { fluid: false, flash: true, title: 'Exercice difficile, Défi Flash réussi', detail: 'La notion est peut-être là : écrire ou taper a pu gêner.' },
  { fluid: false, flash: false, title: 'Exercice difficile, Défi Flash raté', detail: 'Demandez quelle aide serait utile pour reprendre.' },
] as const;

/**
 * Deux simulateurs : le régulateur de fatigue du soir (pause mouvement, fin de séance en douceur), qui agit sur la durée de la séance en
 * cours, et la matrice qui décide quand retirer ou remettre de l’aide. Celle-ci est une VRAIE simulation : elle part du cran d’aide
 * enregistré mais calcule dans le composant, sans rien écrire. Avant, ses quatre boutons appelaient l’action réelle
 * (`recordFlashAndExerciseFluidityForFading`) : trois clics sur « fluide, flash réussi » baissaient pour de bon le niveau d’aide de
 * l’enfant (cran et série enregistrés, repris dans les prochaines séances et dans la courbe « Niveau d’aide dans les étapes »).
 * Elle montre la matrice historique du moteur (sans `observationScope`) : un vrai Défi Flash, lui, n’est plus qu’une observation et
 * ne change ni le cran, ni le palier, ni les aides d’accès (Tome 12 P0) ; le cran se choisit dans « Niveau d’aide ».
 */
export function SimulatorsSection() {
  const childName = useChildLabel();
  const elapsed = usePrecepteurStore((s) => s.elapsedSessionMinutes);
  const fatigue = usePrecepteurStore((s) => s.eveningFatigueDecision);
  const setElapsed = usePrecepteurStore((s) => s.updateSessionElapsedMinutes);
  const realCran = usePrecepteurStore((s) => s.activeIntraStepCran);
  const realStreak = usePrecepteurStore((s) => s.consecutiveAuthenticWinsAtCran);
  // La simulation en cours : cran et série simulés, et la dernière décision. `null` : on part du cran réel.
  const [simulated, setSimulated] = useState<{ cran: typeof realCran; streak: number; decision: AntiSpoonfeedingDecision } | null>(null);
  const cran = simulated?.cran ?? realCran;
  const simulate = (wasExerciseFluid: boolean, wasFlash15sPassed: boolean) => {
    const streak = simulated?.streak ?? realStreak;
    const decision = evaluateAntiSpoonfeedingQuadrant({
      currentCran: cran,
      wasExerciseFluid,
      wasFlash15sPassed,
      consecutiveAuthenticWinsAtCurrentCran: streak,
    });
    // Même règle que l'action réelle : la série repart à zéro quand le cran change ou que la situation n'est pas « apprentissage authentique ».
    const nextStreak = decision.quadrant === 'QUADRANT_1_AUTHENTIC_LEARNING' ? (decision.nextCran !== cran ? 0 : streak + 1) : 0;
    setSimulated({ cran: decision.nextCran, streak: nextStreak, decision });
  };
  const lastDecision = simulated?.decision ?? null;
  // « Repartir du niveau réel » disparaît quand on l'active : le focus va à la première situation, pas à la page.
  const firstSituation = useRef<HTMLButtonElement>(null);

  return (
    <Section
      id="simulateurs"
      title="Simulateurs"
      lead="Choisissez une situation et lisez ce que Précepteur ferait."
    >
      <Callout tone="care" title="La première partie change vraiment la séance en cours">
        <p>
          Si vous changez la durée ci-dessous, la séance {de(childName)} change aussi. Faites-le en dehors de ses moments de travail.
          Le compte repart de zéro après 45 minutes sans devoir ouvert. La partie « Quand retirer de l’aide ? » est un essai, sans
          effet sur ses réglages.
        </p>
      </Callout>

      <div className="space-y-3">
        <Subhead>Quand proposer une pause ?</Subhead>
        {/* La valeur réelle de la soirée (37 minutes après une vraie séance) n'est pas l'une des trois durées proposées : avant, « 6 minutes »
            restait coché alors que la décision affichée dépendait de 37 minutes. Aucune durée n'est cochée tant que la soirée ne
            correspond pas à l'une d'elles, et la durée prise en compte est écrite. */}
        <Segmented<number>
          label="Durée de la séance en cours"
          value={elapsed}
          onChange={setElapsed}
          options={DURATIONS.map((minutes) => ({ value: minutes, label: `${minutes} minutes` }))}
        />
        <p className="text-[0.82rem] text-ink-soft">
          Durée prise en compte : {elapsed} {plural(elapsed, 'minute', 'minutes')}.
        </p>
        {/* Changer la durée change la décision affichée : la zone d'état, déjà là, l'annonce. */}
        <div role="status" aria-live="polite" className="space-y-1.5 rounded-card border border-line/70 bg-raised p-4">
          <p className="text-[0.95rem] font-semibold text-ink">{FATIGUE_HEADLINES[fatigue.action]}</p>
          <p className="text-[0.86rem] text-ink-soft">{plainText(fatigue.whyTraceParent, childName)}</p>
          {fatigue.movementBreakProposal ? (
            <p className="rounded-btn bg-kelp-soft p-2.5 text-[0.86rem] text-ink">
              <span className="font-semibold">{plainText(fatigue.movementBreakProposal.title, childName)} : </span>
              {plainText(fatigue.movementBreakProposal.instruction, childName)}
            </p>
          ) : null}
          {fatigue.fastLandingMessageChild ? (
            <p className="rounded-btn bg-hint-soft p-2.5 text-[0.86rem] text-ink">
              <span className="font-semibold">Message à {childName} : </span>
              {plainText(fatigue.fastLandingMessageChild, childName)}
            </p>
          ) : null}
        </div>
      </div>

      <div className="space-y-3">
        <Subhead>Quand retirer de l’aide ?</Subhead>
        <p className="text-[0.86rem] text-ink-soft">
          Cet essai montre une règle pour aider ni trop, ni trop peu.{' '}
          {simulated ? 'Aide dans l’essai' : 'Aide actuelle dans une étape'} : <strong className="text-ink">{cranText(cran)}</strong>.
          {simulated ? ` Le vrai réglage ${de(childName)} n’a pas bougé : ${cranText(realCran)}.` : ''} Un vrai Défi Flash ne change pas le
          niveau d’aide : c’est vous qui le choisissez.
        </p>
        <p className="text-[0.82rem] text-ink-soft">{CRAN_EFFECT_NOTE}</p>
        {simulated ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSimulated(null);
              firstSituation.current?.focus();
            }}
          >
            Repartir du vrai réglage
          </Button>
        ) : null}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {QUADRANTS.map((quadrant, index) => (
            <Button
              key={quadrant.title}
              ref={index === 0 ? firstSituation : undefined}
              variant="secondary"
              block
              className="justify-start py-2.5 text-left"
              onClick={() => simulate(quadrant.fluid, quadrant.flash)}
            >
              <span className="block text-[0.9rem] font-semibold">{quadrant.title}</span>
              <span className="block text-[0.8rem] font-normal text-ink-soft">{quadrant.detail}</span>
            </Button>
          ))}
        </div>
        {/* La zone d'état existe avant la première décision (vide) : insérée avec son contenu, elle n'était pas annoncée de façon fiable. */}
        <div role="status" aria-live="polite">
          {lastDecision ? (
            <div className="space-y-1 rounded-card border border-line/70 bg-raised p-4">
              <p className="text-[0.92rem] font-semibold text-ink">{plainText(lastDecision.feedbackChild, childName)}</p>
              <p className="text-[0.84rem] text-ink-soft">{plainText(lastDecision.whyTraceParent, childName)}</p>
              {lastDecision.quadrant === 'QUADRANT_1_AUTHENTIC_LEARNING' || lastDecision.quadrant === 'QUADRANT_3_PURE_MECHANICAL_OVERLOAD' ? (
                <p className="text-[0.84rem] text-ink-soft">Cela ne prouve pas que la notion est acquise.</p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </Section>
  );
}
