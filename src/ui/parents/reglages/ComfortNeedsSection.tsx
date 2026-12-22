'use client';

import { OUTCOME_LABELS, TRIAL_LABELS, TRIAL_SKILLS } from '@/engines/learning/welcome-trials';
import { isComfortNeedEnabled } from '@/engines/telemetry-n1/universal-vector-6d';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Callout, Section } from '../blocks';
import { CheckRow } from '../fields';
import { COMFORT_NEEDS } from '../labels';
import { useChildLabel } from '@/ui/childLabel';

/**
 * Besoins de confort : des aides qu’on peut activer, décrites par ce qu’elles changent à l’écran.
 * Ce ne sont pas des étiquettes : aucun diagnostic n’est demandé ni enregistré.
 */
export function ComfortNeedsSection() {
  const childName = useChildLabel();
  const trials = usePrecepteurStore(s => s.welcomeTrials);
  const toolkit = usePrecepteurStore((s) => s.multiProfileToolkit);
  const pending = usePrecepteurStore((s) => s.multiProfileToolkit.pendingConfirmation);
  const toggle = usePrecepteurStore((s) => s.toggleNeuroArchetype);
  const confirm = usePrecepteurStore((s) => s.confirmComfortNeed);

  return (
    <Section
      id="confort"
      title="Besoins de confort"
      lead={`Cochez ce qui aide ${childName} au quotidien. Chaque description dit ce que l’aide change, et où. Vos choix restent, même après une séance.`}
    >
      <Callout title="Aucun diagnostic n’est demandé">
        <p>
          Vous cochez des aides, jamais un trouble. Rien n’en est dit à l’enfant. Vos choix sont gardés avec son profil et dans ses
          sauvegardes, où seul le nom de l’aide est écrit. Vous pouvez les changer à tout moment, et même tout décocher : « Mes aides »
          reste disponible dans chaque devoir.
        </p>
      </Callout>
      {TRIAL_SKILLS.some(skill => trials[skill]) && (
        <Callout title="Les essais de la rencontre">
          <p>Voici les petits exercices que votre enfant a essayés à l’accueil. Ils servent seulement à lui proposer une aide, qu’il peut changer dans « Mon confort ».</p>
          <ul className="mt-2 space-y-2">
            {TRIAL_SKILLS.map(skill => {
              const trial = trials[skill];
              if (!trial) return null;
              return <li key={skill}>
                <strong>{TRIAL_LABELS[skill].task}</strong> · {OUTCOME_LABELS[trial.first]}
                {trial.review && trial.review !== 'declined' && ` Deuxième essai, sur un autre exemple · ${OUTCOME_LABELS[trial.review]}`}
                {' '}{trial.useCue ? 'Aide choisie' : 'Aide désactivée'} · {TRIAL_LABELS[skill].cue}.
              </li>;
            })}
          </ul>
        </Callout>
      )}
      {pending.length > 0 && (
        <Callout title="D’anciens réglages restent à confirmer">
          <p>
            Avant, Précepteur ne distinguait pas vos choix et les aides activées automatiquement. Ces aides sont restées cochées.
            Confirmez celles que vous voulez garder, ou décochez les autres.
          </p>
        </Callout>
      )}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {COMFORT_NEEDS.map((need) => {
          const checked = isComfortNeedEnabled(toolkit, need.id);
          const needsConfirmation = pending.includes(need.id);
          const waitsToApply = checked && (need.id === 'DEROULE_PREVISIBLE' || need.id === 'DEFIS_ACCELERES');
          return (
            <div key={need.id}>
              <CheckRow
                checked={checked}
                onChange={() => toggle(need.id)}
                label={need.title}
                description={[
                  need.description,
                  needsConfirmation ? 'Ancien réglage, à confirmer.' : null,
                  needsConfirmation && waitsToApply ? 'Confirmez ce réglage pour afficher cette aide.' : null,
                  need.changesScreen ? null : 'Cocher cette case ne change rien à l’écran.',
                ]
                  .filter(Boolean)
                  .join(' ')}
              />
              {needsConfirmation && (
                <button
                  type="button"
                  className="mt-2 min-h-11 rounded-lg px-3 py-2 text-sm font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2"
                  onClick={() => confirm(need.id)}
                  aria-label={`Confirmer : ${need.title}`}
                >
                  Confirmer ce réglage
                </button>
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
}
