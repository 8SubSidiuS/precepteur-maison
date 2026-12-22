'use client';

// Les mots saisis ne sont jamais envoyés au service vocal.
import { Dumbbell, Plus, Square, Table2, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { hasLocalVoice } from '@/ui/lib/voicePlayer';
import english from '@/ui/lecons/prononciations-catalogue';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Hint } from '@/ui/dojo/games/parts';
import { Button } from '@/ui/kit';
import { WorkshopPainting } from './WorkshopHeader';
import { Ecoute } from './anglais/Ecoute';
import { revealPanel } from './reveal';
import { Revision } from './anglais/Revision';
import { MesMots } from './anglais/MesMots';
import { MotsDesLecons } from './anglais/MotsDesLecons';
import { MotsParTheme } from './anglais/MotsParTheme';
import { SyllableLine } from './anglais/SyllableLine';
import {
  MAX_ANGLAIS,
  MAX_FRANCAIS,
  MAX_MOTS,
  MAX_SAISIE,
  cleanEnglish,
  isMotList,
  isText,
  newWordId,
  sameWord,
  type MotAnglais,
} from './anglais/etat';
import { FREE_TEXT } from './shared';
import { useToolDraft } from './useToolDraft';
import { useSynthese } from './voix/useSynthese';

/** Vitesse normale et vitesse lente (0,6) de la voix anglaise. */
const RATE = { normal: 0.95, slow: 0.6 } as const;

const NO_WORDS: MotAnglais[] = [];

type Notice = { tone: 'good' | 'info' | 'hint'; text: string } | null;

const FULL_TEXT = `Ta liste est pleine (${MAX_MOTS} mots). Retire un mot pour en ajouter un autre.`;

