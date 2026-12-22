'use client';

/**
 * Le plein écran d'une compétence du Permis PC (route /dojo/[competence], en mode Bulle, sans télécommande
 * pour ne pas voler les touches des jeux). Une phrase de consigne, une démonstration, un mini-jeu de 2-3 minutes,
 * essais illimités, aucun temps affiché ni exigé. La réussite appelle `completeDojoSubSkill` (idempotent).
 *
 * Mise en page : tout tient dans l'écran d'un portable (1366 × 768) sans défiler. Le titre, ses gestes et la
 * consigne sont resserrés (une seule rangée sur grand écran) ; la coque laisse la largeur de la carte (5xl) au jeu
 * et ne réserve plus la place de la télécommande, absente ici. Chaque jeu règle sa hauteur sur ce qui reste
 * (dvh, voir `games/parts.tsx`) ou tient dans sa place par construction (volets côte à côte).
 */

import { ArrowRight, Hammer, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusRescue } from '@/ui/bienvenue/keys';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { useUiSound } from '@/ui/hooks';
import { recordSkillValidated } from '@/ui/journal/recording';
import { Button, ButtonLink, Card, Celebrate, CompanionSays, Eyebrow, ReadAloudButton, Stamp } from '@/ui/kit';
import { WRAPPING_SPEECH } from '@/ui/lecons/parts';
import { emitMascot } from '@/ui/mascotte/contract';
import { FocusShell } from '@/ui/shell/FocusShell';
import {
  levelCardTone,
  levelName,
  pickByAge,
  TOOL_HREF,
  TOTAL_SKILLS,
  type SkillView,
} from './curriculum';
import { DOJO_GAMES } from './games/registry';
import { useDojoAttempts } from './attempts';
import { LevelTrail } from './LevelTrail';
import type { GameResult } from './rounds';
import { useGameScale } from './scale';
import { WorkshopHeader } from '@/ui/outils/WorkshopHeader';
import { TracksAttempt } from './TracksAttempt';
import { useAppleKeyboard } from './useAppleKeyboard';
import { useDojoProgress } from './useDojoProgress';
import type { DojoLevelNumber } from '@/engines/hardware-ergonomics/dojo-engine';

interface WinInfo {
  first: boolean;
  /** Niveaux ouverts par cette réussite. */
  opened: DojoLevelNumber[];
  /** Ce que le jeu a mesuré (temps actif, précision) : pour information, jamais pour décider. */
  result?: GameResult;
}

function nextHref(skill: SkillView | null): string | null {
  if (!skill) return null;
  return skill.text.tool ? TOOL_HREF[skill.text.tool] : `/dojo/${skill.skillId}`;
}

function SuccessPanel({
  skill,
  win,
  onReplay,
}: {
  skill: SkillView;
  win: WinInfo;
  onReplay: () => void;
}) {
  const progress = useDojoProgress();
  const byAge = useByAge();
  const play = useUiSound();
  const next = progress.next;
  const href = nextHref(next);
  const actionsRef = useRef<HTMLDivElement>(null);

  // Le son « débloqué » annonce le nouveau niveau, juste après le tampon de réussite.
  useEffect(() => {
    if (win.opened.length === 0) return;
    const id = window.setTimeout(() => play('unlock'), win.first ? 900 : 0);
    return () => window.clearTimeout(id);
  }, [win.opened.length, win.first, play]);

  // Le jeu vient de disparaître : le focus clavier passe sur « Suite », pour continuer sans souris.
  useEffect(() => {
    actionsRef.current?.querySelector<HTMLElement>('a')?.focus();
  }, []);

  const title = win.first
    ? byAge({ explorateur: 'Bien joué !', aventurier: 'Défi réussi', pilote: 'Validé' })
    : byAge({ explorateur: 'Tu sais encore le faire !', aventurier: 'Toujours aussi solide', pilote: 'Toujours acquis' });

  return (
    <div className="space-y-4" aria-live="polite">
      <Card tone="kelp" className="flex flex-wrap items-center gap-5">
        <Stamp label="Réussi" sublabel={`Niveau ${skill.level}`} tone="kelp" animate={win.first} />
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="text-[1.5rem] text-ink">{title}</h2>
          <p className="text-ink-soft">
            « {skill.text.title} » est dans ton permis.{' '}
            <span className="font-medium text-ink">
              {progress.done} / {TOTAL_SKILLS}
            </span>
          </p>
        </div>
      </Card>

      {win.opened.map((level) => (
        <Card key={level} tone="wax" className="flex flex-wrap items-center gap-5">
          <Stamp label={`Niveau ${level}`} sublabel="Ouvert" tone="wax" />
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-[1.3rem] text-ink">Nouveau niveau : {levelName(level)}</h2>
            <p className="text-ink-soft">Ton permis avance. La carte te montre la suite.</p>
          </div>
        </Card>
      ))}

      <div ref={actionsRef} className="flex flex-wrap items-center gap-3 pt-1">
        {href && next ? (
          // Une compétence de la boîte à outils ne passe pas par ce lecteur : c'est le clic sur « Suite » qui la note ouverte.
          <TracksAttempt skillId={next.skillId}>
            <ButtonLink href={href} variant="primary" size="lg" iconRight={<ArrowRight />} sound="whoosh">
              Suite : {next.text.title}
            </ButtonLink>
          </TracksAttempt>
        ) : (
          <ButtonLink href="/dojo" variant="primary" size="lg">
            Revoir mon permis
          </ButtonLink>
        )}
        <Button variant="secondary" icon={<RotateCcw />} onClick={onReplay}>
          Rejouer
        </Button>
        {next ? (
          <ButtonLink href="/dojo" variant="ghost">
            Le permis
          </ButtonLink>
        ) : null}
      </div>
    </div>
  );
}

