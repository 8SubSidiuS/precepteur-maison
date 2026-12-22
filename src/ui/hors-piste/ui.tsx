'use client';

/**
 * Petites briques partagées par les dossiers du Détective et le Studio :
 * choix tactiles, retours bienveillants, pagination, dictée, fête non bloquante.
 * Toutes en jetons « Cartes & Horizons » (jamais de rouge pour une erreur).
 */

import { motion } from 'framer-motion';
import { Check, ChevronLeft, ChevronRight, Lightbulb, Mic } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { translateAzertyTopRowToDigit } from '@/engines/hardware-ergonomics/azerty-copilot';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useMotionTokens, useUiSound } from '@/ui/hooks';
import { Celebrate, IconButton, Kbd } from '@/ui/kit';
import { DICTATION_ERROR_TEXT, useDictation } from '@/ui/lib/speech';
import { personnaliser, sansEmoji } from './texte';

/* -------------------------------------------------------------------------- */
/* Texte adapté (prénom, parent, plus aucun emoji à aucun âge)                  */
/* -------------------------------------------------------------------------- */

/**
 * Le texte tel que l'enfant le lit : son prénom, celui de son parent, et JAMAIS un emoji du système, à aucun âge (Tome 14, K4, C-15). Avant,
 * seuls les 13 ans et plus en étaient privés : les emoji des moteurs (🚨, 🔍, 📏, ⛴️…) se mêlaient à la gouache chez les plus jeunes.
 */
export function useTexte() {
  const childName = useProfileStore((s) => s.childName);
  const parentNickname = useProfileStore((s) => s.parentNickname);
  return useCallback((text: string) => sansEmoji(personnaliser(text, { childName, parentNickname })), [childName, parentNickname]);
}

/* -------------------------------------------------------------------------- */
/* Choix tactile                                                               */
/* -------------------------------------------------------------------------- */

export type EtatChoix = 'libre' | 'choisi' | 'juste' | 'indice' | 'ecarte';

const STYLES_CHOIX: Record<EtatChoix, string> = {
  libre: 'border-line bg-raised text-ink hover:border-accent hover:shadow-soft',
  choisi: 'border-accent bg-accent-soft text-ink',
  juste: 'border-kelp bg-kelp-soft text-ink',
  indice: 'border-hint/60 bg-hint-soft text-ink',
  ecarte: 'border-line/60 bg-bg-deep/40 text-ink-soft',
};

/** Grand bouton de réponse : touche 1/2/3/4 affichée, retour par la couleur ET par l’icône. */
export function Choix({
  numero,
  etat = 'libre',
  disabled,
  onClick,
  children,
  className,
  pressed,
}: {
  numero?: number;
  etat?: EtatChoix;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
  pressed?: boolean;
}) {
  const play = useUiSound();
  const { calm } = useMotionTokens();
  return (
    <motion.button
      type="button"
      disabled={disabled}
      aria-pressed={pressed ?? (etat === 'choisi' || etat === 'juste' ? true : undefined)}
      onClick={() => {
        play('pick');
        onClick?.();
      }}
      animate={etat === 'juste' && !calm ? { scale: [1, 1.025, 1] } : { scale: 1 }}
      transition={{ duration: 0.28 }}
      className={cn(
        'tap flex w-full cursor-pointer items-start gap-3 break-words rounded-btn border-2 px-4 py-3 text-left font-medium leading-snug transition-colors',
        // Une option déjà écartée ou déjà essayée (l'enfant a trouvé) se lit toujours : sa couleur la met de côté, pas une opacité qui la
        // faisait tomber à 3,0-3,9:1 (ce sont pourtant les autres estimations qu'il peut lire pour comprendre).
        'disabled:cursor-not-allowed',
        (etat === 'libre' || etat === 'choisi') && 'disabled:opacity-60',
        STYLES_CHOIX[etat],
        className
      )}
    >
      {numero !== undefined ? (
        <span className="mt-0.5 shrink-0" aria-hidden="true">
          <Kbd>{numero}</Kbd>
        </span>
      ) : null}
      <span className="min-w-0 flex-1">{children}</span>
      {etat === 'juste' ? <Check className="mt-0.5 size-5 shrink-0 text-kelp" aria-label="Bien vu" /> : null}
      {etat === 'indice' ? <Lightbulb className="mt-0.5 size-5 shrink-0 text-hint" aria-label="Indice" /> : null}
    </motion.button>
  );
}

