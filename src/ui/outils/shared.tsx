'use client';

/**
 * Briques communes aux outils : saisie AZERTY sans Maj, validation d'une compétence du Permis PC,
 * bandeau « compétence acquise » et copie d'un résultat pour le coller dans un exercice.
 */

import { Check, ClipboardCopy } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
} from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { cn } from '@/ui/cn';
import { digitFromKey } from '@/ui/dojo/azerty';
import { SKILL_TEXTS, TOTAL_SKILLS, computeDojoProgress } from '@/ui/dojo/curriculum';
import { useAppleKeyboard } from '@/ui/dojo/useAppleKeyboard';
import { useUiSound } from '@/ui/hooks';
import { recordSkillValidated } from '@/ui/journal/recording';
import { Button, ButtonLink, Card, Stamp } from '@/ui/kit';
import { useToolInHomework } from './place';

/**
 * Pour tout ce que l'enfant écrit lui-même (un verbe, un mot anglais, un texte collé, un énoncé) : un mot très long
 * (un lien, ou des touches pressées au hasard) se coupe au lieu de déborder, sinon toute la page défile de côté sur téléphone.
 */
export const FREE_TEXT = '[overflow-wrap:anywhere]';

/** Champ de texte où `& é " ' ( - è _ ç à` écrivent 1 2 3 4 5 6 7 8 9 0 sans toucher Maj. */
export function AzertyInput({
  value,
  onValueChange,
  onKeyDown,
  className,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  onValueChange: (value: string) => void;
}) {
  const auto = usePrecepteurStore((s) => s.autoDigitsWithoutShift);
  const countConverted = usePrecepteurStore((s) => s.incrementAutoConvertedDigits);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
    const mapped = digitFromKey(event.key, auto);
    if (!mapped?.converted) return;
    event.preventDefault();
    countConverted();
    const input = event.currentTarget;
    // Le chiffre passe par le navigateur comme s'il avait été tapé : Ctrl + Z, dans ce champ, défait alors aussi les
    // chiffres écrits avec les touches du haut (une valeur posée par le code efface l'historique du champ : Ctrl + Z ne faisait rien).
    if (typeof document.execCommand === 'function' && document.execCommand('insertText', false, mapped.digit)) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    const next = `${input.value.slice(0, start)}${mapped.digit}${input.value.slice(end)}`;
    onValueChange(next);
    window.requestAnimationFrame(() => input.setSelectionRange(start + 1, start + 1));
  };

  return (
    <input
      {...rest}
      value={value}
      onChange={(e: ChangeEvent<HTMLInputElement>) => onValueChange(e.target.value)}
      onKeyDown={handleKeyDown}
      className={cn(
        'rounded-btn border-2 border-line bg-raised px-3.5 text-ink outline-none focus:border-accent',
        className
      )}
    />
  );
}

/**
 * Valide une compétence du niveau 4 quand l'outil est réussi. Idempotent : un outil refait
 * ne re-célèbre rien. `earned` passe à vrai pendant la visite où la compétence vient d'être gagnée.
 */
export function useToolSkill(skillId: string) {
  const done = usePrecepteurStore((s) => Boolean(s.completedDojoSkills[skillId]));
  const [celebrating, setCelebrating] = useState(false);
  const [earned, setEarned] = useState(false);
  const fired = useRef(false);

  const complete = useCallback(() => {
    if (fired.current) return;
    fired.current = true;
    const store = usePrecepteurStore.getState();
    const already = Boolean(store.completedDojoSkills[skillId]);
    store.completeDojoSubSkill(skillId, 4);
    if (!already) {
      recordSkillValidated(skillId);
      setEarned(true);
      setCelebrating(true);
    }
  }, [skillId]);

  const stop = useCallback(() => setCelebrating(false), []);
  return { done, earned, complete, celebrating, stop };
}

