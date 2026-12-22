'use client';

/**
 * Le champ de réponse au clavier AZERTY (Windows) :
 * - chiffres sans Maj sur la rangée du haut ; les signes restent littéraux dans les expressions importées ;
 * - double-espace = point + majuscule automatique ;
 * - Tab complète le mot de l'énoncé ; Entrée valide ;
 * - disjoncteur anti-double-tâche : trop d'effacements, frappe trop lente ou inactivité → bascule douce en étiquettes/voix.
 * Espace n'est jamais intercepté (sauf le double-espace dans le champ lui-même).
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type SyntheticEvent,
} from 'react';
import { processAzertyDoubleSpace, translateAzertyTopRowToDigit } from '@/engines/hardware-ergonomics/azerty-copilot';
import { evaluateEmergencyCircuitBreaker } from '@/engines/hardware-ergonomics/dual-task-arbiter';
import {
  applySemanticAutocompleteAtCursor,
  getSemanticAutocompleteSuggestions,
} from '@/engines/hardware-ergonomics/writing-copilot';

/** Ces touches ouvrent des mots français (« école », « à », « ça ») : elles ne deviennent un chiffre que dans un nombre. */
const WORD_OPENING_KEYS = new Set(['é', 'è', 'à', 'ç']);

/**
 * Une touche de la rangée du haut tapée ici est-elle un chiffre ? La conversion sans Maj sert à écrire des nombres ;
 * elle ne doit pas abîmer les mots (« périmètre » ne devient pas « p2rim7tre », « c'est » pas « c4est »).
 * - dans un mot déjà commencé (une lettre dans le mot en cours) : jamais ;
 * - au début d'un mot : `& " ' ( - _` (qui n'ouvrent aucun mot) oui ; `é è à ç` seulement si ce qui précède est un nombre
 *   (ou une unité qui le suit : « 2 h » puis « 30 »), pas un mot (« est à 48 »).
 */
export function typesDigitHere(key: string, before: string): boolean {
  const tokens = before.split(/\s+/u);
  const current = tokens[tokens.length - 1] ?? '';
  if (/\p{L}/u.test(current)) return false;
  if (!WORD_OPENING_KEYS.has(key) || current !== '') return true;
  const words = tokens.slice(0, -1).filter((token) => token !== '');
  const previous = words[words.length - 1];
  if (previous === undefined || !/\p{L}/u.test(previous)) return true;
  const beforePrevious = words[words.length - 2];
  return /^\p{L}{1,3}$/u.test(previous) && beforePrevious !== undefined && /\d/u.test(beforePrevious) && !/\p{L}/u.test(beforePrevious);
}

export interface AnswerInputSourceSnapshot { readonly value: string; readonly revision: number }
/** Local observation only: no profile, ownership, persistence or server authority. */
export interface AnswerInputSource {
  readonly read: () => AnswerInputSourceSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
}

function createAnswerInputSource(value: string) {
  let snapshot: AnswerInputSourceSnapshot = Object.freeze({ value, revision: 0 });
  let engaged: object | null = null, retired = false;
  const listeners = new Map<object, () => void>();
  const notify = () => {
    for (const [token, listener] of [...listeners]) {
      if (!listeners.has(token)) continue;
      try {
        const result: unknown = listener();
        // Observe native async failures without reading an arbitrary then getter.
        if (result && typeof result === 'object') {
          try { void Promise.prototype.then.call(result, () => undefined, () => undefined); } catch { /* Not a native Promise. */ }
        }
      } catch { /* A failed observer cannot interrupt typing or later observers. */ }
    }
  };
  const advance = (next: string) => {
    if (retired) return;
    const revision = snapshot.revision + 1;
    // Never wrap a readable revision; field writes themselves remain available.
    if (!Number.isSafeInteger(revision)) { retired = true; return; }
    snapshot = Object.freeze({ value: next, revision });
  };
  const check = () => { if (!engaged || retired) throw new Error('La source de la saisie n’est pas active.'); };
  const source: AnswerInputSource = Object.freeze({
    read: () => { check(); return snapshot; },
    subscribe: (listener: () => void) => {
      check();
      if (typeof listener !== 'function') throw new TypeError('Un observateur est nécessaire.');
      const token = {}; listeners.set(token, listener);
      return () => { listeners.delete(token); };
    },
  });
  return { source, notify,
    write(next: string) { if (retired || next === snapshot.value) return false; advance(next); return true; },
    activate() {
      const token = {}; engaged = token;
      return () => {
        if (engaged !== token) return;
        engaged = null; advance(snapshot.value); notify(); listeners.clear();
      };
    },
  };
}