/** Touches 1…n (et la rangée AZERTY sans Maj) pour choisir plus vite, sauf dans un champ de texte. */
export function useTouchesChiffres(nombre: number, onChoisir: (index: number) => void, actif = true) {
  const rappel = useRef(onChoisir);
  useEffect(() => {
    rappel.current = onChoisir;
  });
  useEffect(() => {
    if (!actif) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const cible = event.target as HTMLElement | null;
      if (cible?.closest('dialog, [role="dialog"]')) return;
      if (cible && (cible.tagName === 'INPUT' || cible.tagName === 'TEXTAREA' || cible.isContentEditable)) return;
      const { translatedChar } = translateAzertyTopRowToDigit(event.key, true);
      const valeur = Number(translatedChar);
      if (Number.isInteger(valeur) && valeur >= 1 && valeur <= nombre) {
        event.preventDefault();
        rappel.current(valeur - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [nombre, actif]);
}

/* -------------------------------------------------------------------------- */
/* Retours (indice, bravo, info)                                              */
/* -------------------------------------------------------------------------- */

const STYLES_RETOUR = {
  juste: 'border-kelp/30 bg-kelp-soft',
  indice: 'border-hint/40 bg-hint-soft',
  info: 'border-cap/20 bg-cap-soft',
  magie: 'border-lilac/25 bg-lilac-soft',
} as const;

/** Retour court et bienveillant (zone `aria-live`). L’erreur n’est jamais rouge : ambre = « pas encore ». */
export function Retour({
  ton,
  titre,
  children,
  className,
}: {
  ton: keyof typeof STYLES_RETOUR;
  titre?: string;
  children: ReactNode;
  className?: string;
}) {
  const { base, calm } = useMotionTokens();
  return (
    <motion.div
      role="status"
      aria-live="polite"
      initial={calm ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: base }}
      className={cn('reading break-words rounded-card border p-4 text-[1rem] leading-relaxed text-ink', STYLES_RETOUR[ton], className)}
    >
      {titre ? <p className="mb-1 font-display text-[1.05rem]">{titre}</p> : null}
      <div className="space-y-2">{children}</div>
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/* Fête non bloquante                                                          */
/* -------------------------------------------------------------------------- */

export function useFete() {
  const [message, setMessage] = useState<string | null>(null);
  const fini = useCallback(() => setMessage(null), []);
  const element = <Celebrate show={message !== null} message={message ?? ''} onDone={fini} />;
  return { fete: setMessage, element };
}

/* -------------------------------------------------------------------------- */
/* Pagination douce (jamais plus de `maxChoices` cartes d’un coup)             */
/* -------------------------------------------------------------------------- */

export function usePagine<T>(elements: T[], taille: number, pageInitiale = 0) {
  const pages = Math.max(1, Math.ceil(elements.length / Math.max(1, taille)));
  const [page, setPage] = useState(Math.min(pageInitiale, pages - 1));
  const courante = Math.min(page, pages - 1);
  return {
    page: courante,
    pages,
    visibles: elements.slice(courante * taille, courante * taille + taille),
    debut: courante * taille,
    precedente: () => setPage(Math.max(0, courante - 1)),
    suivante: () => setPage(Math.min(pages - 1, courante + 1)),
    aller: (n: number) => setPage(Math.max(0, Math.min(pages - 1, n))),
  };
}

export function Pagination({
  page,
  pages,
  onPrecedente,
  onSuivante,
  libelle,
}: {
  page: number;
  pages: number;
  onPrecedente: () => void;
  onSuivante: () => void;
  libelle: string;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label={libelle} className="flex items-center justify-center gap-2">
      <IconButton label="Page précédente" icon={<ChevronLeft />} onClick={onPrecedente} disabled={page === 0} />
      <div className="flex items-center gap-1.5" aria-hidden="true">
        {Array.from({ length: pages }, (_, i) => (
          <span key={i} className={cn('h-2 rounded-full transition-all', i === page ? 'w-6 bg-accent' : 'w-2 bg-line')} />
        ))}
      </div>
      <span className="sr-only">
        {libelle} : page {page + 1} sur {pages}
      </span>
      <IconButton label="Page suivante" icon={<ChevronRight />} onClick={onSuivante} disabled={page >= pages - 1} />
    </nav>
  );
}

/* -------------------------------------------------------------------------- */
/* Dictée « talkie-walkie » pour les champs de texte                          */
/* -------------------------------------------------------------------------- */

/**
 * Maintiens pour parler : le texte dicté est ajouté au champ au relâchement (caché si le navigateur ne dicte pas du tout).
 * Quand l'écoute échoue (micro refusé, pas de micro, service injoignable), le bouton le dit, sans reproche, et rappelle que
 * l'écrit reste possible : sans ce mot, l'enfant maintiendrait le bouton sans comprendre pourquoi rien n'arrive.
 */
export function BoutonDicter({ onTexte, className, retenirDestinataire = false }: {
  onTexte: (texte: string) => void;
  className?: string;
  retenirDestinataire?: boolean;
}) {
  const { supported, listening, transcript, start, stop, error } = useDictation();
  const dejaEnvoye = useRef('');
  const destinataire = useRef(onTexte);
  const play = useUiSound();
  const idMessage = useId();
  const commencer = () => {
    dejaEnvoye.current = '';
    destinataire.current = onTexte;
    start();
  };

  useEffect(() => {
    if (!listening && transcript && transcript !== dejaEnvoye.current) {
      dejaEnvoye.current = transcript;
      (retenirDestinataire ? destinataire.current : onTexte)(transcript);
    }
  }, [listening, transcript, onTexte, retenirDestinataire]);

  if (!supported) return null;
  return (
    <div className="flex min-w-0 max-w-full flex-col items-start gap-1.5">
      <button
        type="button"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          play('soft');
          commencer();
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !listening) {
            e.preventDefault();
            commencer();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') stop();
        }}
        // Pas d'aria-pressed : le libellé change déjà (« Maintiens pour parler » / « Je t'écoute… »), il dit l'état ; les deux ensemble faisaient
        // annoncer « Je t'écoute…, activé ».
        aria-describedby={error ? idMessage : undefined}
        className={cn(
          'tap inline-flex cursor-pointer items-center gap-2 rounded-btn border-2 px-4 text-[0.92rem] font-medium transition-colors',
          listening ? 'border-accent bg-accent-soft text-ink' : 'border-line bg-raised text-ink-soft hover:border-ink-faint hover:text-ink',
          className
        )}
      >
        <Mic className="size-5" />
        {listening ? 'Je t’écoute…' : 'Maintiens pour parler'}
      </button>
      {/* Zone vivante toujours présente (vide et hors flux tant qu'il n'y a rien à dire) : le lecteur d'écran annonce le mot. */}
      <p id={idMessage} role="status" className={error ? 'text-[0.88rem] font-medium text-hint' : 'sr-only'}>
        {error ? DICTATION_ERROR_TEXT[error] : null}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Surlignage du bluff                                                         */
/* -------------------------------------------------------------------------- */

/** Texte dont un passage est surligné en ambre doux (« rembobinage doux »). */
export function TexteSurligne({ texte, passage, actif }: { texte: string; passage: string; actif: boolean }) {
  const index = texte.toLocaleLowerCase('fr-FR').indexOf(passage.toLocaleLowerCase('fr-FR'));
  if (!actif || index === -1) return <>{texte}</>;
  return (
    <>
      {texte.slice(0, index)}
      <mark className="rounded-md bg-hint-soft px-1.5 py-0.5 font-semibold text-ink underline decoration-hint decoration-2 underline-offset-4">
        {texte.slice(index, index + passage.length)}
      </mark>
      {texte.slice(index + passage.length)}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Mise en page des cartes illustrées (dossiers, ateliers)                    */
/* -------------------------------------------------------------------------- */

/**
 * 3 cartes (6-8 ans) : colonnes verticales. 4 cartes (9-12) : 2 colonnes à cartes « en ligne »
 * (tout tient à l’écran sans défiler), puis 4 colonnes verticales sur grand écran. 5 cartes (13+) : 2 colonnes en ligne.
 */
export function useMiseEnPageCartes() {
  const { maxChoices } = useAgeUi();
  if (maxChoices <= 3) {
    return { grille: 'sm:grid-cols-3', carte: 'flex-col', art: 'w-full' };
  }
  if (maxChoices === 4) {
    return {
      grille: 'md:grid-cols-2 xl:grid-cols-4',
      carte: 'flex-col md:flex-row md:items-center xl:flex-col xl:items-stretch',
      art: 'w-full md:w-[40%] md:shrink-0 xl:w-full',
    };
  }
  return {
    grille: 'md:grid-cols-2',
    carte: 'flex-col md:flex-row md:items-center',
    art: 'w-full md:w-[34%] md:shrink-0',
  };
}