export function EnglishTool() {
  const { band } = useAgeUi();
  const young = band === 'explorateur';
  const inputId = useId();
  const meaningId = useId();
  const spellingHintId = useId();
  const [text, setText] = useToolDraft<string>('anglais/saisie', '', isText);
  const [words, setWords] = useToolDraft<MotAnglais[]>('anglais/mots', NO_WORDS, isMotList);
  const [spokenWord, setSpokenWord] = useState<{ text: string; index: number } | null>(null);
  const followingInput = useRef(false);
  const [replaceableText, setReplaceableText] = useState<string | null>(null);
  const [meaning, setMeaning] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [removed, setRemoved] = useState<{ word: MotAnglais; index: number } | null>(null);
  const [training, setTraining] = useState(false);
  const { speak, stop, speaking, supported, error } = useSynthese();
  const examples = useRef<HTMLDivElement>(null);
  const replay = useRef<HTMLDivElement>(null);
  const another = useRef<HTMLButtonElement>(null);
  const afterSave = useRef(false);
  const typed = cleanEnglish(text);
  const saved = !!typed && words.some(w => sameWord(w.en, typed));
  const canListen = supported && !!typed && hasLocalVoice(typed, 'en');
  const recordedWords = words.filter(word => hasLocalVoice(word.en, 'en'));

  const say = useCallback(
    (what: string, slow: boolean, follow?: { text: string; start: number }) => {
      if (!what.trim()) return;
      followingInput.current = Boolean(follow);
      setSpokenWord(null);
      speak(what, {
        lang: 'en', rate: slow ? RATE.slow : RATE.normal,
        onWord: follow ? index => setSpokenWord({ text: follow.text, index: follow.start + index }) : undefined,
        onEnd: () => { setSpokenWord(null); followingInput.current = false; },
      });
    },
    [speak]
  );

  const stopReading = () => {
    stop();
    followingInput.current = false;
    setSpokenWord(null);
  };
  const add = () => {
    if (!typed) return;
    if (typed.length > MAX_ANGLAIS) {
      setNotice({ tone: 'hint', text: `C’est un peu long : garde un mot ou une courte phrase (${MAX_ANGLAIS} caractères au plus).` });
      return;
    }
    if (saved) {
      setNotice({ tone: 'info', text: `« ${typed} » est déjà dans ta liste.` });
      return;
    }
    if (words.length >= MAX_MOTS) {
      setNotice({ tone: 'info', text: FULL_TEXT });
      return;
    }
    setRemoved(null);
    afterSave.current = true;
    setWords([...words, { id: newWordId(), en: typed, fr: meaning.trim().slice(0, MAX_FRANCAIS) }]);
    setMeaning('');
    setReplaceableText(text);
    setNotice({ tone: 'good', text: `« ${typed} » est dans ta liste.` });
  };

  /** Un mot d'une liste, avec son sens. Le son en cours continue : elle l'écoute souvent en le gardant. */
  const keepWord = (en: string, fr: string) => {
    setRemoved(null);
    setNotice(null);
    setWords([...words, { id: newWordId(), en: en.slice(0, MAX_ANGLAIS), fr: fr.slice(0, MAX_FRANCAIS) }]);
  };

  const remove = (word: MotAnglais) => {
    const index = words.findIndex((w) => w.id === word.id);
    setRemoved({ word, index });
    setWords(words.filter((w) => w.id !== word.id));
    setNotice(null);
  };

  const undoRemove = () => {
    if (!removed) return;
    const next = [...words];
    next.splice(Math.min(removed.index, next.length), 0, removed.word);
    setWords(next.slice(0, MAX_MOTS));
    setRemoved(null);
  };

  // Un exemple peut remplacer un autre exemple ou un mot qu’on vient de garder, jamais une saisie en cours.
  const previewOnly = Boolean(meaning.trim()) || (typed !== '' && text !== replaceableText);
  const chooseExample = (word: string, button: HTMLButtonElement) => {
    if (previewOnly) {
      say(word, false);
      return;
    }
    setReplaceableText(word);
    setText(word);
    setNotice(null);
    say(word, false, { text: word, start: 0 });
    // Les gros caractères peuvent repousser les deux vitesses sous l’écran.
    // Ne jamais défiler au fil de la frappe ni ouvrir le clavier du téléphone.
    const origin = document.activeElement;
    requestAnimationFrame(() => {
      if (replay.current && origin === document.activeElement) {
        revealPanel(replay.current, origin === button ? button : null);
      }
    });
  };
  const full = words.length >= MAX_MOTS;
  const practiceButton = useRef<HTMLButtonElement>(null);
  const trainingTitle = useRef<HTMLHeadingElement>(null);
  const wasPracticing = useRef(false);
  const canPractice = supported && recordedWords.length >= 2;
  const practicing = training && canPractice;
  // Si la saisie passe par un mot déjà connu, ne pas masquer une traduction en cours.
  const showForm = !!typed && (!saved || !!meaning.trim());
  useLayoutEffect(() => {
    if (!afterSave.current) return;
    afterSave.current = false;
    another.current?.focus();
  }, [words]);
  useEffect(() => {
    if (practicing === wasPracticing.current) return;
    if (wasPracticing.current) {
      // Après un retrait, la confirmation prend le focus pour proposer « Annuler ».
      if (!removed) (practiceButton.current ?? document.getElementById(inputId))?.focus();
      if (training) {
        setTraining(false);
        stop();
      }
    }
    wasPracticing.current = practicing;
  }, [inputId, practicing, removed, training, stop]);

  const notebook = (
    <MesMots
      practicing={practicing}
      words={words}
      removed={removed?.word ?? null}
      canListen={supported}
      onListen={(word) => say(word.en, false)}
      onRemove={remove}
      onUndo={undoRemove}
    />
  );

  if (practicing) return (
    <div className={cn('mx-auto max-w-2xl space-y-3', FREE_TEXT)}>
      <section data-tool-practice="" aria-label="Je m’entraîne" className="space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 tabIndex={-1} ref={trainingTitle} className="font-display text-xl text-ink outline-none">Écoute et retrouve</h2>
          <Button variant="soft" icon={<Table2 />} onClick={() => { stopReading(); setTraining(false); }}>
            Arrêter<span className="sr-only"> de m’entraîner</span>
          </Button>
        </header>
        <div className="anglais-jeu rounded-card border border-line bg-raised p-3 sm:p-6">
          <Revision title={trainingTitle} words={recordedWords} onListen={say} />
          {error && <p role="status">Le son n’a pas démarré. Réessaie avec « Écouter ».</p>}
          {speaking && (
            <Button variant="ghost" icon={<Square />} onClick={() => { stopReading(); trainingTitle.current?.focus(); }}>
              Stop
            </Button>
          )}
        </div>
      </section>
      {notebook}
    </div>
  );

  return (
    <div className={cn('anglais-plan', FREE_TEXT)}>
      <div className="min-w-0 space-y-4">
        <section aria-label="Écouter" className="space-y-3">
          <div className="space-y-2">
            <h2 className="sr-only">Mots à écouter</h2>
            <div ref={examples} className="anglais-exemples grid grid-cols-2 gap-2">
              {english.clips.map(({ word }) => (
                <button
                  key={word}
                  type="button"
                  lang="en"
                  aria-current={typed === word ? 'true' : undefined}
                  className="tap inline-flex min-w-0 items-center justify-center gap-1.5 rounded-btn border border-line bg-raised px-1 text-accent hover:border-accent aria-current:bg-accent aria-current:text-on-accent"
                  disabled={!supported}
                  onClick={event => chooseExample(word, event.currentTarget)}
                >
                  <Volume2 className="size-4" aria-hidden="true" />
                  {word}
                </button>
              ))}
            </div>
            {supported && previewOnly ? <p className="text-sm text-ink-soft">Tu peux écouter les exemples : ce que tu as écrit ne s’efface pas.</p> : null}
          </div>
          <div ref={replay} tabIndex={-1} role="group" aria-labelledby={inputId + '-label'} className="space-y-2">
            <label id={inputId + '-label'} htmlFor={inputId} className={cn('block font-semibold text-ink', young ? 'text-[1.25rem]' : 'text-[1.05rem]')}>
              Un mot ou une phrase<span className="sr-only"> en anglais</span>
            </label>

            <input
              id={inputId}
              type="text"
              lang="en"
              value={text}
              onChange={(event) => {
                if (followingInput.current || error) stopReading();
                setReplaceableText(null);
                setNotice(null);
                setText(event.target.value.slice(0, MAX_SAISIE));
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  // Entrée tenue : la voix redémarrait à chaque répétition de la touche. Une seule fois.
                  if (canListen && !event.repeat) say(typed, false, { text: typed, start: 0 });
                }
              }}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck
              enterKeyHint="go"
              className={cn(
                'tap w-full rounded-btn border-2 border-line bg-raised px-4 text-ink outline-none focus:border-accent',
                young ? 'min-h-[3.5rem] text-[1.6rem]' : 'text-[1.25rem]'
              )}
            />

            {canListen ? (
              <Ecoute onListen={slow => say(typed, slow, { text: typed, start: 0 })}
                onStop={speaking ? stopReading : undefined} />
            ) : speaking ? (
              <Button variant="soft" icon={<Square />} onClick={() => {
                stopReading();
                document.getElementById(inputId)?.focus();
              }}>Stop</Button>
            ) : null}
          </div>
          <div aria-live="polite" className="text-sm text-ink-soft empty:hidden">
            {!supported ? 'Le son est indisponible sur cet appareil. Tu peux quand même garder tes mots.' :
              error ? 'Le son n’a pas démarré. Réessaie dans un instant.' :
              typed && !canListen ? 'Ton texte reste privé. Il n’a pas de voix enregistrée, mais tu peux le garder dans « Mes mots ».' : null}
          </div>
          <SyllableLine text={typed}
            onListen={canListen ? (word, start) => say(word, true, { text: typed, start }) : undefined}
            charIndex={speaking && spokenWord?.text === typed ? spokenWord.index : null} />
        </section>

        {showForm && (
          <section aria-label="Garder ce mot" className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor={meaningId} className="font-semibold text-ink">
                En français <span className="font-normal text-ink-soft">(facultatif)</span>
              </label>
              <div className="flex flex-wrap items-stretch gap-3">
                <input
                  id={meaningId}
                  type="text"
                  value={meaning}
                  onChange={(event) => setMeaning(event.target.value.slice(0, MAX_FRANCAIS))}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      // Entrée tenue : le mot venait d'être gardé, la répétition le disait « déjà dans ta liste ».
                      if (!event.repeat) add();
                    }
                  }}
                  lang="fr"
                  autoComplete="off"
                  spellCheck
                  aria-describedby={meaning.trim() ? spellingHintId : undefined}
                  className={cn(
                    'tap min-w-0 flex-1 basis-48 rounded-btn border-2 border-line bg-raised px-4 text-ink outline-none focus:border-accent',
                    young ? 'min-h-[3.5rem] text-[1.4rem]' : 'text-[1.1rem]'
                  )}
                />
                <Button variant="secondary" size={young ? 'lg' : 'md'} icon={<Plus />} disabled={full} onClick={add}>
                  Ajouter à mes mots
                </Button>
              </div>
              {meaning.trim() ? (
                <p id={spellingHintId} className="text-[0.95rem] text-ink-soft">
                  Un mot est souligné en rouge ? Fais un clic droit ou un appui long pour vérifier son écriture.
                </p>
              ) : null}
            </div>
          </section>
        )}
        {notice && <Hint tone={notice.tone}>{notice.text}</Hint>}
        {saved && !showForm && (
          <div className="flex flex-wrap items-center gap-2">
            {!notice && <p className="text-ink-soft">Déjà dans tes mots.</p>}
            <Button ref={another} variant="soft" onKeyDown={event => {
              if (event.key === 'Enter' && event.repeat) event.preventDefault();
            }} onClick={() => {
              stopReading();
              setReplaceableText(null);
              setNotice(null);
              setText('');
              const first = examples.current?.querySelector('button:enabled');
              if (first instanceof HTMLElement) first.focus();
              else document.getElementById(inputId)?.focus();
            }}>Choisir un autre mot</Button>
          </div>
        )}
        {full && notice?.text !== FULL_TEXT && <Hint tone="info">{FULL_TEXT}</Hint>}
        <MotsDesLecons saved={words} full={full} onKeep={keepWord} />
        <MotsParTheme saved={words} full={full} onKeep={keepWord} canListen={supported} onListen={(word) => say(word, false)} />
      </div>
      {words.length || removed ? (
        <div className="anglais-carnet min-w-0 space-y-3">
          {canPractice ? (
            <Button
              ref={practiceButton}
              variant="primary"
              size={young ? 'lg' : 'md'}
              icon={<Dumbbell />}
              onClick={() => {
                stopReading();
                setTraining(true);
              }}
            >
              Je m’entraîne<span className="sr-only"> : écoute et retrouve</span>
            </Button>
          ) : supported && !full && recordedWords.length === 1 ? (
            <p className="text-ink-soft">Pour t’entraîner, ajoute un autre mot parmi les exemples.</p>
          ) : null}
          {notebook}
        </div>
      ) : <WorkshopPainting tool="anglais" thumbnail />}
    </div>
  );
}
