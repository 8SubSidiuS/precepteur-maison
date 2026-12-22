'use client';

/**
 * La consigne de l'étape : le verbe en gras, les données en « fluo ».
 * Le catalogue se simplifie sur une ligne ; les consignes importées gardent leurs lignes relues.
 * Lecture choisie au départ du devoir. En mode F5, aucune bulle : une simple carte.
 */

import { AudioLines, Lightbulb } from 'lucide-react';
import { useIsPresent } from 'framer-motion';
import { useLayoutEffect, useMemo, type ReactNode, type Ref } from 'react';
import type { MonoconsigneStep } from '@/ai/schemas/monoconsigne.schema';
import { missionInstructionCue } from '@/engines/learning/instruction-cue';
import { agentInstructionVerb } from '@/shared/agent/mission-instruction';
import { useProfileStore } from '@/stores/useProfileStore';
import { cn } from '@/ui/cn';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { StatementNumberCues } from './StatementNumberCues';
import { Card, CompanionSays, ReadAloudButton, type CompanionMood, type StartReading } from '@/ui/kit';
import { canSpeak } from '@/ui/lib/speech';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';
import { BluffNote, type BluffState } from './BluffNote';
import type { Bluff } from './bluff';
import type { StepDirectives } from './directives';
import { HighlightedText } from './Highlighted';
import { buildSegments, cleanFeedback, displayedMissionInstruction, stripEmoji, type StepPlan } from './text';
import { useKaraoke } from './useKaraoke';

export interface BluffView {
  bluff: Bluff;
  state: BluffState;
}

/** Observe the actual keyed bubble child, including its retained exit; do not block its animation. */
function EngagedInstruction({ text, onEngage, children }: {
  text: string; onEngage?: (text: string) => () => void; children: ReactNode;
}) {
  const present = useIsPresent();
  useLayoutEffect(() => present ? onEngage?.(text) : undefined, [present, onEngage, text]);
  return <>{children}</>;
}