function ToolSkill({ skill }: { skill: SkillView }) {
  const href = skill.text.tool ? TOOL_HREF[skill.text.tool] : '/outils';
  return (
    <Card tone="sea" className="space-y-4">
      <WorkshopHeader tool={skill.text.tool}>
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <Hammer className="size-7 text-cap" aria-hidden="true" />
            <h2 className="text-[1.3rem] text-ink">À toi de jouer dans l’outil</h2>
          </div>
          <p className="reading text-ink-soft">
            Quand tu réussis, ton permis se met à jour tout seul.
          </p>
          <ButtonLink href={href} variant="primary" size="lg" iconRight={<ArrowRight />}>
            Ouvrir l’outil
          </ButtonLink>
        </div>
      </WorkshopHeader>
    </Card>
  );
}

export function DojoPlayer({ skillId }: { skillId: string }) {
  const progress = useDojoProgress();
  const byAge = useByAge();
  const { band, companionStyle } = useAgeUi();
  const apple = useAppleKeyboard();
  const scale = useGameScale();
  const play = useUiSound();
  const markAttempted = useDojoAttempts((s) => s.markAttempted);
  const [attempt, setAttempt] = useState(0);
  const [introDone, setIntroDone] = useState<string | null>(null);
  const [win, setWin] = useState<WinInfo | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  const wonRef = useRef(false);
  // Un geste au clavier fait souvent disparaître le bouton qui a le focus (la bouée touchée, le véhicule embarqué) : le
  // focus revient au cadre du jeu au lieu de retomber sur la page, et la touche Tab reprend de là.
  const frameRef = useRef<HTMLDivElement>(null);
  useFocusRescue(frameRef);

  const level = progress.levels.find((l) => l.skills.some((s) => s.skillId === skillId)) ?? null;
  const skill = level?.skills.find((s) => s.skillId === skillId) ?? null;
  const Game = DOJO_GAMES[skillId];
  const skillLevel = skill?.level;

  // La carte du permis dit « Commencer » tant qu'une compétence n'a jamais été ouverte, « Continuer » ensuite.
  const playable = skill?.playable ?? false;
  useEffect(() => {
    if (playable) markAttempted(skillId);
  }, [playable, skillId, markAttempted]);

  const handleWin = useCallback(
    (result?: GameResult) => {
      if (wonRef.current || !skillLevel) return;
      wonRef.current = true;
      const store = usePrecepteurStore.getState();
      const wasDone = Boolean(store.completedDojoSkills[skillId]);
      const before = store.unlockedDojoLevels;
      store.completeDojoSubSkill(skillId, skillLevel);
      const after = usePrecepteurStore.getState();
      const opened = after.unlockedDojoLevels.filter((l) => !before.includes(l));
      setWin({ first: !wasDone, opened, result });
      if (!wasDone) recordSkillValidated(skillId);
      if (!wasDone) setCelebrating(true);
      else play('success');
    },
    [skillId, skillLevel, play]
  );

  // Défi réussi : la mascotte fête une fois par réussite. On attend le rendu qui la passe en scène `moment`
  // (voir plus bas), pour que sa célébration ait la bonne ampleur.
  const cheeredFor = useRef<WinInfo | null>(null);
  useEffect(() => {
    if (!win || cheeredFor.current === win) return;
    cheeredFor.current = win;
    emitMascot('fete');
  }, [win]);

  const stopCelebrating = useCallback(() => setCelebrating(false), []);
  const replay = useCallback(() => {
    wonRef.current = false;
    setWin(null);
    setIntroDone(null);
    setAttempt((a) => a + 1);
  }, []);

  if (!level || !skill) {
    return (
      <FocusShell showRemote={false} exitHref="/dojo" exitLabel="Le permis" title="Permis PC">
        <Card tone="plain" className="space-y-4">
          <h1 className="text-[1.5rem] text-ink">Ce défi n’existe pas</h1>
          <p className="text-ink-soft">Retourne sur la carte pour choisir ta prochaine étape.</p>
          <ButtonLink href="/dojo" variant="primary">
            Revoir mon permis
          </ButtonLink>
        </Card>
      </FocusShell>
    );
  }

  // La consigne courte enregistrée ne parle que des bouées. L’ancre aura la sienne.
  const buoys = skillId === 'dojo-1-1';
  const instruction = pickByAge((apple && skill.text.instructionMac) || skill.text.instruction, buoys ? 'explorateur' : band);
  // Les trois jeux de raccourcis donnent la consigne au fil des gestes.
  // Garder le son de la consigne complète à portée de main, sans la répéter.
  const guided = level.level === 3 && skill.playable && !win;
  const tone = levelCardTone(level.level);
  // À la victoire, la bulle de Cap félicite : elle ne répète plus la consigne du jeu qu'on vient de réussir (K9, B-15).
  const cheer = byAge({
    explorateur: 'Bravo, tu as réussi !',
    aventurier: 'Bravo, tu l’as fait ! Ce geste est à toi, maintenant.',
    pilote: 'Propre. Ce geste est acquis.',
  });
  const bubble = win ? cheer : instruction;

  return (
    <FocusShell
      showRemote={false}
      exitHref="/dojo"
      exitLabel="Le permis"
      title={`Niveau ${level.level} · ${levelName(level.level)}`}
      route={<LevelTrail level={level} currentSkillId={skillId} />}
      // Les pastilles ne se réduisent pas : il leur faut 26 rem de barre pour rester sur la ligne du lien et des outils.
      routeRoom="wide"
      // Pas de télécommande ici : on rend sa place à l'écran, et on laisse sa largeur au jeu.
      className="max-w-5xl pb-4 pt-3 sm:pb-4"
    >
      <div ref={frameRef} tabIndex={-1} className="space-y-3 outline-none">
        {/* Sur grand écran, le titre et la consigne se partagent une seule rangée : ~65 px de plus pour le jeu. */}
        <div className={guided
          ? 'flex items-center justify-between gap-2'
          : 'mx-auto w-full max-w-3xl space-y-3 lg:grid lg:max-w-none lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-end lg:gap-x-5 lg:space-y-0'}>
          <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 lg:flex-col lg:items-start lg:justify-end">
            <div className="min-w-0 space-y-0.5">
              <Eyebrow className={guided ? 'max-sm:sr-only' : undefined}>
                Défi {skill.index} sur {level.total}
              </Eyebrow>
              <h1 className="text-[1.4rem] text-ink sm:text-[1.65rem]">{skill.text.title}</h1>
            </div>
          </header>

          {guided ? (
            <ReadAloudButton text={instruction} label="Lis la consigne" className="max-sm:size-12 max-sm:p-1 max-sm:[&>span]:sr-only" />
          ) : skill.playable && (win || introDone !== skillId) ? (
            <CompanionSays
              mood={win ? 'fier' : 'curieux'}
              // Pendant le jeu, la scène `focus` du Mode Bulle ; le défi réussi est un moment.
              scene={win ? 'moment' : undefined}
              text={bubble}
              size={companionStyle === 'grand' ? 64 : 44}
              className={WRAPPING_SPEECH}
            >
              {bubble}
            </CompanionSays>
          ) : null}
        </div>

        {!skill.playable ? (
          <Card tone={tone} className="mx-auto w-full max-w-3xl space-y-3">
            <h2 className="text-[1.3rem] text-ink">Ce niveau n’est pas encore ouvert</h2>
            <p className="text-ink-soft">
              Ce niveau s’ouvre quand tu as fini le niveau {level.level - 1}. La carte te montre le chemin.
            </p>
            <ButtonLink href="/dojo" variant="primary">
              Revoir mon permis
            </ButtonLink>
          </Card>
        ) : skill.text.tool ? (
          <div className="mx-auto w-full max-w-3xl">
            <ToolSkill skill={skill} />
          </div>
        ) : win ? (
          <div className="mx-auto w-full max-w-3xl">
            <SuccessPanel skill={skill} win={win} onReplay={replay} />
          </div>
        ) : Game ? (
          <Card tone="plain" className="p-3 sm:p-4">
            <Game key={attempt} onWin={handleWin} scale={scale} onIntroDone={() => setIntroDone(skillId)} />
          </Card>
        ) : null}
      </div>
      <Celebrate show={celebrating} message="Défi réussi" onDone={stopCelebrating} />
    </FocusShell>
  );
}
