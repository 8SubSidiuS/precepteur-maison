'use client';

/**
 * Rencontre, chapitre 2 : le nuage de passions (12 bulles + « Mon truc à moi »), les trois
 * nuances d'experte, l'aperçu « voilà comment je vais m'en servir », puis le dosage.
 * Pendant le nuage, la trajectoire du pointeur est mesurée en silence (loi de Fitts).
 */

import { ArrowRight, X } from 'lucide-react';
import { useEffect, useState, type MouseEvent } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { Chip } from '@/ui/kit';
import {
  CUSTOM_PASSION_ICON,
  bubbleFor,
  bubbleIdsFor,
  customNuance,
  sameLabel,
  type PassionBubble,
} from './catalog';
import { DOSAGE_OPTIONS, DosagePicker } from './DosagePicker';
import { useChoiceKeys } from './keys';
import { StepScreen } from './MeetingFrame';
import { CustomPassionForm, NuancePanel, PassionCloud } from './PassionCloud';
import { PassionPreview } from './PassionPreview';
import type { NavProps } from './StepsCompanion';
import { PassionGlyph } from './PassionGlyph';
import type { StealthMeasures } from './stealth';

/** La passion qui vient d’être choisie, pour son aperçu. */
interface FocusPassion {
  name: string;
  nuance: string;
}

type View = 'cloud' | 'nuance' | 'custom' | 'preview';

