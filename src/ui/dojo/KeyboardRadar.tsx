'use client';

/**
 * Le clavier guide (nom de code « Clavier-Radar ») : un clavier AZERTY dessiné à l'écran qui illumine la touche visée,
 * marque les repères F et J (les petits reliefs sous les index) et reflète les touches pressées.
 * L'enfant garde les yeux sur l'écran au lieu d'aller chercher la touche sur son clavier.
 * Réutilisable partout (Dojo, devoirs, outils) : on lui donne seulement la touche à viser.
 */

import { motion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import {
  AZERTY_VISUAL_KEYBOARD_ROWS,
  getVisualRadarKeyState,
  type AzertyKeyCell,
} from '@/engines/hardware-ergonomics/writing-copilot';
import { cn } from '@/ui/cn';
import { useCalmMotion } from '@/ui/hooks';

/** Décalage de chaque rangée, en largeur de touche (comme sur un vrai clavier). */
const ROW_OFFSETS = [0, 0.5, 0.75, 1.25];
const CELL = 100;
const KEY_W = 92;
const KEY_H = 80;
const ROW_PITCH = 88;
const WIDTH = 1150;
const HEIGHT = ROW_PITCH * 5;

const FINGER_FR: Record<AzertyKeyCell['finger'], string> = {
  AURICULAIRE: 'petit doigt',
  ANNULAIRE: 'annulaire',
  MAJEUR: 'majeur',
  INDEX: 'index',
  POUCE: 'pouce',
};

export interface RadarTarget {
  /** La barre Espace est visée. */
  space: boolean;
  /** Étiquette de la touche visée, en minuscules (« é », « & », « f »). */
  label: string | null;
}

/** Quelle touche du clavier dessiné correspond au caractère visé ? (le point = double-espace) */
export function radarKeyFor(target: string | null | undefined): RadarTarget {
  if (!target) return { space: false, label: null };
  const t = target.replace(/’/g, "'");
  if (t === ' ' || t === '.') return { space: true, label: null };
  const { highlightedKeyLabel } = getVisualRadarKeyState(t);
  return { space: false, label: highlightedKeyLabel.toLowerCase() };
}

function findCell(label: string | null): AzertyKeyCell | null {
  if (!label) return null;
  for (const row of AZERTY_VISUAL_KEYBOARD_ROWS) {
    for (const cell of row) {
      if (cell.keyLabel.toLowerCase() === label) return cell;
    }
  }
  return null;
}

/** Phrase courte et concrète qui dit où se trouve la touche (main, doigt, repère tactile F ou J). */
export function describeRadarTarget(target: string | null | undefined): string | null {
  if (!target) return null;
  const normalized = target.replace(/’/g, "'");
  if (normalized === '.') return 'Point (.) · tape 2 fois vite sur la barre Espace avec un pouce';
  const key = radarKeyFor(normalized);
  if (key.space) return 'Barre Espace · appuie avec un pouce';
  const cell = findCell(key.label);
  if (!cell) return null;
  const hand = cell.hand === 'MAIN_GAUCHE' ? 'main gauche' : 'main droite';
  const anchor = cell.hand === 'MAIN_GAUCHE' ? 'F' : 'J';
  const upper = cell.keyLabel.toUpperCase();
  if (cell.isTactileAnchorFJ) {
    return `Touche ${upper} · ${hand}, index (sur le petit trait en relief)`;
  }
  const digitNote = cell.autoDigitLabel && cell.autoDigitLabel === normalized ? ` (écrit ${normalized} sans Maj)` : '';
  return `Touche ${upper}${digitNote} · ${hand}, ${FINGER_FR[cell.finger]} (repère ${anchor})`;
}

export function KeyboardRadar({
  target,
  showAnchors = true,
  showHands = false,
  live = true,
  caption = true,
  compact = false,
  className,
}: {
  /** Caractère à viser (« f », « é », « 1 »…, « ' » ; « . » = double-espace). */
  target?: string | null;
  /** Souligne les repères F et J. */
  showAnchors?: boolean;
  /** Colore les touches de la main gauche et de la main droite. */
  showHands?: boolean;
  /** Reflète les touches que l'enfant presse vraiment. */
  live?: boolean;
  /** Affiche la phrase « Touche F · main gauche, index » sous le clavier. */
  caption?: boolean;
  /** Plafonne la hauteur du clavier (13 rem, 26 % de la fenêtre) pour qu'il tienne à côté ou sous un jeu. */
  compact?: boolean;
  className?: string;
}) {
  const calm = useCalmMotion();
  const [pressed, setPressed] = useState<ReadonlySet<string>>(() => new Set());

  const aimed = useMemo(() => radarKeyFor(target), [target]);
  const text = describeRadarTarget(target);

  useEffect(() => {
    if (!live) return;
    const physicalKeys = new Map<string, string>();
    setPressed(new Set());
    const onKey = (event: KeyboardEvent) => {
      const code = event.code || event.key.toLowerCase();
      if (physicalKeys.has(code)) return;
      physicalKeys.set(code, event.key === ' ' ? 'space' : event.key.toLowerCase());
      setPressed(new Set(physicalKeys.values()));
    };
    const release = (event: KeyboardEvent) => {
      if (physicalKeys.delete(event.code || event.key.toLowerCase())) setPressed(new Set(physicalKeys.values()));
    };
    const clear = () => {
      physicalKeys.clear();
      setPressed(new Set());
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', clear);
    };
  }, [live]);

  const renderKey = (cell: AzertyKeyCell, x: number, y: number) => {
    const label = cell.keyLabel.toLowerCase();
    const isTarget = aimed.label === label;
    const isLit = live && (pressed.has(label) || (cell.autoDigitLabel !== undefined && pressed.has(cell.autoDigitLabel)));
    const isAnchor = Boolean(cell.isTactileAnchorFJ);
    const handColor = cell.hand === 'MAIN_GAUCHE' ? 'var(--c-cap)' : 'var(--c-wax)';
    const ink = isTarget ? 'var(--c-on-accent)' : 'var(--dojo-encre-touche)';
    return (
      <g key={`${cell.keyLabel}-${x}-${y}`} transform={`translate(${x} ${y})`}>
        {isTarget && !calm ? (
          <motion.rect
            x={-6}
            y={-6}
            width={KEY_W + 12}
            height={KEY_H + 12}
            rx={20}
            fill="none"
            stroke="var(--c-accent)"
            strokeWidth={6}
            initial={{ opacity: 0.15 }}
            animate={{ opacity: [0.15, 0.85, 0.15] }}
            transition={{ duration: 1.3, repeat: 5, ease: 'easeInOut' }}
          />
        ) : null}
        {showAnchors && isAnchor && !isTarget ? (
          <rect x={-5} y={-5} width={KEY_W + 10} height={KEY_H + 10} rx={19} fill="none" stroke="var(--c-wax)" strokeWidth={5} />
        ) : null}
        <g transform={isLit && !calm ? 'translate(0 5)' : undefined} data-enfoncee={isLit}>
          <image href="/illustrations/gouache-v1/jeu-touche.webp" width={KEY_W} height={KEY_H} preserveAspectRatio="none" />
          {(isTarget || isLit || showHands) && (
            <rect x={4} y={3} width={KEY_W - 8} height={KEY_H - 11} rx={11}
              fill={isTarget ? 'var(--c-accent)' : isLit ? 'var(--c-kelp-soft)' : 'none'}
              stroke={isTarget ? 'var(--c-accent-deep)' : isLit ? 'var(--c-kelp)' : handColor}
              strokeWidth={showHands || isTarget ? 5 : 3} />
          )}
          <text
            x={KEY_W / 2}
            y={cell.autoDigitLabel ? KEY_H / 2 + 20 : KEY_H / 2 + 14}
            textAnchor="middle"
            fontSize={cell.autoDigitLabel ? 36 : 40}
            fontWeight={700}
            style={{ fill: ink }}
          >
            {cell.keyLabel}
          </text>
          {cell.autoDigitLabel ? (
            <text x={KEY_W - 12} y={26} textAnchor="end" fontSize={24} fontWeight={600} style={{ fill: ink }}>
              {cell.autoDigitLabel}
            </text>
          ) : null}
          {isAnchor ? (
            <rect x={KEY_W / 2 - 17} y={KEY_H - 17} width={34} height={7} rx={3.5} style={{ fill: ink }} />
          ) : null}
        </g>
      </g>
    );
  };

  const spaceTarget = aimed.space;
  const spaceLit = live && pressed.has('space');
  const aimedCell = useMemo(() => findCell(aimed.label), [aimed.label]);
  const leftActive = aimedCell?.hand === 'MAIN_GAUCHE';
  const rightActive = aimedCell?.hand === 'MAIN_DROITE';

  return (
    <figure className={cn('mx-auto w-full max-w-2xl', className)}>
      <svg
        viewBox={`-58 -92 ${WIDTH + 116} ${HEIGHT + 128}`}
        role="img"
        aria-label={`Clavier AZERTY${text ? `. ${text}` : ''}`}
        className={cn('w-full select-none', compact && 'max-h-[min(14.5rem,29dvh)]')}
      >
        {/* Bandeau repère Main gauche (F) / Main droite (J) : double codage forme + couleur + texte */}
        <g aria-hidden="true">
          <rect
            x={0}
            y={-82}
            width={490}
            height={48}
            rx={14}
            fill={leftActive ? 'var(--c-cap-soft)' : 'var(--c-surface)'}
            stroke="var(--c-cap)"
            strokeWidth={leftActive ? 5 : 3}
          />
          <circle cx={28} cy={-58} r={9} fill="var(--c-cap)" />
          <text x={48} y={-50} fontSize={23} fontWeight={700} style={{ fill: 'var(--c-ink)' }}>
            MAIN GAUCHE · index sur F
          </text>

          <rect
            x={516}
            y={-82}
            width={528}
            height={48}
            rx={14}
            fill={rightActive ? 'var(--c-wax-soft)' : 'var(--c-surface)'}
            stroke="var(--c-wax)"
            strokeWidth={rightActive ? 5 : 3}
          />
          <rect x={537} y={-67} width={16} height={16} rx={3} transform="rotate(45 545 -59)" fill="var(--c-wax)" />
          <text x={566} y={-50} fontSize={23} fontWeight={700} style={{ fill: 'var(--c-ink)' }}>
            MAIN DROITE · index sur J
          </text>
        </g>

        <rect x={-40} y={-18} width={WIDTH + 80} height={HEIGHT + 40} rx={18} fill="var(--dojo-encre-touche)" />
        <image href="/illustrations/gouache-v1/jeu-clavier.webp" x={-58} y={-30} width={WIDTH + 116}
          height={HEIGHT + 66} preserveAspectRatio="none" />
        {AZERTY_VISUAL_KEYBOARD_ROWS.map((row, r) =>
          row.map((cell, c) => renderKey(cell, (ROW_OFFSETS[r] + c) * CELL, r * ROW_PITCH))
        )}
        {/* Séparation visuelle 5 touches à gauche / 5 touches à droite */}
        <path
          d="M 496 -10 L 496 82 L 546 82 L 546 170 L 571 170 L 571 258 L 621 258 L 621 344"
          fill="none"
          stroke="var(--c-surface)"
          strokeWidth={4}
          strokeDasharray="10 8"
          strokeLinecap="round"
          aria-hidden="true"
        />
        <g transform={`translate(${2.75 * CELL} ${4 * ROW_PITCH})`}>
          {spaceTarget && !calm ? (
            <motion.rect
              x={-6}
              y={-6}
              width={5.5 * CELL - 8 + 12}
              height={KEY_H + 12}
              rx={20}
              fill="none"
              stroke="var(--c-accent)"
              strokeWidth={6}
              initial={{ opacity: 0.15 }}
              animate={{ opacity: [0.15, 0.85, 0.15] }}
              transition={{ duration: 1.3, repeat: 5, ease: 'easeInOut' }}
            />
          ) : null}
          <g transform={spaceLit && !calm ? 'translate(0 5)' : undefined} data-enfoncee={spaceLit}>
            <image href="/illustrations/gouache-v1/jeu-touche.webp" width={5.5 * CELL - 8} height={KEY_H} preserveAspectRatio="none" />
            {(spaceTarget || spaceLit) && <rect x={5} y={3} width={5.5 * CELL - 18} height={KEY_H - 11} rx={12}
              fill={spaceTarget ? 'var(--c-accent)' : 'var(--c-kelp-soft)'} />}
            <text
              x={(5.5 * CELL - 8) / 2}
              y={KEY_H / 2 + 11}
              textAnchor="middle"
              fontSize={28}
              fontWeight={600}
              style={{ fill: spaceTarget ? 'var(--c-on-accent)' : 'var(--dojo-encre-touche)' }}
            >
              Espace · pouces
            </text>
          </g>
        </g>
      </svg>
      {caption ? (
        <figcaption className={cn('min-h-[1.6em] text-center text-[0.92rem] font-medium text-ink-soft', compact ? 'mt-1' : 'mt-2')} aria-live="polite">
          {text ??
            (showAnchors ? 'Pose tes index sur F et J : tu sens les deux petits traits en relief sur les touches ?' : ' ')}
        </figcaption>
      ) : null}
    </figure>
  );
}
