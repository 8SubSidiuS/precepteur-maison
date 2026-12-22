'use client';

/**
 * Le départ : une phrase pour savoir où on va, une première action en 1 clic sans aucun risque d'échec
 * (les « 10 premières secondes zéro clavier »), puis « C'est parti ».
 */

import { DiscoveryPrompt } from '@/ui/memory/Discovery';
import { ChevronDown, FileText, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { hasReviewedParentAnswerKey } from '@/engines/parent-preparation/answer-key';
import { getOwnHomeworkStartQuestion, hookUniversOf, isHomeworkWithoutKnownSolution, OWN_HOMEWORK_PASSION_HOOK } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { Button, Card, Chip, Eyebrow, Kbd, ReadAloudButton, SubjectBadge } from '@/ui/kit';
import { navigateRadios } from '@/ui/kit/Controls';
import { canSpeak } from '@/ui/lib/speech';
import { REMOTE_BUTTONS } from '@/ui/shell/RemoteDock';
import { PICTOS } from '@/ui/pictos';
import { guillemets } from '@/ui/text';
import { useUnivers } from '@/ui/univers';
import type { StepDirectives } from './directives';
import { StatementViewer } from './StatementViewer';
import { cleanBallparkPrompt, cleanFeedback, cleanHook } from './text';
import { isIdleKeyTarget, isSheetOpen } from '@/ui/bienvenue/keys';
import { shortcutIndex, shortcutKey } from './useStepShortcuts';
import { heroTitle } from './title';
import { MissionDates } from './MissionDates';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';
import { ReadingSettingsButton } from '@/ui/reading/ReadingSettingsButton';

export interface StartOptions {
  /** L'enfant a demandé que la première consigne soit lue à voix haute. */
  listenFirst?: boolean;
}

export function IntroScreen({
  before,
  mission,
  directives,
  announceBluff,
  onStart,
}: {
  before?: ReactNode;
  mission: SlicedHomeworkMission;
  directives: StepDirectives;
  /** Annonce loyale du Mode Détective (seulement si le jeu est autorisé aujourd'hui). */
  announceBluff: boolean;
  onStart: (options: StartOptions) => void;
}) {
  const { band, maxChoices } = useAgeUi();
  const play = useUiSound();
  const readAloudOn = useProfileStore((s) => s.readAloudOn);
  const dosage = usePrecepteurStore((s) => s.passionDosageMode);
  const directTonight = usePrecepteurStore((s) => s.directModeTonightActive);
  const toggleDirectModeTonight = usePrecepteurStore((s) => s.toggleDirectModeTonight);
  const [ballpark, setBallpark] = useState<string | null>(null);
  const automatic = useProfileStore(s => s.autoReadOn);
  const [listenOverride, setListenFirst] = useState<boolean>();
  const [statementOpen, setStatementOpen] = useState(false);
  const closeStatement = useCallback(() => setStatementOpen(false), []);

  const discovery = mission.answerMode === 'verified_key' && mission.homeworkMode !== 'organize_only' &&
    !directTonight && !directives.compressed && !directives.planB && !directives.sanctuary && !directives.zen
    ? mission.steps.find(s=>s.stepKind==='answer' && s.discovery)?.discovery : undefined;
  const firstStep = mission.steps[0];
  const ownHomework = isHomeworkWithoutKnownSolution(mission);
  // Les anciens devoirs enregistrés peuvent encore porter l'estimation générique : aucune n'est évaluée sans connaître le problème.
  const check = firstStep.ballparkCheck && ownHomework ? getOwnHomeworkStartQuestion() : firstStep.ballparkCheck;
  const startQuestionLabel = ownHomework ? 'Une astuce si tu veux' : 'Pour t’entraîner si tu veux';
  const options = useMemo(() => (check && !discovery ? check.options.slice(0, maxChoices) : []), [check, maxChoices, discovery]);
  const picked = options.find((option) => option.id === ballpark);
  // Préparation facultative, à écouter sur demande.
  const ballparkPrompt = check ? cleanBallparkPrompt(check.prompt) : '';

  // Une accroche est écrite pour UN univers : le bateau pour la traversée (un voilier pour le devoir saisi), l'escalade pour la falaise
  // (la mission d'Ulysse). Elle n'a de sens que pour une enfant dont l'univers est celui-là. Aux autres, elle parle d'un monde qui n'est
  // pas dessiné à côté d'elle : on ne la montre pas (et une accroche d'univers inconnu non plus).
  const univers = useUnivers();
  const hookFitsChild = hookUniversOf(mission) === univers.id;
  const hook = mission.passion20PercentHook && hookFitsChild ? cleanHook(ownHomework ? OWN_HOMEWORK_PASSION_HOOK : mission.passion20PercentHook) : null;
  const direct = dosage === 'SOBRE_NEUTRE' || directTonight;
  const showHook = !discovery && Boolean(hook) && !direct && !directives.compressed && !directives.sanctuary && !directives.zen;
  // Le bouton F6 de la télécommande porte son nom (« Une erreur ? », « C’est faux ! » aux 6-8 ans) : le texte le dit tel qu'il est écrit dessus.
  const bluffButtonLabel = REMOTE_BUTTONS.find((button) => button.key === 'F6')?.label[band] ?? '';
  const canListen = readAloudOn && canSpeak();
  const listenFirst = listenOverride ?? (!!discovery && automatic);
  const firstChoice = !directives.zen && (!check || discovery) && canListen ? listenFirst : undefined;
  const stepCount = mission.steps.length;

  // Les amorces ne s'annoncent que si chaque étape du plan affiché en a une (une étape d'organisation n'en promet pas), et seulement là où
  // l'étape l'écrit dans le champ : ni un devoir saisi, ni un devoir préparé avec un parent (son amorce y est une suggestion à insérer).
  const startersWritten = mission.sourceOrigin !== 'PARENT_CLAUDE_REVIEWED' &&
    (!isHomeworkWithoutKnownSolution(mission) || mission.aidsSource === 'agent');
  const allResponsesStarted = startersWritten && mission.steps.every((step) =>
    step.stepKind !== 'check' && Boolean((directives.planB ? step.planBBivouac : step.planAHighEnergy).preFilledStarter.trim())
  );
  // Aux crans E1 à E3, l'amorce existe mais ne s'affiche qu'à la demande (hors duel F3, qui la montre tout de suite).
  const starterOnRequest = allResponsesStarted && !directives.duel &&
    (['E1', 'E2', 'E3'] as const).some((cran) => cran === directives.pedagogicalCran);
  const count = stepCount === 1 ? 'Une seule étape.' :
    band === 'explorateur' ? `${stepCount} petites étapes.` :
    band === 'pilote' ? `${stepCount} étapes.` : `${stepCount} étapes à faire dans l’ordre.`;
  const lead = !allResponsesStarted ? count : starterOnRequest
    ? `${count} Tu peux demander de l’aide pour commencer ta réponse.`
    : `${count} Le début de ${stepCount === 1 ? 'ta réponse' : 'chaque réponse'} est déjà écrit.`;
  const hookContent = showHook ? (
    <Card tone="tinted" className="flex items-start gap-3 p-4">
      <span className="mt-0.5 shrink-0 text-accent-deep [&>svg]:size-5" aria-hidden="true">
        {PICTOS.passions}
      </span>
      <div className="min-w-0 space-y-2">
        <p className="text-[1rem] leading-relaxed text-ink"><ReadingPassage text={hook ?? ''} label="Présentation" /></p>
        <Button variant="ghost" size="sm" onClick={toggleDirectModeTonight}>
          {directives.literalPhrasing ? 'Masquer cet exemple pour ce soir' : 'Cacher cet exemple ce soir'}
        </Button>
      </div>
    </Card>
  ) : null;

  const warmup = useRef<HTMLDetailsElement>(null);
  const hasWarmup = Boolean(check && !discovery && !directives.zen);
  // Décider une seule fois à l’ouverture. Une rotation, une réponse ou un
  // changement de taille de texte ne doit jamais replier un essai en cours.
  useLayoutEffect(() => {
    const panel = warmup.current;
    if (!panel) return;
    const intro = panel.closest('.mission-intro');
    if (window.matchMedia('(max-width: 48rem), (max-height: 50rem)').matches ||
        (intro && intro.scrollHeight > intro.clientHeight + 1)) {
      panel.open = false;
    }
  }, [hasWarmup]);

  // Touches 1/2/3 pour répondre à la question, Entrée pour partir.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (!isIdleKeyTarget(event.target) || isSheetOpen()) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        onStart({ listenFirst: firstChoice });
        return;
      }
      const index = shortcutIndex(event.code);
      if (warmup.current?.open && index >= 0 && index < options.length) {
        event.preventDefault();
        setBallpark(options[index].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStart, firstChoice, options]);

  return (
    <>
      <div className="mission-intro space-y-3.5" role="region" aria-label="Présentation du devoir">
        {before}
        <header className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <SubjectBadge subject={mission.subjectBridgeColor} ownLabel={mission.subjectLabel} />
              <Chip>{mission.exerciseReference}</Chip>
            </div>
            <ReadingSettingsButton />
          </div>
          <h1 className="break-words text-[1.55rem] leading-tight text-ink sm:text-[1.8rem]">{heroTitle(mission)}</h1>
          <p className="reading text-[0.98rem] text-ink-soft"><ReadingPassage text={lead} label="Présentation de l’exercice" /></p>
          <MissionDates mission={mission} showAdded />
          {mission.sourceOrigin === 'PARENT_CLAUDE_REVIEWED' ? (
            <p className="text-[0.88rem] text-ink-soft">{hasReviewedParentAnswerKey(mission)
              ? 'Préparé avec Claude, relu par un parent. Je vérifie les réponses qui ont un corrigé. Pour tes explications, demande à un adulte.'
              : 'Préparé avec Claude, relu par un parent. Tu vérifies tes réponses avec ton cours ou un adulte.'}</p>
          ) : mission.provenance ? <p className="text-sm text-ink-soft">{mission.provenance === 'parent_reviewed_agent'
            ? 'Préparé avec l’aide d’une IA, relu par un parent.'
            : 'Préparé avec l’aide d’une IA. Si quelque chose te paraît faux, demande à un adulte.'}</p> : null}
        </header>

        {showHook ? (
          directives.calmPresentation ? (
            <details>
              <summary className="tap flex min-h-11 cursor-pointer items-center py-2 text-sm font-medium">Exemple lié à tes passions (facultatif)</summary>
              {hookContent}
            </details>
          ) : hookContent
        ) : directTonight && hook ? (
          // Seul le mode du soir se « remet » ici ; un dosage sobre choisi durablement se change dans Mon espace.
          <p className="text-[0.9rem] text-ink-soft">
            Exemple masqué pour ce soir.{' '}
            <button
              type="button"
              onClick={toggleDirectModeTonight}
              className="tap inline-flex cursor-pointer items-center font-medium text-ink underline underline-offset-4 hover:text-accent-deep"
            >
              {directives.literalPhrasing ? 'Afficher à nouveau cet exemple' : 'Revoir mon exemple'}
            </button>
          </p>
        ) : null}

        {announceBluff && !directives.sanctuary ? (
          <Card tone="lilac" className="flex items-start gap-2.5 p-3">
            {/* Le bouclier de F6, le même que sur la touche de la télécommande. */}
            <span className="mt-0.5 shrink-0 text-lilac [&>svg]:size-5" aria-hidden="true">
              {PICTOS.f6}
            </span>
            <p className="text-[0.95rem] leading-snug text-ink">
              <strong>Mode détective :</strong> je peux glisser une erreur exprès. Si tu en repères une, appuie sur {guillemets(bluffButtonLabel)} (<Kbd>F6</Kbd>).
            </p>
          </Card>
        ) : null}

        {discovery && <Card tone="raised" className="p-4 sm:p-5"><DiscoveryPrompt key={mission.missionId + JSON.stringify(discovery)} item={discovery}/></Card>}
        {!directives.zen ? (
          check && !discovery ? (
            <details ref={warmup} open className="intro-choice group rounded-card border border-line bg-raised px-4 py-1 open:pb-4">
              <summary className="tap flex cursor-pointer list-none items-center justify-between gap-2 text-[0.98rem] font-semibold">
                {startQuestionLabel}
                <ChevronDown className="size-5 shrink-0 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="mb-3 flex flex-wrap items-start gap-2">
                <p className="min-w-0 flex-1 basis-44 text-[1.05rem] font-medium leading-snug text-ink">
                  <ReadingPassage text={ballparkPrompt} label="Question de départ" />
                </p>
                <ReadAloudButton text={ballparkPrompt} />
              </div>
              <div role="radiogroup" data-options="" onKeyDown={navigateRadios} aria-label={startQuestionLabel} className="flex flex-col gap-2">
                {options.map((option, index) => (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={ballpark === option.id}
                    aria-keyshortcuts={shortcutKey(index)}
                    tabIndex={ballpark === option.id || (!picked && index === 0) ? 0 : -1}
                    onClick={(event) => {
                      play('pick');
                      setBallpark(option.id);
                      // Au clic souris, le focus revient à la page : Entrée lance ensuite « C’est parti ».
                      if (event.detail > 0) event.currentTarget.blur();
                    }}
                    className={cn(
                      'tap flex cursor-pointer items-center gap-3 rounded-btn border-2 px-3.5 py-2 text-left text-[1rem] text-ink transition-colors',
                      ballpark === option.id ? 'border-accent bg-accent-soft' : 'border-line bg-raised hover:border-ink-faint'
                    )}
                  >
                    {shortcutKey(index) && <Kbd aria-hidden="true">{shortcutKey(index)}</Kbd>}
                    <span>{cleanFeedback(option.label)}</span>
                  </button>
                ))}
              </div>
              {picked ? (
                <p
                  role="status"
                  className={cn(
                    'mt-2.5 rounded-card px-3.5 py-2 text-[0.94rem] text-ink',
                    ownHomework ? 'bg-raised' : picked.isPlausibleOrderOfMagnitude ? 'bg-kelp-soft' : 'bg-hint-soft'
                  )}
                >
                  {cleanFeedback(picked.feedback)}
                  {picked.isPlausibleOrderOfMagnitude ? '' : ' Tu peux changer de réponse.'}
                </p>
              ) : null}
            </details>
          ) : discovery && canListen ? (
            <label className="tap flex min-h-11 cursor-pointer items-center gap-3 text-ink">
              <input type="checkbox" className="size-5 shrink-0 accent-accent" checked={listenFirst}
                onChange={event => setListenFirst(event.currentTarget.checked)} />
              Écouter la première consigne au démarrage
            </label>
          ) : canListen ? (
            <Card tone="raised" className="intro-choice space-y-2.5 p-4">
              <Eyebrow>Pour commencer</Eyebrow>
              <p className="text-[1.1rem] font-medium text-ink">Tu veux lire ou écouter la consigne ?</p>
              <div role="radiogroup" data-options="" onKeyDown={navigateRadios} aria-label="Comment lire la consigne" className="flex flex-wrap gap-2.5">
                <Button
                  variant={listenFirst ? 'secondary' : 'soft'}
                  role="radio"
                  aria-checked={!listenFirst}
                  tabIndex={listenFirst ? -1 : 0}
                  onClick={(event) => {
                    setListenFirst(false);
                    if (event.detail > 0) event.currentTarget.blur();
                  }}
                >
                  Je la lis
                </Button>
                <Button
                  variant={listenFirst ? 'soft' : 'secondary'}
                  role="radio"
                  aria-checked={listenFirst}
                  tabIndex={listenFirst ? 0 : -1}
                  icon={<Volume2 />}
                  onClick={(event) => {
                    setListenFirst(true);
                    if (event.detail > 0) event.currentTarget.blur();
                  }}
                >
                  Lis-la-moi
                </Button>
              </div>
              {listenFirst ? (
                <p role="status" className="text-[0.92rem] text-ink-soft">
                  D’accord, je te la lis dès la première étape.
                </p>
              ) : null}
            </Card>
          ) : null
        ) : null}
      </div>

      {/* Hors de la zone de lecture, la commande ne recouvre ni les choix ni la consigne. */}
      <div
        data-depart=""
        className="flex items-center justify-between gap-3 rounded-card px-2 py-2 sm:flex-wrap"
      >
        <Button variant="ghost" size="sm" icon={<FileText />} onClick={() => setStatementOpen(true)}
          aria-label="Voir l’énoncé complet" className="min-w-0 text-left">
          <span className="statement-long">Voir l’énoncé complet</span>
          <span className="statement-short" aria-hidden="true">Énoncé</span>
        </Button>
        <Button
          variant="primary"
          size="xl"
          hint="Entrée"
          sound="whoosh"
          onClick={() => onStart({ listenFirst: firstChoice })}
          className="shrink-0 max-sm:px-5"
        >
          {directives.literalPhrasing ? 'Commencer le devoir' : 'C’est parti'}
        </Button>
      </div>

      <StatementViewer
        open={statementOpen}
        onClose={closeStatement}
        mission={mission}
        lineHeight={directives.lineHeight}
        letterSpacingEm={directives.letterSpacingEm}
      />
    </>
  );
}