export function Consigne({
  step,
  plan,
  directives,
  mood,
  autoRead,
  bluff,
  onBluffHover,
  showHelpers = true,
  unitTrapSeen = false,
  preserveInstruction = false,
  titleRef,
  stepCount,
  onInstructionEngage,
}: {
  step: MonoconsigneStep;
  plan: StepPlan;
  directives: StepDirectives;
  mood: CompanionMood;
  /** `undefined` = selon l'âge ; `true` = lue tout de suite (l'enfant l'a demandé au départ). */
  autoRead?: StartReading;
  bluff: BluffView | null;
  onBluffHover: (hovering: boolean) => void;
  /** Faux = pas d'indices proactifs (piège d'unité) : mode F5 ou F1. */
  showHelpers?: boolean;
  /** L'étape d'avant donnait déjà la même alerte : un rappel court, pas les mêmes phrases encore une fois. */
  unitTrapSeen?: boolean;
  /** Le plan importé contient déjà une consigne courte relue ; ne pas en supprimer les contraintes. */
  preserveInstruction?: boolean;
  /**
   * Le titre de l'étape (la consigne) peut recevoir le focus : à chaque nouvelle étape, l'écran le lui donne et le lecteur d'écran
   * l'annonce (« Étape 2 sur 4 : … »). Sans lui, le focus tombait sur la page quand « Étape suivante » disparaissait.
   */
  titleRef?: Ref<HTMLParagraphElement>;
  /** Le nombre d'étapes de la mission, pour dire « Étape 2 sur 4 » au lecteur d'écran. */
  stepCount?: number;
  /** Stable local render observer, invoked only while this actual instruction child is present. */
  onInstructionEngage?: (text: string) => () => void;
}) {
  const companionName = useProfileStore((s) => s.companion.name);
  const welcomeTrials = usePrecepteurStore(s => s.welcomeTrials);
  const readAloudOn = useProfileStore((s) => s.readAloudOn);
  const text = displayedMissionInstruction(plan.instructionLine, preserveInstruction);
  const verb = preserveInstruction ? agentInstructionVerb(text) : step.actionVerbDetected;
  const verbs = useMemo(() => verb ? [verb] : [], [verb]);
  const fullInstruction = displayedMissionInstruction(step.planAHighEnergy.instructionLine, preserveInstruction);
  const { segments, located } = useMemo(
    () => buildSegments(text, verbs, step.extractedDataTokens, preserveInstruction),
    [text, verbs, step.extractedDataTokens, preserveInstruction]
  );
  const verbInText = segments.some((segment) => segment.role === 'verb');
  const missingData = step.extractedDataTokens.filter((token) => !located.has(token));
  const karaoke = useKaraoke(text);
  const unitTrap = !step.unitTrapWarning || !showHelpers || directives.compressed ? null
    : unitTrapSeen ? 'Vérifie que tout est bien dans la même unité.' : step.unitTrapWarning;

  const body = (
    <div
      className="space-y-3"
      style={{ lineHeight: directives.lineHeight, letterSpacing: `${directives.letterSpacingEm}em` }}
    >
      <p
        ref={titleRef}
        tabIndex={titleRef ? -1 : undefined}
        // Repère des raccourcis (Entrée valide quand le focus est sur le titre de l'étape, voir `isIdleKeyTarget`).
        data-step-title={titleRef ? '' : undefined}
        data-study-stop="La consigne"
        className={cn('break-words text-[1.15rem] font-medium leading-snug text-ink', titleRef && 'outline-none', preserveInstruction && 'whitespace-pre-wrap')}
      >
        <span className="sr-only">
          Étape {step.stepNumber}
          {stepCount ? ` sur ${stepCount}` : ''} :{' '}
        </span>
        <span
          aria-hidden="true"
          className="mr-2 inline-flex h-8 min-w-8 translate-y-0.5 items-center justify-center whitespace-nowrap rounded-full bg-accent px-2 font-display text-[1rem] text-on-accent"
        >
          {step.stepNumber}{stepCount && stepCount > 1 ? ` / ${stepCount}` : ''}
        </span>
        {verb && !verbInText && !preserveInstruction ? (
          <strong className="mr-2 rounded-md bg-kelp-soft px-2 py-0.5 text-[0.95rem] uppercase tracking-wide text-ink">
            {verb}
          </strong>
        ) : null}
        <ReadingPassage follow text={text} label="Consigne" lineHeightMultiplier={directives.lineHeight}><HighlightedText
          text={text}
          verbs={verbs}
          data={step.extractedDataTokens}
          active={karaoke.active}
          boldData={directives.boldData}
          preserveData={preserveInstruction}
        /></ReadingPassage>
      </p>

      {showHelpers && welcomeTrials.instruction?.useCue && (
        <p className="rounded-btn bg-accent-soft px-3 py-2">{missionInstructionCue(text, verbInText ? verb : null)}</p>
      )}
      {showHelpers && welcomeTrials.length?.useCue && <StatementNumberCues text={text} system="longueur" />}

      {missingData.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="À retenir">
          {missingData.map((token) => (
            <li key={token} className="min-w-0 break-words rounded-md bg-wax-soft px-2 py-1 text-[0.9rem] font-semibold text-ink">
              {preserveInstruction ? token : stripEmoji(token)}
            </li>
          ))}
        </ul>
      ) : null}

      {unitTrap ? (
        <p className="flex items-start gap-2 rounded-card bg-hint-soft px-3 py-2 text-[0.92rem] text-ink">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-hint" aria-hidden="true" />
          <span className="min-w-0 break-words">{cleanFeedback(unitTrap)}</span>
        </p>
      ) : null}

      {fullInstruction && fullInstruction !== text && (
        <details key={step.stepNumber} data-full-instruction="" className="rounded-btn border border-line bg-surface px-3">
          <summary className="tap cursor-pointer py-2 font-medium">Relire la consigne complète</summary>
          <div className="space-y-2 pb-3">
            <p className="reading whitespace-pre-wrap break-words"><ReadingPassage follow text={fullInstruction} label="Consigne complète" /></p>
            <ReadAloudButton text={fullInstruction} about="la consigne complète" />
          </div>
        </details>
      )}

      {bluff ? (
        <BluffNote bluff={bluff.bluff} state={bluff.state} speaker={companionName} onHover={onBluffHover} />
      ) : null}
    </div>
  );

  const karaokeButton =
    readAloudOn && canSpeak() ? (
      <button
        type="button"
        onClick={(event) => {
          // Comme « Lis-moi » : au clic souris ou au doigt, le focus quitte le bouton, et Entrée valide ensuite l'étape au lieu de relancer
          // ou d'arrêter la lecture. Au clavier (détail 0), le focus reste, pour qui navigue sans souris.
          if (event.detail > 0) event.currentTarget.blur();
          karaoke.toggle();
        }}
        className={cn(
          'tap inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-chip border border-line bg-raised px-3 py-1.5 text-left text-[0.8rem] font-medium text-ink-soft transition-colors hover:border-accent hover:text-ink',
          karaoke.playing && 'border-accent bg-accent-soft text-ink'
        )}
      >
        <AudioLines className="size-4" aria-hidden="true" />
        {karaoke.playing ? 'Arrêter' : karaoke.unavailable ? 'Mot à mot indisponible · Réessayer' : 'Mot à mot'}
      </button>
    ) : null;

  const displayedBody = <EngagedInstruction text={text} onEngage={onInstructionEngage}>{body}</EngagedInstruction>;
  if (directives.sanctuary) {
    return (
      <Card tone="raised" className={cn('space-y-3', directives.spotlight && 'ring-4 ring-wax/40')}>
        {displayedBody}
        <div className="flex flex-wrap gap-2">
          <ReadAloudButton text={text} autoRead={autoRead} />
          {karaokeButton}
        </div>
      </Card>
    );
  }

  return (
    <div className={cn(directives.spotlight && 'rounded-card ring-4 ring-wax/40')}>
      <CompanionSays className="step-instruction" mood={mood} text={text} autoRead={autoRead} action={karaokeButton}>
        {displayedBody}
      </CompanionSays>
    </div>
  );
}
