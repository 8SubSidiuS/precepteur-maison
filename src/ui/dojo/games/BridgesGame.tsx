'use client';

/**
 * 5.1 · Une couleur par matière — chaque document se range d'un clic dans le dossier de sa matière
 * Les touches 1 à 6 suivent « Ajouter un devoir », de Maths à Physique-chimie.
 * L’exercice propose cinq documents. « Autre » est réservé à la feuille de devoir, hors du jeu.
 * Remplace l'ancien bloc « Ponts-Couleurs » du DojoErgotherapyHub.
 */

import { AnimatePresence, motion } from 'framer-motion';
import { Illustration } from './Illustration';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CoreSubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import { cn } from '@/ui/cn';
import { CORE_SUBJECT_ORDER } from '@/stores/subjectOrder';
import { useCalmMotion, useUiSound } from '@/ui/hooks';
import { Kbd, SUBJECTS } from '@/ui/kit';
import { digitFromKey } from '../azerty';
import { DemoCursor } from '../DemoCursor';
import { Dots, Hint, isTypingTarget } from './parts';
import type { GameProps } from '../scale';

/** `question` : le premier indice, sans la réponse. `clue` : le second, qui donne la matière. */
const DOCS: Array<{ name: string; subject: CoreSubjectBridgeColor; question: string; clue: string }> = [
  { name: 'Les fractions — fiche d’exercices', subject: 'ROUGE_MATHS', question: 'Dans quelle matière apprends-tu les fractions ?', clue: 'la fiche de fractions' },
  { name: 'L’Odyssée — chapitre 3', subject: 'BLEU_FRANCAIS', question: 'L’Odyssée est un long récit. Dans quelle matière lis-tu des récits ?', clue: 'l’Odyssée' },
  { name: 'La cellule — schéma à légender', subject: 'VERT_SVT', question: 'Les plantes et les animaux sont faits de cellules. Quelle matière étudie les êtres vivants ?', clue: 'la cellule' },
  { name: 'Athènes et la démocratie', subject: 'JAUNE_HISTOIRE_GEO', question: 'Cette fiche parle de la Grèce antique. Quelle matière raconte le passé ?', clue: 'Athènes' },
  { name: 'My family — vocabulary', subject: 'VIOLET_ANGLAIS', question: 'Dans quelle langue ce titre est-il écrit ?', clue: 'la fiche « My family »' },
];

const COULEUR_CHEMISE: Record<CoreSubjectBridgeColor, string> = {
  ROUGE_MATHS: 'rouge', BLEU_FRANCAIS: 'bleue', JAUNE_HISTOIRE_GEO: 'jaune', VERT_SVT: 'verte', VIOLET_ANGLAIS: 'violette',
  ORANGE_PHYSIQUE_CHIMIE: 'jaune',
};

