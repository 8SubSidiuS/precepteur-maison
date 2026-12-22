'use client';

import { memo, useId, useMemo } from 'react';
import { cn } from '@/ui/cn';

/**
 * Prépare une chaîne SVG du moteur pour un affichage inline accessible et fluide dans le DOM :
 * - retire width/height fixes sur la balise <svg> racine (le moteur garde width="360" pour sharp -> 720 px) ;
 * - remplace font-family="sans-serif" par font-family="inherit" afin que la police Dys et l’espacement s’appliquent ;
 * - préfixe les id internes (<defs>, clipPath, dégradés) par instance pour éviter tout doublon dans la page.
 */
export function prepareInlineSvg(rawSvg: string, scopeId: string): string {
  const prefix = `fig-${scopeId.replace(/[^a-zA-Z0-9_-]/gu, '')}-`;
  const ids = new Set<string>();
  for (const match of rawSvg.matchAll(/\bid="([^"]+)"/gu)) {
    ids.add(match[1]);
  }
  let scoped = rawSvg;
  for (const id of ids) {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    scoped = scoped
      .replace(new RegExp(`\\bid="${escaped}"`, 'gu'), `id="${prefix}${id}"`)
      .replace(new RegExp(`(\\b(?:xlink:)?href="#)${escaped}(")`, 'gu'), `$1${prefix}${id}$2`)
      .replace(new RegExp(`(url\\(#)${escaped}(\\))`, 'gu'), `$1${prefix}${id}$2`);
  }
  return scoped
    .replace(/^<svg\b([^>]*)>/u, (_, attrs: string) => {
      const cleaned = attrs
        .replace(/\s+width="[^"]*"/gu, '')
        .replace(/\s+height="[^"]*"/gu, '');
      return `<svg${cleaned} aria-hidden="true" focusable="false">`;
    })
    .replace(/font-family="sans-serif"/gu, 'font-family="inherit"');
}

export const InlineSvgFigure = memo(function InlineSvgFigure({
  svg,
  description,
  className,
}: {
  svg: string;
  description: string;
  className?: string;
}) {
  const rawId = useId();
  const markup = useMemo(() => prepareInlineSvg(svg, rawId), [svg, rawId]);
  return (
    <span
      role="img"
      aria-label={description}
      className={cn(
        'reading block w-full select-none overflow-hidden rounded-btn ring-1 ring-line/60 [&_svg]:block [&_svg]:h-auto [&_svg]:w-full [&_text]:[font-family:inherit] [&_text]:[letter-spacing:inherit]',
        className,
      )}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
});
