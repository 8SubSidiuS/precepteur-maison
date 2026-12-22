'use client';

/**
 * Le détour de 90 s, présenté comme une « Astuce de pro » (jamais comme une révision de niveau inférieur).
 * Ouvert après une 2e erreur sur un prérequis ; une mini-question en 1 clic, puis retour à l'exercice.
 */

import { ArrowLeft, ArrowRight } from 'lucide-react';
import { PICTOS } from '@/ui/pictos';
import { useState } from 'react';
import {
  sanitizeZeroClassLabelVocabulary,
  type PrerequisiteAttemptDiagnosis,
  type PrerequisiteTopicId,
} from '@/engines/scaffolding-6e/invisible-detour-90s';
import { useAgeUi } from '@/ui/age';
import { Button, Card, Chip } from '@/ui/kit';
import { cn } from '@/ui/cn';
import { cleanFeedback, withoutAnswerSentences } from './text';

function polish(text: string): string {
  return cleanFeedback(sanitizeZeroClassLabelVocabulary(text).sanitizedText);
}

/** Repère visuel concret pour décoder la règle d'un coup d'œil (sans jamais écrire la réponse de l'étape). */
function DetourVisual({ topicId }: { topicId: PrerequisiteTopicId }) {
  if (topicId === 'DECIMAL_CURSOR_SHIFT_X10_100') {
    return (
      <figure
        aria-label="Repère visuel : sens de glissement de la virgule"
        className="grid gap-2 rounded-card border border-line bg-surface p-3 text-sm sm:grid-cols-2"
      >
        <div className="flex items-center justify-between gap-2 rounded-lg border border-kelp/35 bg-kelp-soft/70 px-3 py-2">
          <div>
            <span className="block text-[0.72rem] font-semibold uppercase tracking-wide text-ink-soft">× 10 · grandit</span>
            <span className="font-display text-base text-ink">2,8 → 28</span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-chip bg-raised px-2 py-0.5 text-xs font-semibold text-ink">
            droite <ArrowRight className="size-3.5" aria-hidden="true" />
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-lg border border-cap/35 bg-cap-soft/70 px-3 py-2">
          <div>
            <span className="block text-[0.72rem] font-semibold uppercase tracking-wide text-ink-soft">÷ 10 · rétrécit</span>
            <span className="font-display text-base text-ink">28 → 2,8</span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-chip bg-raised px-2 py-0.5 text-xs font-semibold text-ink">
            <ArrowLeft className="size-3.5" aria-hidden="true" /> gauche
          </span>
        </div>
      </figure>
    );
  }
  if (topicId === 'DECIMAL_SUBTRACTION_ZERO_PADDING') {
    return (
      <figure
        aria-label="Repère visuel : aligner les virgules en ajoutant un zéro"
        className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-3 text-sm"
      >
        <div className="space-y-1">
          <p className="font-semibold text-ink">1. Aligne les virgules</p>
          <p className="text-ink-soft">2. Ajoute « ,0 » en haut pour remplir la case vide</p>
        </div>
        <div className="rounded-lg border border-line bg-raised px-3.5 py-2 font-display text-base tabular-nums text-ink" aria-hidden="true">
          <div className="grid grid-cols-[1.2rem_1rem_1rem_0.7rem_1.5rem] items-center text-center">
            <span />
            <span>2</span>
            <span>0</span>
            <span className="font-bold text-accent-deep">,</span>
            <span className="rounded border-2 border-dashed border-accent bg-accent-soft px-1 font-bold text-ink">0</span>
          </div>
          <div className="grid grid-cols-[1.2rem_1rem_1rem_0.7rem_1.5rem] items-center border-b-2 border-ink/60 pb-0.5 text-center">
            <span className="text-ink-soft">−</span>
            <span />
            <span>1</span>
            <span className="font-bold text-accent-deep">,</span>
            <span>5</span>
          </div>
          <div className="grid grid-cols-[1.2rem_1rem_1rem_0.7rem_1.5rem] items-center pt-0.5 text-center text-kelp">
            <span>=</span>
            <span>1</span>
            <span>8</span>
            <span className="font-bold">,</span>
            <span>5</span>
          </div>
        </div>
      </figure>
    );
  }
  return (
    <figure
      aria-label="Repère visuel : encadrer le vrai sujet avec C’est et qui"
      className="space-y-2 rounded-card border border-line bg-surface p-3 text-sm"
    >
      <div className="flex flex-wrap items-center gap-1.5 text-ink">
        <span className="rounded-md border border-kelp/50 bg-kelp-soft px-2 py-0.5 font-semibold">Le chat</span>
        <span className="rounded-md border border-dashed border-line px-2 py-0.5 text-ink-soft">loin des oiseaux</span>
        <ArrowRight className="size-4 text-ink-soft" aria-hidden="true" />
        <span className="rounded-md border border-cap/40 bg-cap-soft px-2 py-0.5 font-semibold">bondit</span>
      </div>
      <p className="text-xs text-ink-soft">
        Test : <strong className="text-ink">« C’est</strong> le chat <strong className="text-ink">qui</strong> bondit <strong className="text-ink">»</strong> (ce ne sont pas les oiseaux).
      </p>
    </figure>
  );
}

