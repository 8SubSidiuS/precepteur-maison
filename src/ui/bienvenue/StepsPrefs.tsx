'use client';

/**
 * Rencontre, chapitre 3 : trois petits choix de confort, un par écran.
 * Chaque choix s'applique tout de suite pour que l'enfant le VOIE ou l'ENTENDE :
 * sons (démo au clic), ambiance (l'écran change), couleur préférée (les boutons et le chemin changent).
 */

import { navigateRadios } from '@/ui/kit/Controls';
import { ArrowRight, Volume2, VolumeX } from 'lucide-react';
import { useEffect, type MutableRefObject, type ReactNode } from 'react';
import { useProfileStore, type ColorMode } from '@/stores/useProfileStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Button, Kbd } from '@/ui/kit';
import { playUiSound } from '@/ui/lib/sound';
import { de } from '@/ui/text';
import { ColorSwatches } from './ColorSwatches';
import { useChoiceKeys } from './keys';
import { StepScreen } from './MeetingFrame';
import type { NavProps } from './StepsCompanion';
import { ThemePicker } from './ThemePicker';
import { useNomParure } from './useParure';

function BigChoice({
  selected,
  onClick,
  icon,
  title,
  hint,
  keyLabel,
}: {
  selected: boolean;
  onClick: () => void;
  icon: ReactNode;
  title: string;
  hint: string;
  keyLabel: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      tabIndex={selected ? 0 : -1}
      onClick={onClick}
      className={cn(
        'tap flex min-h-[5.5rem] cursor-pointer items-center gap-4 rounded-card border-2 px-5 py-4 text-left transition-colors',
        selected ? 'border-accent bg-accent-soft' : 'border-line bg-raised hover:border-ink-faint'
      )}
    >
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-bg-deep text-ink [&>svg]:size-6">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[1.25rem] text-ink">{title}</span>
        <span className="block text-[0.9rem] text-ink-soft">{hint}</span>
      </span>
      <Kbd>{keyLabel}</Kbd>
    </button>
  );
}

export function SonsStep({ next, back }: NavProps) {
  const byAge = useByAge();
  const soundOn = useProfileStore((s) => s.soundOn);
  const setSoundOn = useProfileStore((s) => s.setSoundOn);

  const choose = (on: boolean) => {
    setSoundOn(on);
    // Démo immédiate : le store n'a pas encore relayé le réglage, on force le son.
    if (on) playUiSound('unlock', true);
  };
  useChoiceKeys(2, (i) => choose(i === 0));

  const speech = byAge({
    explorateur: 'Un petit « ding » quand tu avances. Écoute !',
    aventurier: 'Un petit « ding » quand tu avances, rien de bruyant. Clique pour écouter.',
    pilote: 'Des sons discrets quand tu avances. Clique pour écouter.',
  });

  return (
    <StepScreen
      title="Tu veux des petits sons ?"
      speech={speech}
      speechText={speech}
      mood="joie"
      companionSize={96}
      primary={{ label: 'Continuer', iconRight: <ArrowRight />, onClick: next }}
      onBack={back}
    >
      <div role="radiogroup" onKeyDown={navigateRadios} data-options="" aria-label="Petits sons" className="grid gap-3 sm:grid-cols-2">
        <BigChoice
          selected={soundOn}
          onClick={() => choose(true)}
          icon={<Volume2 />}
          title="Oui, avec des sons"
          hint="Doux et courts"
          keyLabel="1"
        />
        <BigChoice
          selected={!soundOn}
          onClick={() => choose(false)}
          icon={<VolumeX />}
          title="Non, en silence"
          hint="Tu pourras changer"
          keyLabel="2"
        />
      </div>
      {soundOn ? (
        <Button variant="ghost" size="sm" onClick={() => playUiSound('success', true)}>
          Réécouter
        </Button>
      ) : null}
    </StepScreen>
  );
}

export function AmbianceStep({ next, back }: NavProps) {
  const byAge = useByAge();
  const { band } = useAgeUi();
  const colorMode = useProfileStore((s) => s.colorMode);
  const setColorMode = useProfileStore((s) => s.setColorMode);
  const options: ColorMode[] = band === 'explorateur' ? ['doux', 'soir', 'auto'] : ['doux', 'jour', 'soir', 'auto'];
  useChoiceKeys(options.length, (i) => setColorMode(options[i]));

  const speech = byAge({
    explorateur: 'Choisis ce qui est doux pour tes yeux. Regarde, l’écran change !',
    aventurier: 'Choisis ce qui est doux pour tes yeux. Regarde, l’écran change tout de suite.',
    pilote: 'Choisis la couleur du fond. L’écran change tout de suite.',
  });

  return (
    <StepScreen
      title={byAge({
        explorateur: 'Quelle couleur de fond ?',
        aventurier: 'Quelle couleur de fond pour tes yeux ?',
        pilote: 'Couleur du fond',
      })}
      speech={speech}
      speechText={speech}
      mood="curieux"
      companionSize={96}
      primary={{ label: 'Continuer', iconRight: <ArrowRight />, onClick: next }}
      onBack={back}
    >
      <ThemePicker value={colorMode} onChange={setColorMode} options={options} showKeys />
    </StepScreen>
  );
}

/**
 * « Ta couleur préférée » : elle colore les boutons ET la route (le pion, les étapes faites, l'arrivée : bible R4). La première couleur
 * choisie à la rencontre est celle de l'écharpe de Cap : elle est PROPOSÉE ici par défaut, au lieu d'une seconde couleur différente que
 * l'enfant devrait redemander (C-23). Si elle en a déjà choisi une elle-même (`accentTouched`), on n'y touche pas.
 */
export function AccentStep({
  next,
  back,
  proposeCap = false,
  accentTouched,
}: NavProps & {
  /** Première rencontre : proposer la couleur de l'écharpe de Cap. Faux quand l'enfant refait la rencontre (elle a déjà sa couleur). */
  proposeCap?: boolean;
  /** Vrai dès que l'enfant a choisi une couleur ici : revenir changer l'écharpe de Cap ne la remplace plus. */
  accentTouched?: MutableRefObject<boolean>;
}) {
  const byAge = useByAge();
  const accent = useProfileStore((s) => s.accent);
  const setAccent = useProfileStore((s) => s.setAccent);
  const companion = useProfileStore((s) => s.companion);
  const parure = useNomParure();

  useEffect(() => {
    const { companion: cap, setAccent: choisir } = useProfileStore.getState();
    if (proposeCap && cap.visible && !accentTouched?.current) choisir(cap.accent);
  }, [proposeCap, accentTouched]);

  const speech = byAge({
    explorateur: 'Quelle est ta couleur préférée ? Elle colorera tes boutons.',
    aventurier: 'Ta couleur préférée colorera tes boutons. Essaie-en une !',
    pilote: 'Choisis la couleur des boutons.',
  });
  const choisir = (id: typeof accent) => {
    if (accentTouched) accentTouched.current = true;
    setAccent(id);
  };

  return (
    <StepScreen
      title="Ta couleur préférée"
      speech={speech}
      speechText={speech}
      mood="joie"
      companionSize={96}
      primary={{ label: 'Continuer', iconRight: <ArrowRight />, onClick: next }}
      onBack={back}
    >
      <ColorSwatches label="Couleur préférée" value={accent} onChange={choisir} />
      {companion.visible && companion.accent !== accent ? (
        <Button variant="ghost" size="sm" onClick={() => choisir(companion.accent)}>
          Comme l’{parure} {de(companion.name)}
        </Button>
      ) : null}
    </StepScreen>
  );
}