export function BridgesGame({ onWin }: GameProps) {
  const play = useUiSound();
  const calm = useCalmMotion();
  const [index, setIndex] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [hint, setHint] = useState<string | null>(null);
  /** Le document déjà mal rangé une fois : la matière n'est donnée qu'à la deuxième erreur. */
  const [missed, setMissed] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<HTMLImageElement>(null);
  const [trajet, setTrajet] = useState<{ index: number; x: number; y: number; dx: number; dy: number } | null>(null);
  const demoFolderRef = useRef<HTMLButtonElement>(null);
  const [demo, setDemo] = useState(true);
  const stopDemo = useCallback(() => setDemo(false), []);
  const doc = DOCS[Math.min(index, DOCS.length - 1)];
  const done = index >= DOCS.length;

  const choose = (folder: CoreSubjectBridgeColor) => {
    if (done) return;
    if (folder !== doc.subject) {
      setHint(missed === index ? `Pas encore. Indice : ${doc.clue} se range dans « ${SUBJECTS[doc.subject].label} ».` : `Pas encore. ${doc.question}`);
      setMissed(index);
      return;
    }
    const cadre = wrapRef.current;
    const source = sourceRef.current?.getBoundingClientRect();
    const cible = cadre?.querySelector(`[data-dossier="${folder}"] img`)?.getBoundingClientRect();
    if (!calm && cadre && source && cible) {
      const origine = cadre.getBoundingClientRect();
      const x = source.left + source.width / 2;
      const y = source.top + source.height / 2;
      setTrajet({ index, x: x - origine.left, y: y - origine.top, dx: cible.left + cible.width / 2 - x, dy: cible.top + cible.height * 0.4 - y });
    }
    play('pick');
    setHint(null);
    setCounts((c) => ({ ...c, [folder]: (c[folder] ?? 0) + 1 }));
    setIndex((i) => i + 1);
  };

  // Touches 1 à 6 (chiffres AZERTY sans Maj) = les dossiers, dans l'ordre des matières du reste de l'application.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Une touche tenue (événement répété) range un seul document, pas les suivants.
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
      const digit = digitFromKey(event.key, true);
      if (!digit) return;
      const folder = CORE_SUBJECT_ORDER[Number(digit.digit) - 1];
      if (folder) choose(folder);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    if (!done) return;
    play('step');
    const id = window.setTimeout(onWin, 700);
    return () => window.clearTimeout(id);
  }, [done, onWin, play]);

  return (
    <div ref={wrapRef} className="relative space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Dots done={Math.min(index, DOCS.length)} total={DOCS.length} label="Documents rangés" />
      </div>

      <div className="relative isolate flex min-h-32 items-center justify-center overflow-hidden rounded-card bg-bg-deep/40 p-4">
        <Illustration motif="bureau" className="absolute inset-0 -z-10 size-full rounded-none" />
        <AnimatePresence initial={false} mode="popLayout">
          {!done ? (
            <motion.div
              key={doc.name}
              initial={calm ? false : { y: -16, opacity: 0, rotate: -2 }}
              animate={{ y: 0, opacity: 1, rotate: 0 }}
              exit={{ opacity: 0, transition: { duration: 0 } }}
              transition={{ type: 'spring', stiffness: 420, damping: 26 }}
              className="flex items-center gap-3 rounded-card border border-line bg-raised px-5 py-4 shadow-soft"
            >
              <img ref={sourceRef} alt="" src="/illustrations/gouache-v1/permis-fiche.webp" className="size-10 shrink-0 object-contain" />
              <div>
                <p className="text-[0.78rem] font-semibold uppercase tracking-[0.12em] text-ink-faint">Document à ranger</p>
                <p className="font-display text-[1.25rem] text-ink">{doc.name}</p>
              </div>
            </motion.div>
          ) : (
            <motion.p key="done" initial={calm ? false : { opacity: 0 }} animate={{ opacity: 1 }} className="rounded-btn bg-raised px-4 py-2 font-display text-[1.25rem] text-ink">
              Tout est rangé, chaque couleur à sa place !
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6" role="group" aria-label="Les 6 dossiers de couleur">
        {CORE_SUBJECT_ORDER.map((folder, i) => {
          const meta = SUBJECTS[folder];
          return (
            <button
              key={folder}
              data-dossier={folder}
              ref={folder === DOCS[0].subject ? demoFolderRef : undefined}
              type="button"
              onClick={() => choose(folder)}
              disabled={done}
              className="tap relative flex cursor-pointer flex-col items-center gap-1.5 rounded-btn border-2 px-2 py-3 text-ink transition-transform hover:-translate-y-0.5 active:translate-y-0.5 disabled:opacity-70"
              style={{ background: meta.soft, borderColor: meta.color }}
            >
              <span className="relative block w-[min(5.5rem,80%)]">
                <img alt="" draggable={false} className={cn('block aspect-[1.55] w-full object-contain',
                  folder === 'ORANGE_PHYSIQUE_CHIMIE' && 'hue-rotate-[-24deg]')} src={`/illustrations/gouache-v1/jeu-chemise-${COULEUR_CHEMISE[folder]}.webp`} />
                <span className="absolute inset-x-0 bottom-[11%] flex justify-center text-slate-900 [&>svg]:size-4">{meta.icon}</span>
              </span>
              <span className="text-[0.88rem] font-semibold leading-tight">{meta.short}</span>
              <Kbd className="absolute right-1.5 top-1.5 text-[0.7rem]">{i + 1}</Kbd>
              <span className={cn('text-[0.75rem] text-ink-soft', !counts[folder] && 'opacity-0')} aria-hidden={!counts[folder]}>
                {counts[folder] ?? 0} rangé{(counts[folder] ?? 0) > 1 ? 's' : ''}
              </span>
            </button>
          );
        })}
      </div>
      {trajet && !calm && <motion.img key={trajet.index} alt="" src="/illustrations/gouache-v1/permis-fiche.webp"
        className="pointer-events-none absolute z-20 -ml-5 -mt-5 size-10 object-contain" style={{ left: trajet.x, top: trajet.y, marginTop: '-1.25rem' }}
        initial={{ x: 0, y: 0, rotate: -5 }} animate={{ x: trajet.dx, y: trajet.dy, rotate: 0, scale: .65, opacity: [1, 1, 0] }}
        transition={{ duration: .38, ease: 'easeInOut' }} onAnimationComplete={() => setTrajet((last) => last?.index === trajet.index ? null : last)} />}
      {demo && index === 0 ? <DemoCursor containerRef={wrapRef} targets={[{ ref: demoFolderRef }]} onDone={stopDemo} /> : null}
      <Hint tone={hint ? 'hint' : 'info'}>{hint ?? (done ? undefined : 'Choisis la matière ou tape son numéro.')}</Hint>
    </div>
  );
}
