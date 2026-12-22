'use client';

/**
 * Le texte en cours de lecture : règle de lecture (une ligne en évidence), navigation ligne par ligne, lecture à voix
 * haute avec surlignage du mot lu, réglages rapides.
 *
 * Gestes : ↓ ou Espace = ligne suivante, ↑ = ligne précédente, Début / Fin, Échap = arrêter la voix,
 * clic ou toucher sur un mot = la règle se pose sur sa ligne. Les boutons font la même chose.
 */

import { Pencil, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { lineEnd, lineOfWord, parseReaderText, wordAtChar, type ReaderText } from '@/engines/french/texte';
import { useAgeUi } from '@/ui/age';
import { Hint, isTypingTarget } from '@/ui/dojo/games/parts';
import { useCalmMotion } from '@/ui/hooks';
import { Button } from '@/ui/kit';
import { hasLocalVoice } from '@/ui/lib/voicePlayer';
import { useSynthese } from '../voix/useSynthese';
import { ReaderBar } from './ReaderBar';
import { ReaderPage } from './ReaderPage';
import { ReaderSettingsPanel } from './ReaderSettingsPanel';
import {
  COLUMN_WIDTH,
  LINE_HEIGHT,
  SIZE_STEPS,
  VOICE_RATE,
  LETTER_SPACING,
  sizeIndex as sizeIndexOf,
  type ReaderSettings,
} from './reglages';
import { useLineStarts } from './useLineStarts';
import { useReadingMarks } from './useReadingMarks';

interface Spoken {
  /** Les mots lus (la ligne ou la phrase). */
  from: number;
  to: number;
  /** Le mot lu en ce moment, si le navigateur envoie des repères de mots. */
  word: number | null;
  sentence: boolean;
}

/** Ce que l'en-tête collé (en haut) et la barre de commande collée (en bas) recouvrent de l'écran, en pixels depuis chaque bord. */
function coveredEdges(bar: HTMLElement | null): { top: number; bottom: number } {
  const header = document.querySelector<HTMLElement>('header');
  const position = header ? getComputedStyle(header).position : '';
  const top = header && (position === 'sticky' || position === 'fixed') ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  const bottom = bar ? Math.max(0, window.innerHeight - bar.getBoundingClientRect().top) : 0;
  return { top, bottom };
}

export function ReadingView({
  text,
  settings,
  setSettings,
  onEdit,
}: {
  text: string;
  settings: ReaderSettings;
  setSettings: (next: ReaderSettings | ((prev: ReaderSettings) => ReaderSettings)) => void;
  onEdit: () => void;
}) {
  const { band, maxChoices } = useAgeUi();
  const calm = useCalmMotion();
  const { speak, stop: stopSynth, speaking, supported: speechSupported } = useSynthese();
  const rootRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const nextButtonRef = useRef<HTMLButtonElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [spoken, setSpoken] = useState<Spoken | null>(null);

  const parsed: ReaderText = useMemo(() => parseReaderText(text), [text]);
  const count = parsed.words.length;
  const phonetics = useReadingMarks(parsed.plain);

  const sizeIdx = sizeIndexOf(settings, band);
  const layoutKey = `${sizeIdx}|${settings.interligne}|${settings.largeur}|${settings.syllabes}|${settings.espacement}`;
  const { starts } = useLineStarts(pageRef, parsed, layoutKey);
  const total = starts.length;

  const pos = Math.min(Math.max(0, settings.pos), Math.max(0, count - 1));
  const line = lineOfWord(starts, pos);
  const from = starts[line] ?? 0;
  const to = lineEnd(starts, line, count);

  // Les gestes lisent toujours l'état le plus récent, sans recréer les écouteurs à chaque ligne.
  const latest = useRef({ parsed, starts, settings, line, total });
  useEffect(() => {
    latest.current = { parsed, starts, settings, line, total };
  });

  const stopVoice = useCallback(() => {
    stopSynth();
    setSpoken(null);
  }, [stopSynth]);

  const goToLine = useCallback(
    (target: number) => {
      const { starts: current } = latest.current;
      if (current.length === 0) return;
      const clamped = Math.max(0, Math.min(current.length - 1, target));
      stopVoice();
      setSettings((prev) => ({ ...prev, pos: current[clamped] ?? 0 }));
    },
    [setSettings, stopVoice]
  );
  const next = useCallback(() => goToLine(latest.current.line + 1), [goToLine]);
  const previous = useCallback(() => goToLine(latest.current.line - 1), [goToLine]);

  /* ----------------------------- Voix ----------------------------- */

  const speakFromRef = useRef<(wordIndex: number) => void>(() => undefined);
  const speakFrom = useCallback(
    (wordIndex: number) => {
    const { parsed: p, starts: st, settings: cfg } = latest.current;
    if (p.words.length === 0 || wordIndex >= p.words.length) return;
    const wordLine = lineOfWord(st, wordIndex);
    let a: number;
    let b: number;
    if (cfg.unite === 'phrase') {
      const sentence = p.sentences[p.words[wordIndex].sentence];
      a = sentence.first;
      b = sentence.last;
    } else {
      a = st[wordLine] ?? 0;
      b = lineEnd(st, wordLine, p.words.length);
    }
    const startChar = p.words[a].start;
    const toSay = p.plain.slice(startChar, p.words[b].end).replace(/\n/g, ' ');
    const firstOfLine = st[lineOfWord(st, a)] ?? 0;
    setSettings((prev) => (prev.pos === firstOfLine ? prev : { ...prev, pos: firstOfLine }));
    setSpoken({ from: a, to: b, word: null, sentence: cfg.unite === 'phrase' });
    speak(toSay, {
      lang: 'fr',
      rate: VOICE_RATE[cfg.vitesse],
      onWord: (charIndex) => {
        const word = wordAtChar(p, startChar + charIndex);
        if (word < a || word > b) return;
        setSpoken((prev) => (prev && prev.word !== word ? { ...prev, word } : prev));
        // La règle suit la voix quand elle change de ligne.
        const lineStart = latest.current.starts[lineOfWord(latest.current.starts, word)] ?? 0;
        setSettings((prev) => (prev.pos === lineStart ? prev : { ...prev, pos: lineStart }));
      },
      onEnd: (reason) => {
        setSpoken(null);
        if (reason === 'fin' && latest.current.settings.enchainer && b + 1 < p.words.length) {
          speakFromRef.current(b + 1);
        }
      },
    });
    },
    [speak, setSettings]
  );
  useEffect(() => {
    speakFromRef.current = speakFrom;
  }, [speakFrom]);

  const listen = useCallback(() => speakFromRef.current(latest.current.starts[latest.current.line] ?? 0), []);

  /* ----------------------------- Clavier ----------------------------- */

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (isTypingTarget(target)) return;
      // Le focus peut être sur la page, dans le lecteur, ou sur la racine de l'outil qui l'entoure (clic dans une zone
      // sans contrôle, focus rattrapé après une confirmation) : dans les trois cas, c'est le lecteur qui lit les touches.
      const root = rootRef.current;
      const inside = target === document.body || target === document.documentElement || Boolean(root && target && (root.contains(target) || target.contains(root)));
      if (!inside) return;
      const onControl = Boolean(target?.closest('button, a, [role="radio"], [role="switch"], summary'));
      switch (event.key) {
        case 'ArrowDown':
        case 'PageDown':
          event.preventDefault();
          next();
          break;
        case 'ArrowUp':
        case 'PageUp':
          event.preventDefault();
          previous();
          break;
        case ' ':
          // Sur un bouton, Espace appuie sur le bouton : on ne le détourne pas.
          if (!onControl) {
            event.preventDefault();
            next();
          }
          break;
        case 'Home':
          event.preventDefault();
          goToLine(0);
          break;
        case 'End':
          event.preventDefault();
          goToLine(latest.current.total - 1);
          break;
        case 'Escape':
          stopVoice();
          break;
        default:
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [next, previous, goToLine, stopVoice]);

  // Au premier affichage, le focus va sur « Ligne suivante » : Entrée ou Espace font avancer tout de suite.
  useEffect(() => {
    nextButtonRef.current?.focus({ preventScroll: true });
  }, []);

  // Si le passage et les commandes tiennent ensemble, la barre reste sous le texte, y compris après rotation.
  useLayoutEffect(() => {
    const page = pageRef.current;
    const bar = barRef.current;
    if (!page || !bar) return;
    const measure = () => {
      if (!page.offsetHeight || !bar.offsetHeight) return;
      const bottom = parseFloat(getComputedStyle(bar).bottom) || 0;
      const room = window.innerHeight - coveredEdges(null).top - bottom;
      bar.toggleAttribute('data-texte-court', page.offsetHeight + bar.offsetHeight + 32 <= room);
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(page);
    observer?.observe(bar);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  // La ligne en cours reste visible quand on avance (sauf à l'ouverture, au tout début du texte).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      if (line === 0) return;
    }
    const target = pageRef.current?.querySelector<HTMLElement>(`[data-w="${from}"]`);
    if (!target) return;
    // Le défilement centre la ligne dans l'écran. Sur un écran bas (un téléphone tenu en travers), ce centre tombe sous l'en-tête collé
    // ou sous la barre de commande collée : on la centre alors dans ce qui reste visible (les marges de défilement de la ligne).
    const { top, bottom } = coveredEdges(barRef.current);
    const half = target.getBoundingClientRect().height / 2;
    const middle = window.innerHeight / 2;
    const hidden = middle - half < top || middle + half > window.innerHeight - bottom;
    if (hidden) {
      target.style.scrollMarginTop = `${top}px`;
      target.style.scrollMarginBottom = `${bottom}px`;
    }
    target.scrollIntoView?.({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    if (hidden) {
      target.style.scrollMarginTop = '';
      target.style.scrollMarginBottom = '';
    }
    // On ne réagit qu'au changement de ligne.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from]);

  const readingRange = settings.suiviVoix && spoken && spoken.sentence ? { from: spoken.from, to: spoken.to } : null;
  const patch = useCallback(
    (change: Partial<ReaderSettings>) => setSettings((prev) => ({ ...prev, ...change })),
    [setSettings]
  );

  return (
    <div ref={rootRef} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="secondary" icon={<Pencil />} onClick={onEdit} className="max-sm:text-[0.9rem]">
          Modifier mon texte
        </Button>
        <Button
          variant="ghost"
          icon={<RotateCcw />}
          disabled={line === 0}
          onClick={() => goToLine(0)}
          className="max-sm:text-[0.9rem]"
        >
          Revenir au début
        </Button>
      </div>

      <div className="space-y-4">
        <ReaderPage
          ref={pageRef}
          text={parsed}
          activeFrom={from}
          activeTo={to}
          settings={settings}
          marks={phonetics.marks}
          readingRange={readingRange}
          currentWord={settings.suiviVoix ? spoken?.word ?? null : null}
          fontScale={SIZE_STEPS[sizeIdx]}
          lineHeight={LINE_HEIGHT[settings.interligne]}
          maxWidth={COLUMN_WIDTH[settings.largeur]}
          letterSpacing={LETTER_SPACING[settings.espacement]}
          onPickWord={(word) => goToLine(lineOfWord(latest.current.starts, word))}
        />

        {(settings.groupes || settings.muettes) && !phonetics.ready ? (
          <p role="status" className="text-[0.9rem] text-ink-soft">
            {phonetics.failed ? <>Les repères de lettres ne sont pas disponibles pour l’instant. Tu peux lire sans eux.{' '}
              <Button variant="ghost" onClick={phonetics.retry}>Réessayer les repères</Button></>
              : 'Préparation des repères de lettres…'}
          </p>
        ) : null}

        {line >= total - 1 && total > 0 ? <Hint tone="good">Tu as atteint la fin du texte.</Hint> : null}

        <ReaderBar
          line={line}
          total={total}
          speaking={speaking}
          speechSupported={speechSupported && hasLocalVoice(text, 'fr')}
          settingsOpen={settingsOpen}
          settingsPanel={
            <ReaderSettingsPanel settings={settings} sizeIndex={sizeIdx} maxChoices={maxChoices} onChange={patch}
              voice={speechSupported && hasLocalVoice(text, 'fr')} />
          }
          nextRef={nextButtonRef}
          barRef={barRef}
          onPrevious={previous}
          onNext={next}
          onListen={listen}
          onStop={stopVoice}
          onToggleSettings={() => setSettingsOpen((open) => !open)}
        />
      </div>
    </div>
  );
}
