'use client';

/**
 * Miroir de cahier Seyès : lignes principales + interlignes, carreaux, marge rouge.
 * Le texte à recopier est découpé en briques de 3-4 mots : la brique active est en pleine lumière
 * et agrandie, le reste est estompé, les briques faites sont cochées en vert.
 * Les couleurs viennent des jetons du thème (le papier suit Jour / Doux / Soir).
 */

import { Check, CornerDownLeft } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { SeyesNotebookGuide, VisualSpanChunk } from '@/engines/hardware-ergonomics/college-output-engine';
import { cn } from '@/ui/cn';
import { useMotionTokens } from '@/ui/hooks';
import { releaseFocusAfterPointer } from '../shared';

/** Une ligne de cahier = 2,25 rem (8 mm sur la page) ; les interlignes en font le quart. */
const ROW = '2.25rem';

const SEYES_GRID: CSSProperties = {
  backgroundImage: [
    // Lignes principales
    `linear-gradient(to bottom, transparent calc(100% - 1.5px), color-mix(in oklab, var(--c-lilac) 38%, transparent) calc(100% - 1.5px))`,
    // Interlignes
    `linear-gradient(to bottom, transparent calc(100% - 1px), color-mix(in oklab, var(--c-lilac) 16%, transparent) calc(100% - 1px))`,
    // Carreaux verticaux
    `linear-gradient(to right, transparent calc(100% - 1px), color-mix(in oklab, var(--c-lilac) 22%, transparent) calc(100% - 1px))`,
  ].join(','),
  backgroundSize: `100% ${ROW}, 100% calc(${ROW} / 4), ${ROW} 100%`,
};

type ChunkState = 'copied' | 'current' | 'upcoming';

/** Le trait qui dit comment écrire le groupe (titre soulignant en rouge, résultat souligné en vert). */
function roleUnderline(chunk: VisualSpanChunk): string {
  if (chunk.colorStyle === 'ROUGE_TITRE_2_CARREAUX') return 'underline decoration-buoy decoration-2 underline-offset-[5px]';
  if (chunk.colorStyle === 'SOULIGNE_RESULTAT_VERT') return 'underline decoration-kelp decoration-2 underline-offset-[5px]';
  return '';
}

/**
 * L'encre d'un groupe. Les groupes à venir sont « assombris » (spec 01 §3.1) avec l'encre douce du thème, pas avec une
 * opacité : à 35 % d'opacité le texte tombait à 1,9:1, illisible alors que le groupe se clique (spec 08, contraste AA).
 * L'encre douce tient 4,5:1 sur le papier dans les trois thèmes (voir `contrastes-themes.test.ts`) ; le trait de rôle
 * (titre rouge, résultat vert) reste visible pour savoir avec quelle couleur l'écrire le moment venu.
 */
function inkClass(chunk: VisualSpanChunk, state: ChunkState): string {
  if (state === 'copied') return 'text-kelp';
  if (state === 'upcoming') return cn('text-ink-soft', roleUnderline(chunk));
  return cn(chunk.colorStyle === 'ROUGE_TITRE_2_CARREAUX' ? 'text-buoy' : 'text-cap', roleUnderline(chunk));
}

export function SeyesPage({
  guide,
  cursor,
  onPick,
}: {
  guide: SeyesNotebookGuide;
  cursor: number;
  onPick: (chunkIndex: number) => void;
}) {
  const motionTokens = useMotionTokens();
  return (
    <figure className="overflow-hidden rounded-card border border-line bg-raised shadow-soft" aria-label="La page de ton cahier">
      <figcaption className="flex items-center justify-between gap-3 border-b border-line/70 bg-bg-deep/50 px-4 py-2 text-[0.8rem] font-semibold text-ink-soft">
        <span>Ton cahier</span>
        <span className="font-medium">Clique sur un groupe pour t’y placer</span>
      </figcaption>

      {/*
        À 320 px avec le texte agrandi, la marge rouge et le retrait ne laissent que 137 px aux mots : un groupe plus large
        était coupé net. La page se fait défiler sur le côté (le titre « Ton cahier » reste en place).
      */}
      <div className="overflow-x-auto">
        {/* Les paddings valent une ligne entière : le texte reste calé sur les lignes du fond. */}
        <div className="relative" style={{ ...SEYES_GRID, padding: `${ROW} 1rem ${ROW} 3.9rem` }}>
          {/* Marge rouge (double trait) */}
          <span aria-hidden="true" className="absolute inset-y-0 left-[3.3rem] w-[2px] bg-buoy/60" />
          <span aria-hidden="true" className="absolute inset-y-0 left-[3.5rem] w-px bg-buoy/35" />

          {guide.lines.map((line) => (
            <div key={line.lineNumber}>
              <div
                className="flex flex-wrap items-end"
                style={{ minHeight: ROW, paddingLeft: `${line.indentationCarreaux * 2.25}rem`, columnGap: '0.35rem' }}
              >
                {line.chunks.map((chunk) => {
                  const copied = chunk.chunkIndex < cursor;
                  const current = chunk.chunkIndex === cursor;
                  const state: ChunkState = copied ? 'copied' : current ? 'current' : 'upcoming';
                  return (
                    <button
                      key={chunk.chunkIndex}
                      type="button"
                      aria-current={current ? 'step' : undefined}
                      aria-label={`Groupe ${chunk.chunkIndex + 1} : ${chunk.wordsText}${copied ? ', fait' : ''}`}
                      onClick={(event) => {
                        onPick(chunk.chunkIndex);
                        releaseFocusAfterPointer(event);
                      }}
                      style={{ height: ROW, transitionDuration: `${motionTokens.base}s` }}
                      className={cn(
                        'group relative inline-flex origin-bottom-left cursor-pointer items-end rounded-lg px-2 pb-[0.2rem] text-[1.12rem] font-semibold leading-none transition-[transform,opacity,background-color,box-shadow]',
                        inkClass(chunk, state),
                        current ? 'z-10 scale-[1.12] bg-wax-soft shadow-lift ring-2 ring-wax' : 'hover:bg-bg-deep/70'
                      )}
                    >
                      {copied ? <Check className="mb-[0.18rem] mr-1 size-3.5 shrink-0" strokeWidth={3} aria-hidden="true" /> : null}
                      <span>{chunk.wordsText}</span>
                    </button>
                  );
                })}
                <span
                  aria-hidden="true"
                  title="À la ligne"
                  className="mb-[0.3rem] ml-1 inline-flex items-center text-ink-faint/70"
                >
                  <CornerDownLeft className="size-3.5" />
                </span>
              </div>
              {/* On saute une ligne après le titre, comme dans un vrai cahier ; elle dit où écrire le titre (spec 01 §3.1). */}
              {line.colorRole === 'ROUGE_TITRE' ? (
                <div
                  className="flex items-center text-[0.78rem] font-medium text-ink-soft"
                  style={{ height: ROW, paddingLeft: `${line.indentationCarreaux * 2.25}rem` }}
                >
                  {line.indentationCarreaux > 0 ? (
                    <span className="px-2">
                      Écris ceci à {line.indentationCarreaux} {line.indentationCarreaux > 1 ? 'carreaux' : 'carreau'} de la marge
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}
