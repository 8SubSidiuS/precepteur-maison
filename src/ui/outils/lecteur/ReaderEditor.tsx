'use client';

/**
 * Saisie du texte : l'enfant colle ou tape sa consigne, sa leçon, son texte. 8 000 caractères au plus.
 * Rien n'est jamais perdu : « Effacer » et « Recoller les lignes » proposent « Annuler ».
 */

import { BookOpen, Eraser, Undo2, WrapText } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { READER_MAX_CHARS, clampReaderText, looksHardWrapped, reflowHardWrapped } from '@/engines/french/texte';
import { WorkshopPainting } from '../WorkshopHeader';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Hint } from '@/ui/dojo/games/parts';
import { useAppleKeyboard } from '@/ui/dojo/useAppleKeyboard';
import { Button, Kbd, ReadAloudButton } from '@/ui/kit';
import { EXAMPLE_TEXT } from './reglages';

/** Au-delà de cette longueur, « Effacer » demande d'abord confirmation. */
const CONFIRM_ABOVE = 200;

const fmt = (n: number) => n.toLocaleString('fr-FR');

export function ReaderEditor({
  text,
  onChange,
  onRead,
  focusOnOpen = false,
}: {
  text: string;
  onChange: (next: string) => void;
  onRead: () => void;
  /** Elle vient de la lecture (« Modifier mon texte ») : la zone de texte prend le focus. À l'ouverture de l'outil, non. */
  focusOnOpen?: boolean;
}) {
  const { band } = useAgeUi();
  const apple = useAppleKeyboard();
  const id = useId();
  const [notice, setNotice] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ message: string; previous: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const eraseButton = useRef<HTMLButtonElement>(null);
  const eraseDeclined = useRef(false);
  const keepButton = useRef<HTMLButtonElement>(null);
  const young = band === 'explorateur';

  // Le bouton qui vient d'être activé disparaît (ou change l'écran) et la suite est d'écrire : le focus va dans la zone de texte,
  // au lieu de retomber sur la page.
  const focusText = () => area.current?.focus();
  useEffect(() => {
    if (focusOnOpen) area.current?.focus();
    // À l'ouverture seulement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // « Non, garder » : le bouton « Effacer » revient, et le focus avec lui (comme les autres questions « Sûr ? »).
  useEffect(() => {
    if (confirmClear) {
      // La question « Effacer tout ton texte ? » remplace le bouton : elle prend le focus, sur le choix qui ne change rien.
      keepButton.current?.focus();
    } else if (eraseDeclined.current) {
      eraseDeclined.current = false;
      eraseButton.current?.focus();
    }
  }, [confirmClear]);
  const empty = text.trim() === '';
  const wrapped = !empty && looksHardWrapped(text);

  const change = (raw: string) => {
    const { text: kept, truncated } = clampReaderText(raw);
    setNotice(
      truncated
        ? `Ton texte était trop long : j’ai gardé les ${fmt(READER_MAX_CHARS)} premiers caractères. Tu peux lire cette partie, puis coller la suite.`
        : null
    );
    setUndo(null);
    onChange(kept);
  };

  const instruction = 'Colle ton texte ou écris-le ici, puis choisis Lire mon texte.';

  return (
    <div className="lecteur-saisie">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={id} className={cn('font-semibold text-ink', young ? 'text-[1.25rem]' : 'text-[1.05rem]')}>
            Ton texte
          </label>
          <ReadAloudButton text={instruction} compact />
          <span className="text-[0.9rem] text-ink-soft">{instruction}</span>
        </div>

        <textarea
          ref={area}
          id={id}
          value={text}
          onChange={(event) => change(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !empty) {
              event.preventDefault();
              onRead();
            }
          }}
          rows={young ? 7 : 9}
          placeholder="Par exemple : la consigne d’un exercice, ou une page de ta leçon."
          spellCheck={false}
          className={cn(
            'reading block w-full max-w-none resize-y rounded-btn border-2 border-line bg-raised p-3.5 text-ink outline-none focus:border-accent',
            young ? 'min-h-[12rem] text-[1.25rem] leading-relaxed' : 'min-h-[11rem] text-[1.05rem] leading-relaxed'
          )}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-[0.85rem] text-ink-soft">
          <span>
            {fmt(text.length)} / {fmt(READER_MAX_CHARS)} caractères
          </span>
          {!empty ? (
            <span className="hidden sm:inline">
              <Kbd>{apple ? '⌘' : 'Ctrl'}</Kbd> + <Kbd>Entrée</Kbd> pour lire
            </span>
          ) : null}
        </div>

        <div aria-live="polite" className="space-y-2">
          {notice ? <Hint tone="info">{notice}</Hint> : null}
          {undo ? (
            <div className="flex flex-wrap items-center gap-3 rounded-btn border border-line bg-bg-deep/50 px-4 py-2.5">
              <span className="text-[0.95rem] text-ink">{undo.message}</span>
              <Button
                variant="secondary"
                size="sm"
                icon={<Undo2 />}
                onClick={() => {
                  onChange(undo.previous);
                  setUndo(null);
                  focusText();
                }}
              >
                Annuler
              </Button>
            </div>
          ) : null}
          {wrapped && !undo ? (
            <div className="flex flex-wrap items-center gap-3 rounded-btn border border-cap/25 bg-cap-soft px-4 py-2.5">
              <span className="min-w-0 flex-1 text-[0.95rem] text-ink">
                Ton texte est coupé au milieu des phrases, comme souvent quand on copie depuis un PDF.
              </span>
              <Button
                variant="secondary"
                size="sm"
                icon={<WrapText />}
                onClick={() => {
                  setUndo({ message: 'Les lignes sont recollées.', previous: text });
                  onChange(reflowHardWrapped(text));
                  focusText();
                }}
              >
                Recoller les lignes
              </Button>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            size={young ? 'xl' : 'lg'}
            icon={<BookOpen />}
            disabled={empty}
            onClick={onRead}
          >
            Lire mon texte
          </Button>
          {empty ? (
            <Button variant="secondary" size={young ? 'lg' : 'md'} onClick={() => change(EXAMPLE_TEXT)}>
              Essayer avec un exemple
            </Button>
          ) : confirmClear ? (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Effacer tout le texte ?">
              <span className="text-[0.95rem] text-ink">Effacer tout ton texte ?</span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setConfirmClear(false);
                  setUndo({ message: 'Ton texte est effacé.', previous: text });
                  onChange('');
                  focusText();
                }}
              >
                Oui, effacer
              </Button>
              <Button
                ref={keepButton}
                variant="soft"
                size="sm"
                onClick={() => {
                  eraseDeclined.current = true;
                  setConfirmClear(false);
                }}
              >
                Non, garder
              </Button>
            </div>
          ) : (
            <Button
              ref={eraseButton}
              variant="ghost"
              icon={<Eraser />}
              onClick={() => {
                if (text.length > CONFIRM_ABOVE) {
                  setConfirmClear(true);
                  return;
                }
                setUndo({ message: 'Ton texte est effacé.', previous: text });
                onChange('');
                focusText();
              }}
            >
              Effacer
            </Button>
          )}
        </div>
      </div>
      <div className="lecteur-reperes space-y-3">
        <WorkshopPainting tool="lecteur" thumbnail />
        <p className="font-display text-xl text-ink">À ton rythme</p>
        <p>Pendant la lecture, tu pourras agrandir les lettres et suivre chaque ligne avec la règle.</p>
        <p className="text-sm">Ici, c’est toi qui lis. Ton texte reste privé : Précepteur ne peut pas le lire à voix haute.</p>
      </div>
    </div>
  );
}