/** Bandeau doux affiché quand l'outil valide une compétence du permis. */
export function SkillBanner({ skillId, earned }: { skillId: string; earned: boolean }) {
  const completed = usePrecepteurStore((s) => s.completedDojoSkills);
  const inHomework = useToolInHomework();
  // Comme le Dojo (`MedalsStrip`) : seules les compétences du permis comptent, sur le total du permis. Un identifiant venu d'ailleurs
  // (une sauvegarde d'une autre version) ne fait pas afficher « 18 / 17 », et le total n'est pas écrit en dur ici.
  const count = useMemo(() => computeDojoProgress(completed, []).done, [completed]);
  if (inHomework || !completed[skillId]) return null;
  const code = skillId.replace('dojo-', '').replace('-', '.');
  return (
    <Card tone="kelp" className="flex flex-wrap items-center gap-4 p-4">
      <Stamp label="Réussi" sublabel="Permis PC" tone="kelp" animate={earned} />
      {/* Une base de largeur : sans elle, sur téléphone, la phrase se serre entre le tampon et le bouton (80 px de large). */}
      <p className="min-w-0 flex-1 basis-48 text-ink">
        Le défi <strong className="font-semibold">« {SKILL_TEXTS[skillId]?.title ?? code} »</strong>
        {earned ? ' vient d’entrer dans ton permis' : ' est dans ton permis'} ({count} / {TOTAL_SKILLS}).
      </p>
      <ButtonLink href="/dojo" variant="ghost" size="sm">
        Voir mon permis
      </ButtonLink>
    </Card>
  );
}

/**
 * Copie un résultat pour le coller (Ctrl + V) dans l'exercice ou le cahier (le mot suit le libellé du bouton).
 * `showText` : montrer le texte copié à côté du bouton (non, quand il est déjà lisible juste au-dessus : un tableau de
 * six lignes ne tient pas dans une phrase). Si le presse-papiers refuse, le dire : un bouton qui ne fait rien en silence
 * laisse croire que c'est copié.
 */
export function CopyResultButton({
  text,
  label = 'Copier pour mon exercice',
  showText = true,
  copiedHint,
}: {
  text: string;
  label?: string;
  showText?: boolean;
  copiedHint?: string;
}) {
  const play = useUiSound();
  const apple = useAppleKeyboard();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copied = state === 'copied';
  const where = /cahier/i.test(label) ? 'cahier' : 'exercice';
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        variant="secondary"
        icon={copied ? <Check /> : <ClipboardCopy />}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setState('copied');
            play('step');
          } catch {
            // Presse-papiers refusé ou absent (page non sécurisée, navigateur ancien).
            setState('failed');
          }
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setState('idle'), 4000);
        }}
      >
        {copied ? 'Copié' : label}
      </Button>
      <span className="text-[0.9rem] text-ink-soft" aria-live="polite">
        {copied
          ? copiedHint ?? `Colle-le dans ton ${where} sur l’ordinateur, avec ${apple ? '⌘' : 'Ctrl'} + V.`
          : state === 'failed'
            ? `Je n’ai pas pu copier.${showText ? ` Tu peux recopier à la main : ${text}` : ' Tu peux sélectionner le texte et le copier à la main.'}`
            : showText
              ? text
              : null}
      </span>
    </div>
  );
}

/**
 * Le vrai signe moins (−) pour un tiret du clavier qui en tient lieu : « cale -3 » devient « cale −3 », « (-3) + (+2) = -1 » devient
 * « (−3) + (+2) = −1 », « (-) » devient « (−) ». Les textes des micro-outils sont écrits avec le tiret du clavier ; à côté de
 * « Cale −3 » (le bouton du même niveau, écrit avec le vrai signe), un petit trait collé au chiffre se lit comme un tiret de phrase.
 * Un tiret qui suit une lettre ou un chiffre (« porte-clés », « 3-5 ») n'est jamais touché.
 */
export function withMinusSign(text: string): string {
  return text.replace(/\(-\)/g, '(−)').replace(/(^|[\s(=+×÷:])-(?=\d)/g, '$1−');
}

/** Retire l'emoji de tête des phrases du moteur. */
export function stripLeadingSymbols(text: string): string {
  return text.replace(/^[^\p{L}\p{N}]+/u, '').trim();
}
