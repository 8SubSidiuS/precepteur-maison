'use client';

import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useIsDemoProfile } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { DEFAULT_TTFK_REFERENCE_MS, type TelemetryObservationSample } from '@/engines/data-intelligence/contextual-zscore';
import { Button, Chip, Toggle } from '@/ui/kit';
import { Callout, EmptyState, Section, Stat } from '../../blocks';
import { cn } from '@/ui/cn';
import { contextVerdictLines, isNominalVerdict } from '../../contextVerdict';
import { formatNumber } from '../../format';
import { SCENARIOS, type ScenarioId } from '../../labels';
import { useChildLabel } from '@/ui/childLabel';
import { useHasObservations } from '../../useHasObservations';

/**
 * La soirée type choisie, retenue AU-DELÀ de l'écran : la simulation écrit dans le store de l'enfant (qui, lui, survit au
 * changement de page), alors qu'un état local du composant était perdu à chaque changement de page. Au retour, les valeurs du
 * scénario restaient affichées comme « celles que le Précepteur utilise en ce moment », sans rappeler qu'elles viennent d'une
 * simulation. On retient donc l'échantillon de télémétrie que le scénario vient d'écrire : tant que c'est encore celui du store,
 * la soirée est simulée ; dès qu'autre chose l'a remplacé (case « sport », remise à zéro, autre enfant), elle ne l'est plus.
 */
let simulated: { id: ScenarioId; sample: TelemetryObservationSample } | null = null;

/**
 * Scénarios de contexte : on simule une soirée type pour voir comment le Précepteur interprète un même signal
 * (démarrage lent) selon le contexte. Modifie l’état courant ; « Remettre à zéro » rétablit une soirée normale.
 */
