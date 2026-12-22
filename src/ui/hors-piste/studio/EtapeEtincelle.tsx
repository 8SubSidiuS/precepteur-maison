'use client';

/** Étape 1 — L’étincelle : deux mondes qui se rencontrent (le 2e peut être l’une de tes passions). */

import { motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { isSheetOpen } from '@/ui/bienvenue/keys';
import { useAgeUi } from '@/ui/age';
import { useMotionTokens } from '@/ui/hooks';
import { Button } from '@/ui/kit';
import { PICTOS } from '@/ui/pictos';
import { amorceBrief, MONDES_ATELIER, mondesSurprise, type Monde } from '../donnees-studio';
import { Choix, useTouchesChiffres } from '../ui';
import type { BrouillonStudio } from '../progression';
import { trouverMonde, type PropsEtape } from './etat';

function Collision({ a, b }: { a: Monde | null; b: Monde | null }) {
  const { base, calm } = useMotionTokens();
  return (
    <div className="relative mx-auto flex max-w-xl items-center justify-center py-2" aria-hidden="true">
      <motion.div
        animate={{ x: a && b && !calm ? 14 : 0 }}
        transition={{ duration: base * 2 }}
        className="relative z-[1] flex size-36 items-center justify-center rounded-full border-[5px] border-u1 bg-raised py-3 pl-3 pr-9 text-center font-display text-[1.02rem] leading-tight text-ink shadow-soft sm:size-44"
      >
        {a ? a.label : '?'}
      </motion.div>
      <motion.div
        animate={{ x: a && b && !calm ? -14 : 0 }}
        transition={{ duration: base * 2 }}
        className="relative -ml-8 flex size-36 items-center justify-center rounded-full border-[5px] border-u3 bg-raised py-3 pl-9 pr-3 text-center font-display text-[1.02rem] leading-tight text-ink shadow-soft sm:size-44"
      >
        {b ? b.label : '?'}
      </motion.div>
      {a && b ? (
        <motion.span
          initial={calm ? false : { scale: 0, rotate: -40 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 14 }}
          className="absolute z-[2] flex size-14 items-center justify-center rounded-full bg-wax text-ink shadow-lift"
        >
          <span className="[&>svg]:size-7">{PICTOS.etincelle}</span>
        </motion.span>
      ) : null}
    </div>
  );
}

export function EtapeEtincelle({ atelier, b, maj, etincelle }: PropsEtape) {
  const { maxChoices } = useAgeUi();
  const passions = usePrecepteurStore((s) => s.passions);
  const listeA = MONDES_ATELIER[atelier.id].slice(0, maxChoices);
  const listeB = mondesSurprise(passions, maxChoices);
  const tousA = MONDES_ATELIER[atelier.id];
  const tousB = mondesSurprise(passions, 8);
  const a = trouverMonde(b.mondeA, tousA);
  const m = trouverMonde(b.mondeB, [...tousA, ...tousB]);
  const phase = !a ? 'A' : !m ? 'B' : 'fini';

  // Un choix remplace la liste (le bouton qui avait le focus disparaît) : le focus va à ce qui s'affiche ensuite (le titre de la
  // question suivante, ou la phrase de l'étincelle), pour que le clavier et le lecteur d'écran suivent le parcours.
  const cible = useRef<HTMLElement | null>(null);
  const apresChoix = useRef(false);
  const choisir = (patch: Partial<BrouillonStudio>) => {
    if (isSheetOpen()) return;
    apresChoix.current = true;
    // Une amorce encore intacte suit les nouveaux mondes. Une idée rédigée reste dans le projet.
    maj(etincelle && b.brief.trim() === amorceBrief(etincelle).trim() ? { ...patch, brief: '' } : patch);
  };
  useEffect(() => {
    if (!apresChoix.current) return;
    apresChoix.current = false;
    cible.current?.focus({ preventScroll: true });
    cible.current?.scrollIntoView?.({ block: 'nearest' });
  }, [phase]);

  const liste = phase === 'A' ? listeA : listeB;
  useTouchesChiffres(liste.length, (i) => {
    const monde = liste[i];
    if (!monde) return;
    if (phase === 'A') choisir({ mondeA: monde.id });
    else choisir({ mondeB: monde.id });
  }, phase !== 'fini');

  return (
    <div className="space-y-5">
      {phase === 'fini' && <Collision a={a} b={m} />}

      {phase === 'fini' ? (
        <div className="space-y-3 text-center">
          <p ref={(element) => { cible.current = element; }} tabIndex={-1} className="mx-auto max-w-xl font-display text-[1.5rem] leading-snug text-ink outline-none">
            {etincelle}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => choisir({ mondeA: null, mondeB: null })}>
              Changer la première idée
            </Button>
            <Button variant="ghost" size="sm" onClick={() => choisir({ mondeB: null })}>
              Changer la seconde
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <h2 ref={(element) => { cible.current = element; }} tabIndex={-1} className="text-center text-[1.25rem] text-ink outline-none">
            {phase === 'A' ? 'Choisis ta première idée' : `Avec quoi veux-tu mélanger « ${a?.label} » ?`}
          </h2>
          <div className="mx-auto grid max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2" role="group" aria-label="Les idées proposées">
            {liste.map((monde, i) => (
              <Choix
                key={monde.id}
                numero={i + 1}
                onClick={() => (phase === 'A' ? choisir({ mondeA: monde.id }) : choisir({ mondeB: monde.id }))}
              >
                {monde.label}
              </Choix>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