export function NuageStep({
  next,
  back,
  measures,
  firstRun,
  chosenIds,
  setChosenIds,
}: NavProps & {
  measures: StealthMeasures;
  /** Première visite : les passions de départ du profil ne sont pas celles de l'enfant. */
  firstRun: boolean;
  chosenIds: string[];
  setChosenIds: (ids: string[]) => void;
}) {
  const byAge = useByAge();
  const { band, maxChoices } = useAgeUi();
  const passions = usePrecepteurStore((s) => s.passions);
  const removePassion = usePrecepteurStore((s) => s.removePassion);
  const [view, setView] = useState<View>('cloud');
  const [bubble, setBubble] = useState<PassionBubble | null>(null);
  const [preview, setPreview] = useState<FocusPassion | null>(null);

  const mine = passions.filter((p) => chosenIds.includes(p.id));

  // Mesure furtive n°2 : le trajet du pointeur vers les bulles (jamais affiché).
  useEffect(() => {
    if (view !== 'cloud') return;
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') measures.recordPointer(event.clientX, event.clientY);
      else measures.resetPointer();
    };
    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') measures.resetPointer();
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      measures.resetPointer();
    };
  }, [view, measures]);

  const commit = (label: string, nuance: string, icon: string) => {
    usePrecepteurStore.getState().addPassion(label, nuance, icon);
    const added = usePrecepteurStore.getState().passions.find((p) => sameLabel(p.label, label));
    if (!added) return;
    // La même bulle reformulée à un autre âge (« Les animaux » à 7 ans, « Animaux & nature » à 11 ans) n'est pas une
    // seconde passion : l'ancienne formulation cède la place à celle que l'enfant vient de choisir.
    const bubble = bubbleFor({ id: '', label });
    const stale = bubble
      ? usePrecepteurStore
          .getState()
          .passions.filter((p) => p.id !== added.id && bubbleFor(p)?.id === bubble.id)
          .map((p) => p.id)
      : [];
    for (const id of stale) usePrecepteurStore.getState().removePassion(id);
    const kept = chosenIds.filter((id) => !stale.includes(id));
    const nextChosen = kept.includes(added.id) ? kept : [...kept, added.id];
    if (firstRun) {
      // Première visite : on remplace les passions de départ par celles que l'enfant choisit.
      for (const p of usePrecepteurStore.getState().passions) {
        if (!nextChosen.includes(p.id)) usePrecepteurStore.getState().removePassion(p.id);
      }
    }
    setChosenIds(nextChosen);
    setPreview({ name: added.label, nuance: added.nuance });
    setView('preview');
  };

  const onBubble = (picked: PassionBubble, event: MouseEvent<HTMLButtonElement>) => {
    // Un clic au clavier (detail = 0) n'a pas de trajectoire à analyser.
    if (event.detail > 0) measures.recordTargetClick(event.currentTarget.getBoundingClientRect());
    setBubble(picked);
    setView('nuance');
  };

  const onCustom = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail > 0) measures.recordTargetClick(event.currentTarget.getBoundingClientRect());
    setView('custom');
  };

  useChoiceKeys(3, (i) => bubble && commit(bubble.label, bubble.nuances[i], bubble.icon), view === 'nuance');

  const drop = (id: string) => {
    removePassion(id);
    setChosenIds(chosenIds.filter((x) => x !== id));
  };

  if (view === 'nuance' && bubble) {
    const speech = 'Qu’est-ce que tu préfères là-dedans ?';
    return (
      <StepScreen
        key="nuance"
        title={bubble.label}
        speech={speech}
        speechText={speech}
        mood="curieux"
        companionSize={96}
        onBack={() => setView('cloud')}
        backLabel="Choisir un autre sujet"
      >
        <NuancePanel
          bubble={bubble}
          showKeys
          allowAny={maxChoices > 3}
          onPick={(nuance) => commit(bubble.label, nuance, bubble.icon)}
        />
      </StepScreen>
    );
  }

  if (view === 'custom') {
    const speech = 'Dis-moi ce que tu aimes. Je m’en occupe.';
    return (
      <StepScreen
        key="custom"
        title="Mon truc à moi"
        speech={speech}
        speechText={speech}
        mood="ecoute"
        companionSize={96}
        onBack={() => setView('cloud')}
        backLabel="Retour aux bulles"
        focusTitle={false}
      >
        <CustomPassionForm
          onSubmit={(name, nuance) => commit(name, nuance || customNuance(name), CUSTOM_PASSION_ICON)}
        />
      </StepScreen>
    );
  }

  if (view === 'preview' && preview) {
    const speech = 'Voilà comment je vais m’en servir…';
    return (
      <StepScreen
        key="preview"
        title={preview.name}
        speech={speech}
        speechText={speech}
        mood="joie"
        companionSize={96}
        primary={{ label: 'Continuer', iconRight: <ArrowRight />, onClick: next }}
        onBack={() => setView('cloud')}
        backLabel="Ajouter une autre passion"
      >
        <PassionPreview name={preview.name} nuance={preview.nuance} />
      </StepScreen>
    );
  }

  const speech = byAge({
    explorateur: 'Qu’est-ce que tu aimes en ce moment ? Touche les bulles.',
    aventurier: 'Qu’est-ce que tu aimes faire ? Je pourrai en parler dans tes exercices.',
    pilote: 'Quels sujets aimerais-tu retrouver dans les exemples ?',
  });

  return (
    <StepScreen
      key="cloud"
      title={byAge({
        explorateur: 'Qu’est-ce que tu aimes ?',
        aventurier: 'Tes passions du moment',
        pilote: 'Tes centres d’intérêt',
      })}
      speech={speech}
      speechText={speech}
      mood="curieux"
      companionSize={band === 'explorateur' ? 100 : 80}
      primary={{ label: mine.length ? 'Continuer' : 'Choisir plus tard', iconRight: <ArrowRight />, onClick: next }}
      onBack={back}
      wide
    >
      <PassionCloud
        chosenIds={bubbleIdsFor(mine)}
        onPick={onBubble}
        onCustom={onCustom}
        pageSize={6}
      />
      {mine.length > 0 ? (
        <div className="space-y-2">
          <p className="text-[0.85rem] font-semibold uppercase tracking-[0.1em] text-ink-faint">Tes passions</p>
          <ul className="flex flex-wrap gap-2">
            {mine.map((passion) => (
              <li key={passion.id} className="max-w-full">
                {/* Le nom est écrit par l'enfant (« Mon truc à moi », 40 lettres) : la pastille passe à la ligne au lieu d'élargir la page. */}
                <Chip tone="accent" wrap className="gap-2 py-1.5 pl-3 pr-1.5 text-[0.9rem]">
                  <PassionGlyph passion={passion} className="size-4 shrink-0" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{passion.label}</span>
                  {passions.length > 1 ? (
                    <button
                      type="button"
                      aria-label={`Retirer ${passion.label}`}
                      onClick={() => drop(passion.id)}
                      className="flex size-6 cursor-pointer items-center justify-center rounded-full text-ink-soft hover:bg-ink/10 hover:text-ink"
                    >
                      <X className="size-4" />
                    </button>
                  ) : null}
                </Chip>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </StepScreen>
  );
}

export function DosageStep({ next, back }: NavProps) {
  const byAge = useByAge();
  const dosage = usePrecepteurStore((s) => s.passionDosageMode);
  const setDosage = usePrecepteurStore((s) => s.setPassionDosageMode);
  useChoiceKeys(DOSAGE_OPTIONS.length, (i) => setDosage(DOSAGE_OPTIONS[i].value));

  const speech = byAge({
    explorateur: 'Je peux parler de tes passions dans tes devoirs. Tu veux ?',
    aventurier: 'Je peux parler de tes passions dans tes devoirs. Tu veux ?',
    pilote: 'Je peux utiliser tes passions dans les devoirs. À quelle dose ?',
  });

  return (
    <StepScreen
      title={byAge({
        explorateur: 'Et dans tes devoirs ?',
        aventurier: 'Et dans tes devoirs ?',
        pilote: 'Passions et devoirs',
      })}
      speech={speech}
      speechText={speech}
      mood="curieux"
      companionSize={96}
      primary={{ label: 'Continuer', iconRight: <ArrowRight />, onClick: next }}
      onBack={back}
    >
      <p className="text-sm text-ink-soft">La consigne de ton professeur reste la même.</p>
      <DosagePicker value={dosage} onChange={setDosage} showKeys />
    </StepScreen>
  );
}