export function ContextScenariosSection() {
  const childName = useChildLabel();
  const ct = usePrecepteurStore((s) => s.situationalContextCt);
  const sample = usePrecepteurStore((s) => s.latestTelemetrySample);
  const verdict = usePrecepteurStore((s) => s.clinicalVerdict);
  const simulate = usePrecepteurStore((s) => s.simulateClinicalContextScenario);
  const rectify = usePrecepteurStore((s) => s.rectifyContextAsFresh);
  const afterSport = usePrecepteurStore((s) => s.postClimbingActive);
  const toggleAfterSport = usePrecepteurStore((s) => s.togglePostClimbing);
  const [, refresh] = useState(0);
  const last = simulated !== null && simulated.sample === sample ? simulated.id : null;
  // Avant la première étape travaillée, ces mesures sont les valeurs de départ du moteur : les montrer comme celles d'un
  // enfant qu'on n'a jamais vu travailler (« démarrage bien plus rapide que prévu ») reviendrait à les inventer. Elles
  // apparaissent dès qu'une soirée type est choisie (simulation) ou que le Précepteur a observé de vraies séances.
  const observed = useHasObservations();
  const shown = observed || last !== null || afterSport;
  // D'où viennent « Charge de la journée » et « Densité de l'énoncé » ? Le vecteur de contexte d'un vrai profil est bâti sur un
  // emploi du temps posé d'office (5 h de cours, 4 changements de salle, un jeudi à 17 h) et, faute d'énoncé, sur une densité de
  // 0,35 : personne ne les a déclarés ni mesurés. Ils ne sont montrés que s'ils viennent d'une soirée type choisie, de la
  // démonstration (qui porte ses propres valeurs d'exemple) ou, pour la densité, d'un énoncé réellement en cours.
  const demo = useIsDemoProfile();
  const hasStatement = usePrecepteurStore((s) => s.ferryHoldMissions.some((mission) => mission.missionId === s.activeMissionId));
  const dayKnown = demo || last !== null;
  const statementKnown = dayKnown || hasStatement;

  const z = verdict.ttfkContextualZScore;
  const verdictLines = contextVerdictLines(verdict, childName);
  // Hors état nominal, le texte du moteur est la proposition de la règle, pas une observation : on demande à l'enfant si elle lui convient.
  const nominal = isNominalVerdict(verdict);

  return (
    <Section
      id="contextes"
      title="Soirées types"
      lead="Choisissez une soirée inventée pour voir ce que l’écran ferait."
    >
      <Callout tone="care" title="Cet essai change vraiment l’écran de votre enfant">
        <p>
          Faites-le en dehors de ses moments de travail. Le changement dure jusqu’à ce que vous touchiez « Remettre à zéro », plus bas.
        </p>
      </Callout>

      <div role="group" aria-label="Soirées types" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {SCENARIOS.map((scenario) => (
          <button
            key={scenario.id}
            type="button"
            aria-pressed={last === scenario.id}
            onClick={() => {
              simulate(scenario.id);
              simulated = { id: scenario.id, sample: usePrecepteurStore.getState().latestTelemetrySample };
              refresh((n) => n + 1);
            }}
            className={cn(
              'cursor-pointer rounded-card border-2 p-3 text-left transition-colors',
              last === scenario.id ? 'border-accent bg-accent-soft' : 'border-line bg-raised hover:border-ink-faint'
            )}
          >
            <span className="block text-[0.92rem] font-semibold text-ink">{scenario.title}</span>
            <span className="block text-[0.82rem] text-ink-soft">{scenario.detail}</span>
          </button>
        ))}
      </div>

      <div className="rounded-card border border-line/70 bg-raised px-4 py-3.5">
        <Toggle
          checked={afterSport}
          onChange={() => toggleAfterSport()}
          label="Sport juste avant la séance"
          description={`L’écran propose alors à ${childName} de répondre à la voix ou avec des étiquettes. Demandez-lui si cela l’aide : on peut avoir fait du sport sans être fatigué.`}
        />
      </div>

      {/* Choisir une soirée type ou cocher le sport remplace l'interprétation plus bas : la zone d'état, déjà là avant, la redit. */}
      <p role="status" aria-live="polite" className="sr-only">
        {shown
          ? `${last !== null ? `${SCENARIOS.find((scenario) => scenario.id === last)?.title ?? 'Soirée type'}. ` : ''}Pour vous : ${verdictLines.parent}`
          : ''}
      </p>

      {shown ? (
        <>
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
            <Stat
              label="Charge de la journée"
              value={dayKnown ? formatNumber(ct.schoolExecutiveDebtSeds, 2) : '—'}
              hint={
                dayKnown || afterSport
                  ? `Effet supposé du sport (de 0 à 1) : ${formatNumber(ct.postPhysicalActivity.expectedMotorFatigue, 2)}`
                  : 'Journée non renseignée'
              }
            />
            <Stat
              label="Effacements"
              value={`${sample.backspaceMotorNeighborCount ?? '—'} + ${sample.backspaceSemanticBurstCount ?? '—'}`}
              hint={`Fautes de frappe + phrases effacées${sample.pointerWiperSweeps === undefined ? '' : ` · la souris parcourt l’énoncé : ${sample.pointerWiperSweeps}`}`}
            />
            <Stat
              label="Écart au rythme habituel"
              value={sample.ttfkMs === undefined || verdict.ttfkMeasured === false ? '—' : `${z >= 0 ? '+' : ''}${formatNumber(z, 2)}`}
              hint={
                sample.ttfkMs === undefined
                  ? 'Aucun démarrage mesuré pour le moment'
                  : sample.ttfkStepCount === undefined
                    ? `Démarrage pris en compte : ${formatNumber(sample.ttfkMs / 1000, 1)} s`
                    : // Un vrai profil : la médiane des étapes de la soirée, et ce à quoi elle est comparée.
                      `Démarrage sur ${sample.ttfkStepCount} étapes : ${formatNumber(sample.ttfkMs / 1000, 1)} s, contre ${
                        sample.ttfkReferenceMs === undefined
                          ? `${formatNumber(DEFAULT_TTFK_REFERENCE_MS / 1000, 1)} s en général`
                          : `${formatNumber(sample.ttfkReferenceMs / 1000, 1)} s d’habitude`
                      }`
              }
            />
            <Stat
              label="Charge de l’énoncé"
              value={statementKnown ? formatNumber(ct.extrinsicDocumentLoadTcli, 2) : '—'}
              hint={
                statementKnown
                  ? verdict.shouldPenalizeAcademicMastery
                    ? 'Une aide, puis une question éclair 3 jours après'
                    : 'Pas compté comme une notion difficile'
                  : 'Aucun énoncé en cours'
              }
            />
          </div>

          <div className="space-y-2 rounded-card border border-line/70 bg-raised p-4">
            <Chip tone="sea">Ce que l’écran propose</Chip>
            <p className="text-[0.88rem] text-ink-soft">
              <span className="font-medium text-ink">Pour vous : </span>
              {verdictLines.parent}
              {nominal
                ? null
                : ' C’est une règle automatique : elle ne dit pas pourquoi votre enfant a du mal.'}
            </p>
            <p className="text-[0.88rem] text-ink-soft">
              <span className="font-medium text-ink">Ce que voit {childName} : </span>
              {verdictLines.child}
            </p>
            {nominal ? null : (
              <p className="text-[0.88rem] text-ink-soft">
                <span className="font-medium text-ink">À demander à {childName} : </span>
                « Ça t’aide, ou tu préfères autre chose ? »
              </p>
            )}
            <Button size="sm" variant="secondary" icon={<RotateCcw />} onClick={() => {
                // Une soirée simulée avait posé son énergie : on la ramène au repos. Sans simulation, l'énergie déclarée par l'enfant reste.
                rectify(last !== null ? { energy: 'CRUISE_MEDIUM' } : undefined);
                simulated = null;
                refresh((n) => n + 1);
              }}>
              Remettre à zéro
            </Button>
          </div>
          <Callout>
            <p>
              {last !== null
                ? 'Ces valeurs décrivent une soirée simulée.'
                : 'Précepteur utilise ces valeurs en ce moment pour adapter l’écran.'}{' '}
              Ce n’est pas un diagnostic.
              {last !== null
                ? ''
                : sample.ttfkMs === undefined
                  ? // Un vrai profil : aucune valeur de référence n'est montrée, les tirets sont de vraies absences de mesure.
                    ' Un tiret veut dire « pas mesuré ce soir ». Le vrai temps de démarrage est dans le Journal.'
                  : // La démonstration garde ses valeurs d'exemple.
                    ' Le temps de démarrage et les effacements sont des exemples. Le vrai temps de démarrage est dans le Journal.'}
            </p>
          </Callout>
        </>
      ) : (
        <EmptyState>
          Aucune soirée choisie pour l’instant. Touchez une soirée type ci-dessus pour voir ce que l’écran ferait.
        </EmptyState>
      )}
    </Section>
  );
}