export function DetourCard({
  diagnosis,
  answerForms,
  onBack,
}: {
  diagnosis: PrerequisiteAttemptDiagnosis;
  /** Formes de la réponse de l'étape : l'astuce ne doit jamais l'écrire. */
  answerForms: string[];
  onBack: () => void;
}) {
  const { maxChoices } = useAgeUi();
  const [chosen, setChosen] = useState<string | null>(null);
  const detour = diagnosis.detourModule;
  const question = detour.microPracticeQuestion;
  const options = question.options.slice(0, Math.max(maxChoices, 3));
  const picked = options.find((option) => option.id === chosen);
  const [title, subtitle] = polish(detour.title).split(/\s*\((.*)\)\s*$/u);

  return (
    <Card tone="lilac" className="space-y-3.5 p-4.5" role="group" aria-label="Astuce de pro">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="lilac" icon={PICTOS.astuce}>
          Astuce de pro
        </Chip>
        <span className="text-[0.82rem] text-ink-soft">Une minute, pas plus</span>
      </div>
      <div>
        <h3 className="font-display text-[1.15rem] text-ink">{title}</h3>
        {subtitle ? <p className="text-[0.88rem] text-ink-soft">{subtitle}</p> : null}
      </div>
      <DetourVisual topicId={detour.id} />
      <p className="text-[0.98rem] leading-relaxed text-ink">
        {withoutAnswerSentences(polish(detour.interactiveRuleExplanation), answerForms)}
      </p>

      <div className="flex flex-col gap-2.5 rounded-card bg-raised/80 p-3.5">
        <p className="font-semibold text-ink">{polish(question.prompt)}</p>
        <div role="radiogroup" aria-label="Ta réponse à la mini-question" className="flex flex-wrap gap-2">
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={chosen === option.id}
              onClick={() => setChosen(option.id)}
              className={cn(
                'tap cursor-pointer rounded-btn border-2 px-4 py-2 text-left text-[0.95rem] font-medium text-ink transition-colors',
                chosen === option.id ? 'border-accent bg-accent-soft' : 'border-line bg-raised hover:border-ink-faint'
              )}
            >
              {polish(option.label)}
            </button>
          ))}
        </div>
        {/* La zone vive est toujours là, avant son texte (créée avec lui, il ne serait pas annoncé) ; vide, elle ne prend aucune place. */}
        <div role="status" aria-live="polite" className="empty:sr-only">
          {picked && !picked.isCorrect ? (
            <p className="rounded-card bg-hint-soft px-3 py-2 text-[0.9rem] text-ink">
              Pas tout à fait : relis l’astuce au-dessus, et choisis une autre réponse.
            </p>
          ) : null}
          {picked?.isCorrect ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-semibold text-ink">{polish(question.victoryFeedback)}</p>
              <Button variant="soft" size="sm" onClick={onBack}>
                Retour à l’exercice
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