interface Options {
  numeric: boolean;
  autoDigitsWithoutShift: boolean;
  /** Dans un cours importé, les signes de l'expression (-, parenthèses, primes…) restent littéraux. */
  preserveMathSymbols?: boolean;
  statementText: string;
  extraKeywords: string[];
  maxSuggestions: number;
  /**
   * Délai d'inactivité avant de proposer l'aide (ms) ; `null` = jamais. L'écran ne le donne qu'après une première
   * interaction de l'enfant, pour ne pas lui couper la lecture de la consigne.
   */
  idleDelayMs: number | null;
  /** Change à chaque geste de l'enfant (clic, touche) : le décompte de l'inactivité repart de zéro. */
  idleResetKey?: number;
  /** Ce que le champ contient à son ouverture : le brouillon retrouvé d'une réponse commencée avant une pause. */
  initialValue?: string;
  onSubmit: () => void;
  onDigitConverted: () => void;
  onCircuitBreak: () => void;
}

export function useAnswerInput(options: Options) {
  const {
    numeric,
    autoDigitsWithoutShift,
    statementText,
    extraKeywords,
    maxSuggestions,
    idleDelayMs,
    idleResetKey,
    initialValue,
  } = options;
  const [value, setValueState] = useState(initialValue ?? '');
  const [sourceState] = useState(() => createAnswerInputSource(initialValue ?? ''));
  useLayoutEffect(() => sourceState.activate(), [sourceState]);
  const [cursor, setCursor] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastSpaceAt = useRef(0);
  const capitalizeNext = useRef(false);
  const firstKeyAt = useRef<number | null>(null);
  const backspaceRun = useRef(0);
  // Les rappels changent à chaque rendu : on garde toujours la dernière version.
  const callbacks = useRef(options);
  useEffect(() => {
    callbacks.current = options;
  });

  const place = useCallback((next: string, position: number) => {
    const changed = sourceState.write(next);
    setValueState(next);
    setCursor(position);
    window.requestAnimationFrame(() => inputRef.current?.setSelectionRange(position, position));
    if (changed) sourceState.notify();
  }, [sourceState]);

  /** Remplace tout le contenu (étiquette, phrase rangée…) et place le curseur à la fin. */
  const setValue = useCallback(
    (next: string) => {
      if (next.trim() === '') firstKeyAt.current = null;
      place(next, next.length);
    },
    [place]
  );

  const applyWord = useCallback(
    (word: string, at?: number) => {
      const position = at ?? inputRef.current?.selectionStart ?? cursor ?? value.length;
      const applied = applySemanticAutocompleteAtCursor({
        currentInputText: value,
        cursorIndex: position,
        selectedWord: word,
      });
      place(applied.updatedText, applied.newCursorIndex);
      inputRef.current?.focus();
    },
    [cursor, place, value]
  );

  const suggestions = useMemo(
    () =>
      getSemanticAutocompleteSuggestions({
        currentInputText: value,
        cursorIndex: cursor ?? value.length,
        statementText,
        extraKeywords,
        maxResults: maxSuggestions,
      }),
    [value, cursor, statementText, extraKeywords, maxSuggestions]
  );

  // Inactivité (champ vide, après une première interaction) : on PROPOSE de dire l'idée ou de cliquer, tout en douceur.
  // Le décompte repart à chaque geste ; rien ne s'ouvre ni ne bouge tout seul.
  useEffect(() => {
    if (idleDelayMs === null || value.trim().length > 0) return;
    const id = window.setTimeout(() => {
      const verdict = evaluateEmergencyCircuitBreaker({
        threeWordsTypingDurationMs: 0,
        consecutiveSameWordDeletes: backspaceRun.current,
        initiationLatencyMs: 8500,
      });
      if (verdict.initiation8sPromptTriggered) callbacks.current.onCircuitBreak();
    }, idleDelayMs);
    return () => window.clearTimeout(id);
  }, [idleDelayMs, idleResetKey, value]);

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value;
    if (next.trim() === '') firstKeyAt.current = null;
    const changed = sourceState.write(next);
    setValueState(next);
    setCursor(event.target.selectionStart);
    if (changed) sourceState.notify();
  };

  const syncCursor = (event: SyntheticEvent<HTMLInputElement>) => setCursor(event.currentTarget.selectionStart);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;

    if (event.key === 'Enter') {
      event.preventDefault();
      // Entrée tenue : le clavier répète la touche, mais la réponse n'est validée qu'une fois.
      if (!event.repeat) callbacks.current.onSubmit();
      return;
    }

    const el = event.currentTarget;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;

    if (event.key === 'Tab') {
      const found = getSemanticAutocompleteSuggestions({
        currentInputText: value,
        cursorIndex: start,
        statementText,
        extraKeywords,
        maxResults: 4,
      });
      if (found.activePrefix.length >= 2 && found.suggestions.length > 0) {
        event.preventDefault();
        applyWord(found.suggestions[0].word, start);
      }
      return;
    }

    if (event.key === 'Backspace') {
      // Retour arrière maintenu : le clavier répète la touche, c'est UN geste (effacer d'un trait), pas quatre effacements de
      // suite. Compté à chaque répétition, il déclenchait le disjoncteur et basculait l'enfant en étiquettes et voix.
      if (event.repeat) return;
      backspaceRun.current += 1;
      const verdict = evaluateEmergencyCircuitBreaker({
        threeWordsTypingDurationMs: 0,
        consecutiveSameWordDeletes: backspaceRun.current,
        initiationLatencyMs: 0,
      });
      if (verdict.circuitBreakerTriggered) callbacks.current.onCircuitBreak();
      return;
    }

    if (event.key.length !== 1) return;

    if (firstKeyAt.current === null) firstKeyAt.current = Date.now();
    backspaceRun.current = 0;

    // Plus de 15 s pour écrire 3 mots : l'écriture coûte trop, on propose la voix et les étiquettes.
    const wordCount = value.trim().split(/\s+/u).filter(Boolean).length;
    if (wordCount <= 3 && Date.now() - firstKeyAt.current > 15_000) {
      const verdict = evaluateEmergencyCircuitBreaker({
        threeWordsTypingDurationMs: Date.now() - firstKeyAt.current,
        consecutiveSameWordDeletes: 0,
        initiationLatencyMs: 0,
      });
      if (verdict.circuitBreakerTriggered) callbacks.current.onCircuitBreak();
    }

    if (event.key === ' ' && start === end && !options.preserveMathSymbols) {
      const now = performance.now();
      const gap = now - lastSpaceAt.current;
      lastSpaceAt.current = now;
      const doubled = processAzertyDoubleSpace(value, start, gap);
      if (doubled.didInsertPeriod) {
        event.preventDefault();
        capitalizeNext.current = true;
        place(doubled.updatedText, doubled.newCursorIndex);
        return;
      }
    }

    let char = event.key;
    let intercept = false;
    const literalSymbol = options.preserveMathSymbols && !/[\p{L}\p{N}]/u.test(char);
    if (numeric && !literalSymbol && typesDigitHere(char, value.slice(0, start))) {
      const translated = translateAzertyTopRowToDigit(char, autoDigitsWithoutShift);
      char = translated.translatedChar;
      if (translated.wasAutoConverted) {
        intercept = true;
        callbacks.current.onDigitConverted();
      }
    }
    if (capitalizeNext.current && /\p{L}/u.test(char)) {
      char = char.toUpperCase();
      capitalizeNext.current = false;
      intercept = true;
    } else if (char !== ' ') {
      capitalizeNext.current = false;
    }
    if (intercept) {
      event.preventDefault();
      place(value.slice(0, start) + char + value.slice(end), start + char.length);
    }
  };

  return {
    value,
    source: sourceState.source,
    setValue,
    cursor,
    inputRef,
    suggestions,
    applyWord,
    inputProps: {
      onChange, onSelect: syncCursor, onKeyUp: syncCursor, onClick: syncCursor, onKeyDown,
      // Le clavier tactile ne doit pas changer x en X ni mW en MW avant la validation.
      autoCapitalize: options.preserveMathSymbols ? 'off' : undefined,
    },
  };
}
