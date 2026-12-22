'use client';

import { ChevronDown, ChevronUp } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, type ComponentPropsWithoutRef, type CSSProperties, type ReactNode } from 'react';
import { useAgeUi } from '@/ui/age';
import { COLUMN_WIDTH, LETTER_SPACING, LINE_HEIGHT, MIN_GUIDED_LINES, SIZE_STEPS, sizeIndex } from './settings';
import { useReadingSettings } from './useReadingSettings';
import { usePassageLines, type PassageLine } from './usePassageLines';
import { useStudyReading } from './StudyReading';
import { followPassage } from './followPassage';
import { ReadingText } from './ReadingText';

const voiceColor = 'color-mix(in srgb, var(--c-accent) 17%, var(--c-accent-soft))';

function lineBand(line: PassageLine, color: string, rest = 'transparent') {
  const top = Math.max(0, line.top - 2), bottom = line.bottom + 2;
  return `linear-gradient(to bottom, ${rest} ${top}px, ${color} ${top}px, ${color} ${bottom}px, ${rest} ${bottom}px)`;
}

/** Les documents conservent leurs strophes, leur numérotation et leur largeur. */
export function VoiceParagraph({ passage, language, ...props }: ComponentPropsWithoutRef<'p'> & {
  passage?: string;
  language?: string;
}) {
  const root = useRef<HTMLParagraphElement | null>(null);
  const bind = useCallback((element: HTMLParagraphElement | null) => {
    root.current = element;
    const unregister = passage && followPassage(element, passage, language);
    return () => { root.current = null; if (unregister) unregister(); };
  }, [passage, language]);
  const { spoken } = usePassageLines(root, '', passage ?? '', false);
  return <p {...props} ref={bind} data-reading-voice-line={spoken ? '' : undefined}
    style={{ backgroundImage: spoken ? lineBand(spoken, voiceColor) : undefined }} />;
}

/**
 * Habille le texte existant sans reconstruire son contenu ni y chercher les réponses cachées.
 * La règle masque visuellement des lignes, jamais les boutons de réponse ni les champs de saisie.
 * Sa position est locale au passage : elle ne déplace pas le texte repris dans le Lecteur.
 */
export function ReadingPassage({ text, children, label = 'Texte', lang = 'fr', lineHeightMultiplier = 1, follow = false, as: Container = 'span', compact = false }: {
  text: string;
  /** Un exemple structuré garde la ligne active et ses commandes dans la même zone de lecture. */
  as?: 'span' | 'div';
  /** Laisser la règle et ses flèches à portée de main pendant un exercice. */
  compact?: boolean;
  children?: ReactNode;
  /** Texte de cours lisible en mode « Écouter en défilant ». */
  follow?: boolean;
  label?: string;
  lang?: string;
  /** Agrandit l’interligne choisi pour le passage sans modifier la préférence de l’enfant. */
  lineHeightMultiplier?: number;
}) {
  const [settings, , personal] = useReadingSettings();
  const study = useStudyReading();
  const rule = study?.guided ?? settings.regle;
  const width = study && !personal && !rule ? '56ch' : COLUMN_WIDTH[settings.largeur];
  const { band } = useAgeUi();
  const root = useRef<HTMLElement | null>(null);
  const viewport = useRef<HTMLElement | null>(null);
  const lineHeight = LINE_HEIGHT[settings.interligne] * lineHeightMultiplier;
  const { lines, index, go, spoken } = usePassageLines(root, `${settings.taille}|${lineHeight}|${width}|${settings.espacement}`, text, rule);
  const guided = rule && lines.length >= MIN_GUIDED_LINES;
  const selected = lines[index];
  const bindContent = useCallback((element: HTMLElement | null) => {
    root.current = element;
    const unregister = follow ? followPassage(element, text, lang) : undefined;
    return () => { root.current = null; unregister?.(); };
  }, [follow, text, lang]);
  useLayoutEffect(() => {
    const box = viewport.current;
    if (!guided || !box || !selected) return;
    if (selected.top < box.scrollTop) box.scrollTop = Math.max(0, selected.top - 2);
    else if (selected.bottom > box.scrollTop + box.clientHeight) box.scrollTop = selected.bottom - box.clientHeight + 2;
  }, [guided, selected]);
  const style: CSSProperties = {
    fontSize: settings.taille === null ? undefined : `${SIZE_STEPS[sizeIndex(settings, band)]}rem`,
    lineHeight,
    letterSpacing: LETTER_SPACING[settings.espacement],
    maxWidth: width,
  };
  const manual = guided && selected && selected.top !== spoken?.top;
  const voice = manual && settings.mode === 'cacher' ? null : spoken;
  const background = [
    voice && lineBand(voice, voiceColor),
    manual && lineBand(selected, 'var(--c-accent-soft)'),
  ].filter(Boolean).join(', ');
  const mask = guided && selected ? [
    lineBand(selected, 'black', settings.mode === 'cacher' ? 'transparent' : 'rgba(0, 0, 0, 0.35)'),
    manual && voice && lineBand(voice, 'black'),
  ].filter(Boolean).join(', ') : undefined;
  const content = <Container ref={bindContent} data-reading-content="true" data-reading-voice-line={voice ? '' : undefined} className="block rounded-sm outline-offset-2 focus-visible:outline-accent"
        role={guided ? 'group' : undefined} aria-label={guided ? `${label} : lecture ligne par ligne` : undefined}
        tabIndex={guided ? 0 : undefined} style={{ maskImage: mask, WebkitMaskImage: mask, backgroundImage: background }}
        onKeyDown={(event) => {
          if (!guided || event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
          const target = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? lines.length - 1 : null;
          if (target !== null) { event.preventDefault(); event.stopPropagation(); go(target); }
        }}>
        {children ?? <ReadingText part text={text} lang={lang} />}
      </Container>;
  return (
    <Container data-reading-passage={label} className="inline-block w-full max-w-full align-top" style={style}>
      {compact || Container === 'div' ? (
        <Container ref={element => { viewport.current = element; }}
          className={guided ? (compact ? 'block max-h-[32dvh] overflow-y-auto' : 'max-h-[48dvh] overflow-y-auto') : undefined}>
          {content}
        </Container>
      ) : content}
      {guided ? <span data-reading-navigation="" role="group" aria-label={`Règle de lecture — ${label}`} className="mt-2 flex flex-wrap items-center gap-2 text-[0.85rem] leading-normal text-ink-soft" style={{ letterSpacing: 'normal' }}
        onKeyDown={(event) => { if (['Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) event.stopPropagation(); }}>
        <button type="button" aria-label={`Ligne précédente — ${label}`} disabled={index === 0} onClick={() => go(index - 1)}
          className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-btn border border-line bg-raised disabled:cursor-default disabled:opacity-45">
          <ChevronUp className="size-4" aria-hidden="true" />
        </button>
        <span aria-live="polite">Ligne {index + 1} sur {lines.length}</span>
        <button type="button" aria-label={`Ligne suivante — ${label}`} disabled={index === lines.length - 1} onClick={() => go(index + 1)}
          className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-btn border border-line bg-raised disabled:cursor-default disabled:opacity-45">
          <ChevronDown className="size-4" aria-hidden="true" />
        </button>
      </span> : null}
    </Container>
  );
}
