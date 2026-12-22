'use client';

/**
 * La rencontre côté enfant (quelques minutes, voir `duree.ts`) : des écrans courts, 6 points de
 * progression, chaque écran passable. Les mesures furtives (frappe du prénom, trajectoire vers
 * les bulles) sont lues une seule fois, à la fin, pour la calibration (`completeOnboardingCalibration`).
 */

import { AnimatePresence, motion } from 'framer-motion';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useMotionTokens } from '@/ui/hooks';
import { useLockParentSpace } from '@/ui/lib/parentLock';
import { MascotSceneProvider } from '@/ui/mascotte/contract';
import { MeetingFrame } from './MeetingFrame';
import { TrialStep } from './TrialStep';
import { RemoteStep } from './StepRemote';
import { FinishStep } from './StepFinish';
import { BonjourStep, CouleurStep, NomStep, SalutStep } from './StepsCompanion';
import { DosageStep, NuageStep } from './StepsPassions';
import { AccentStep, AmbianceStep, SonsStep } from './StepsPrefs';
import { clearRestartHint } from './restart';
import { createStealthMeasures } from './stealth';

const ALL_SCREENS = [
  'salut',
  'couleur',
  'nom',
  'bonjour',
  'nuage',
  'dosage',
  'sons',
  'ambiance',
  'accent',
  'telecommande',
  'instruction',
  'length',
  'fin',
] as const;
type ScreenId = (typeof ALL_SCREENS)[number];

/** Les points de progression regroupent les écrans par grande étape. */
const CHAPTER: Record<ScreenId, number> = {
  salut: 0,
  couleur: 0,
  nom: 0,
  bonjour: 0,
  nuage: 1,
  dosage: 1,
  sons: 2,
  ambiance: 2,
  accent: 2,
  telecommande: 3,
  instruction: 4,
  length: 4,
  fin: 5,
};
const CHAPTERS = 6;

export function ChildMeeting({ firstRun }: { firstRun: boolean }) {
  // L'étape du parent est derrière nous : l'appareil passe à l'enfant, l'Espace Parents se referme (comme à l'entrée de sa base).
  useLockParentSpace();
  const router = useRouter();
  const tokens = useMotionTokens();
  const [measures] = useState(createStealthMeasures);
  // Compagnon masqué (« je préfère sans ») : on ne lui demande ni couleur ni nom.
  const [screens] = useState<ScreenId[]>(() => {
    const visible = useProfileStore.getState().companion.visible;
    const trials = usePrecepteurStore.getState().welcomeTrials;
    return ALL_SCREENS.filter(s => {
      if (s === 'instruction' || s === 'length') return !trials[s];
      return visible || (s !== 'couleur' && s !== 'nom');
    });
  });
  const [index, setIndex] = useState(0);
  // L'écran où l'on est vraiment : un écran qui s'efface est encore monté un instant, avec ses gestes branchés
  // (Entrée, « Passer »…). Un geste venu d'un écran qui n'est plus le courant ne fait pas avancer une seconde fois.
  const indexRef = useRef(0);
  const direction = useRef(1);
  const [chosenIds, setChosenIds] = useState<string[]>(() =>
    firstRun ? [] : usePrecepteurStore.getState().passions.map((p) => p.id)
  );
  const [crashPassed, setCrashPassed] = useState(false);
  // Vrai dès que l'enfant a choisi elle-même sa couleur préférée : la couleur de l'écharpe de Cap ne la remplace plus (C-23).
  const accentTouched = useRef(false);
  const [finishing, setFinishing] = useState(false);

  const screen = screens[index];
  /** Va de l'écran `from` à `from + delta` ; sans effet si l'enfant n'est plus sur `from` (geste répété, écran qui s'efface). */
  const goFrom = useCallback(
    (from: number, delta: number) => {
      if (indexRef.current !== from) return;
      const target = Math.max(0, Math.min(screens.length - 1, from + delta));
      if (target === from) return;
      direction.current = delta;
      indexRef.current = target;
      setIndex(target);
    },
    [screens.length]
  );
  const interest = usePrecepteurStore(s => s.passions.find(p => chosenIds.includes(p.id)));
  const move = (delta: 1 | -1) => {
    // Si l’enfant passe le choix de ses passions, il n’y a pas de fréquence à choisir.
    const skipDosage = screens[index + delta] === 'dosage' && !interest;
    goFrom(index, skipDosage ? 2 * delta : delta);
  };
  const next = () => move(1);
  const back = index > 0 ? () => move(-1) : undefined;
  const skipAll = () => goFrom(index, screens.length);

  const finish = () => {
    if (finishing) return;
    setFinishing(true);
    const snapshot = measures.snapshot();
    const precepteur = usePrecepteurStore.getState();
    precepteur.completeOnboardingCalibration({
      learnerName: useProfileStore.getState().childName,
      neutralIkiMs: snapshot.neutralIkiMs,
      fittsOvershootRatePct: snapshot.fittsOvershootRatePct,
      f1CrashTestPassed: crashPassed,
    });
    usePrecepteurStore.getState().clearRemoteDirective();
    useProfileStore.getState().completeWelcome();
    // La rencontre relancée depuis Mon espace est finie : son indice (voir `restart.ts`) a fait son office. Effacé ici et non à
    // l'arrivée sur la page, pour qu'un rechargement en pleine rencontre ne ramène pas l'enfant sur l'étape du parent.
    clearRestartHint();
    router.replace('/');
  };

  const content = (() => {
    switch (screen) {
      case 'salut':
        return <SalutStep next={next} onSkipAll={skipAll} />;
      case 'couleur':
        return <CouleurStep next={next} back={back} />;
      case 'nom':
        return <NomStep next={next} back={back} />;
      case 'bonjour':
        return <BonjourStep next={next} back={back} measures={measures} />;
      case 'nuage':
        return (
          <NuageStep
            next={next}
            back={back}
            measures={measures}
            firstRun={firstRun}
            chosenIds={chosenIds}
            setChosenIds={setChosenIds}
          />
        );
      case 'dosage':
        return <DosageStep next={next} back={back} />;
      case 'sons':
        return <SonsStep next={next} back={back} />;
      case 'ambiance':
        return <AmbianceStep next={next} back={back} />;
      case 'accent':
        return <AccentStep next={next} back={back} proposeCap={firstRun} accentTouched={accentTouched} />;
      case 'telecommande':
        return (
          <RemoteStep
            next={next}
            back={back}
            passion={interest?.label}
            passed={crashPassed}
            onPassed={() => setCrashPassed(true)}
          />
        );
      case 'instruction':
      case 'length':
        return <TrialStep skill={screen} next={next} back={back} />;
      case 'fin':
        return <FinishStep back={back} onFinish={finish} finishing={finishing} />;
    }
  })();

  // La rencontre est un « moment » : Cap se présente, gestes francs et courts.
  return (
    <MascotSceneProvider scene="moment">
      <MeetingFrame chapter={CHAPTER[screen]} chapters={CHAPTERS}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={screen}
            className="flex flex-1 flex-col"
            initial={tokens.calm ? { opacity: 0 } : { opacity: 0, x: 18 * direction.current }}
            animate={{ opacity: 1, x: 0 }}
            exit={tokens.calm ? { opacity: 0 } : { opacity: 0, x: -18 * direction.current }}
            transition={{ duration: tokens.base }}
          >
            {content}
          </motion.div>
        </AnimatePresence>
      </MeetingFrame>
    </MascotSceneProvider>
  );
}
