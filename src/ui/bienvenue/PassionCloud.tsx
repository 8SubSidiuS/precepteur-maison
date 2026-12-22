'use client';

/**
 * Le nuage de passions : 12 bulles réparties à l'écran + « Mon truc à moi ».
 * Brique partagée par la rencontre (avec mesure furtive de la trajectoire, loi de Fitts)
 * et par « Mon espace » (ajout d'une passion).
 */

import { motion } from 'framer-motion';
import { Check, Mic, MicOff, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { useAgeBand } from '@/stores/useProfileStore';
import { cn } from '@/ui/cn';
import { useMotionTokens } from '@/ui/hooks';
import { Button, IconButton, Kbd } from '@/ui/kit';
import { DICTATION_ERROR_TEXT, useDictation } from '@/ui/lib/speech';
import { broadNuance, passionBubblesFor, type PassionBubble } from './catalog';
import { PassionGlyph } from './PassionGlyph';
import { stopRepeatedClick } from './clicks';

/** Tailles des deux champs de « Mon truc à moi » : la dictée les respecte comme la frappe. */
const NAME_MAX = 40;
const NUANCE_MAX = 120;

const TONES = ['bg-cap-soft', 'bg-kelp-soft', 'bg-wax-soft', 'bg-lilac-soft', 'bg-buoy-soft', 'bg-sea'];

export function PassionCloud({
  chosenIds,
  onPick,
  onCustom,
  pageSize,
}: {
  /** Identifiants des bulles déjà dans les passions de l'enfant (marquées d'une coche). */
  chosenIds: string[];
  /** Le clic transmet l'évènement : la rencontre y mesure la trajectoire du pointeur. */
  onPick: (bubble: PassionBubble, event: MouseEvent<HTMLButtonElement>) => void;
  onCustom: (event: MouseEvent<HTMLButtonElement>) => void;
  /** Nombre de sujets à présenter en même temps. */
  pageSize?: number;
}) {
  const tokens = useMotionTokens();
  // Les 12 bulles sont formulées pour l'âge : mots simples à 7 ans, centres d'intérêt d'ado à 14 ans.
  const bubbles = passionBubblesFor(useAgeBand());
  const [page, setPage] = useState(0);
  const firstItem = useRef<HTMLButtonElement>(null);
  const changing = useRef(false);
  useEffect(() => {
    if (changing.current) {
      changing.current = false;
      firstItem.current?.focus();
    }
  }, [page]);
  const pages = pageSize ? Math.ceil(bubbles.length / pageSize) : 1;
  const visible = pageSize ? bubbles.slice(page * pageSize, page * pageSize + pageSize) : bubbles;

  return (
    // Les colonnes suivent la largeur du nuage (conteneur), pas celle de la fenêtre : dans la feuille « Ajouter une passion »
    // (816 px au plus), quatre colonnes dès 1024 px de fenêtre laissaient ~114 px au nom, et « Architecture & constructions »
    // se coupait en « construction / s » (et « dinosaures » à 21 px). Mêmes seuils qu'avant pour la rencontre : 340 px de
    // fenêtre (308 de nuage, marges retirées), 640 px (580), 1 024 px (900).
    <div className="@container space-y-4">
      <ul className="grid grid-cols-1 items-start gap-3 @min-[308px]:grid-cols-2 @min-[580px]:grid-cols-3 @min-[900px]:grid-cols-4" aria-label="Passions">
        {visible.map((bubble, index) => {
          const chosen = chosenIds.includes(bubble.id);
          return (
            <li key={bubble.id} className="h-full">
              <motion.button
                ref={index === 0 ? firstItem : undefined}
                type="button"
                initial={tokens.calm ? false : { opacity: 0, scale: 0.9, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ ...tokens.spring, delay: tokens.calm ? 0 : index * 0.03 }}
                onClick={(event) => onPick(bubble, event)}
                aria-pressed={chosen}
                className={cn(
                  // Sur un petit écran, l'icône passe au-dessus du nom : un mot long (« dinosaures ») ne déborde pas de la bulle.
                  'tap relative flex h-full min-h-[4rem] w-full cursor-pointer flex-col items-start justify-center gap-1.5 rounded-[calc(var(--r-card)*0.9)] border-2 px-3.5 py-3 text-left text-[0.95rem] font-semibold leading-tight text-ink transition-colors min-[480px]:flex-row min-[480px]:items-center min-[480px]:gap-2.5',
                  TONES[(page * (pageSize ?? 0) + index) % TONES.length],
                  chosen ? 'border-accent' : 'border-transparent hover:border-ink-faint'
                )}
              >
                <span className="flex shrink-0 items-center" aria-hidden="true">
                  <PassionGlyph passion={bubble} className="size-7" />
                </span>
                <span className="min-w-0 max-w-full flex-1 [overflow-wrap:anywhere]">{bubble.label}</span>
                {chosen ? (
                  <span className="absolute right-2 top-2 flex size-5 items-center justify-center rounded-full bg-kelp text-raised">
                    <Check className="size-3.5" strokeWidth={3} />
                    <span className="sr-only">Déjà choisie</span>
                  </span>
                ) : null}
              </motion.button>
            </li>
          );
        })}
        <li className="h-full">
          <button
            type="button"
            onClick={onCustom}
            className="tap flex h-full min-h-[4rem] w-full cursor-pointer items-center gap-2.5 rounded-[calc(var(--r-card)*0.9)] border-2 border-dashed border-ink-faint px-3.5 py-3 text-left text-[0.95rem] font-semibold text-ink-soft transition-colors hover:border-accent hover:text-ink"
          >
            <Plus className="size-6 shrink-0" aria-hidden="true" />
            Mon truc à moi
          </button>
        </li>
      </ul>
      {pages > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-ink-soft" aria-live="polite">Page {page + 1} sur {pages}</span>
          <Button size="sm" onClick={() => {
            changing.current = true;
            setPage((p) => (p + 1) % pages);
          }}>
            {page === pages - 1 ? 'Revoir les premières idées' : 'Voir d’autres idées'}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Les trois nuances d'une bulle (+ « Un peu de tout »). Un clic = on ajoute la passion.
 * Le second clic d'un double clic sur la bulle tombe ici, sur la première nuance que l'enfant n'a pas encore lue :
 * il est écarté (`stopRepeatedClick`), la nuance se choisit d'un clic à part.
 */
export function NuancePanel({
  bubble,
  onPick,
  allowAny = true,
  showKeys,
}: {
  bubble: PassionBubble;
  onPick: (nuance: string) => void;
  allowAny?: boolean;
  /** Affiche les touches 1, 2, 3 (le parent branche les raccourcis). */
  showKeys?: boolean;
}) {
  return (
    <div className="grid gap-3" onClickCapture={stopRepeatedClick}>
      {bubble.nuances.map((nuance, index) => (
        <button
          key={nuance}
          type="button"
          onClick={() => onPick(nuance)}
          className="tap flex w-full cursor-pointer items-center gap-3 rounded-btn border-2 border-line bg-raised px-4 py-3 text-left transition-colors hover:border-accent"
        >
          <span className="min-w-0 flex-1 leading-snug text-ink">{nuance}</span>
          {showKeys ? <Kbd>{index + 1}</Kbd> : null}
        </button>
      ))}
      {allowAny ? (
        <button
          type="button"
          onClick={() => onPick(broadNuance(bubble.label))}
          className="tap w-full cursor-pointer rounded-btn border-2 border-dashed border-line px-4 py-3 text-left text-ink-soft transition-colors hover:border-accent hover:text-ink"
        >
          Un peu de tout
        </button>
      ) : null}
    </div>
  );
}

/**
 * Bouton micro : dicter son idée plutôt que de la taper (si le navigateur sait écouter). Quand l'écoute échoue (micro refusé,
 * dictée impossible), `onProblem` reçoit la phrase à montrer à l'enfant (et `null` quand elle n'a plus lieu d'être) : le champ
 * à côté est le repli, mais le bouton ne doit pas avoir l'air de ne rien faire.
 */
export function DictateButton({ onText, onProblem }: { onText: (text: string) => void; onProblem?: (text: string | null) => void }) {
  const { supported, listening, transcript, start, stop, error } = useDictation();
  const onTextRef = useRef(onText);
  const onProblemRef = useRef(onProblem);
  useEffect(() => {
    onTextRef.current = onText;
    onProblemRef.current = onProblem;
  });

  useEffect(() => {
    if (transcript) onTextRef.current(transcript);
  }, [transcript]);

  // Une erreur arrivée après quelques mots déjà dictés n'a rien à dire : ces mots sont dans le champ.
  const problem = error && !listening && transcript.trim() === '' ? DICTATION_ERROR_TEXT[error] : null;
  useEffect(() => {
    onProblemRef.current?.(problem);
  }, [problem]);

  if (!supported) return null;
  return (
    <IconButton
      label={listening ? 'Arrêter la dictée' : 'Dicter à voix haute'}
      icon={listening ? <MicOff /> : <Mic />}
      active={listening}
      onClick={listening ? stop : start}
    />
  );
}

/** « Mon truc à moi » : un nom, et si on veut ce qu'on préfère dedans. */
export function CustomPassionForm({
  onSubmit,
  submitLabel = 'Ajouter',
}: {
  onSubmit: (name: string, nuance: string) => void;
  submitLabel?: string;
}) {
  const [name, setName] = useState('');
  const [nuance, setNuance] = useState('');
  const [micProblem, setMicProblem] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    onSubmit(name.trim(), nuance.trim());
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="passion-perso-nom" className="block font-medium text-ink">
          C’est quoi, ton truc à toi ?
        </label>
        <div className="flex items-center gap-2">
          <input
            id="passion-perso-nom"
            value={name}
            maxLength={NAME_MAX}
            autoComplete="off"
            spellCheck={false}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            placeholder="Judo, voile, dinosaures…"
            className="tap min-w-0 flex-1 rounded-btn border-2 border-line bg-raised px-4 text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
          />
          <DictateButton onText={(text) => setName(text.slice(0, NAME_MAX))} onProblem={setMicProblem} />
        </div>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="passion-perso-nuance" className="block font-medium text-ink">
          Ce que tu préfères dedans <span className="font-normal text-ink-faint">(facultatif)</span>
        </label>
        <div className="flex items-center gap-2">
          <input
            id="passion-perso-nuance"
            value={nuance}
            maxLength={NUANCE_MAX}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setNuance(e.target.value)}
            placeholder="Les combats, les records, les secrets…"
            className="tap min-w-0 flex-1 rounded-btn border-2 border-line bg-raised px-4 text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
          />
          <DictateButton onText={(text) => setNuance(text.slice(0, NUANCE_MAX))} onProblem={setMicProblem} />
        </div>
      </div>
      <div role="status" aria-live="polite">
        {micProblem ? <p className="text-[0.9rem] font-medium text-hint">{micProblem}</p> : null}
      </div>
      <Button type="submit" variant="primary" size="lg" disabled={!name.trim()} icon={<Plus />}>
        {submitLabel}
      </Button>
    </form>
  );
}
