'use client';

/**
 * La barre de commande du Lecteur, collée en bas pendant qu'on lit : où j'en suis, ligne suivante (le bouton
 * principal), ligne précédente, écouter / stop, réglages. Aucun chrono, aucun score : seulement l'avancement.
 *
 * Sur un petit écran, la barre tient sur deux rangées (la flèche « précédente » n'a plus que son icône) pour laisser
 * de la place au texte ; les réglages s'ouvrent au-dessus des boutons, le texte reste visible derrière.
 * Sous 1024 px, le rail de navigation de l'enfant passe en bas de l'écran : la barre se pose au-dessus de lui.
 */

import { ChevronDown, ChevronUp, Settings2, Square, Volume2 } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Button, Meter } from '@/ui/kit';
import { ignoreHeldEnter } from '../nombres/parts';
import { containReadingKeys } from '@/ui/reading/keyboard';

/** Sur petit écran, des boutons plus compacts : même pour les plus jeunes, les libellés doivent tenir. */
const COMPACT = 'max-sm:min-h-12 max-sm:px-3 max-sm:text-[0.9rem]';

/**
 * Un écran bas (un téléphone tenu en travers : 667 x 375 px, ou moins) : l'en-tête (71 px) et le rail du bas (69 px) en prennent déjà 140, et la barre
 * à trois rangées (183 px) recouvrait la ligne en cours, que le défilement centre : plus aucun mot lisible. Le même contenu tient sur une seule
 * rangée (« 3 / 90 », puis les quatre boutons, trois d'entre eux sans leur mot), qui ne passe à la ligne que si la largeur manque.
 */
const SHORT_BAR =
  '[@media(max-height:30rem)]:flex [@media(max-height:30rem)]:flex-wrap [@media(max-height:30rem)]:items-center [@media(max-height:30rem)]:gap-2 [@media(max-height:30rem)]:space-y-0 [@media(max-height:30rem)]:p-2';
const SHORT_STATUS = '[@media(max-height:30rem)]:shrink-0';
const SHORT_METER = '[@media(max-height:30rem)]:hidden';
const SHORT_BUTTONS = '[@media(max-height:30rem)]:flex [@media(max-height:30rem)]:flex-auto [@media(max-height:30rem)]:flex-nowrap';
/** Les boutons gardent 48 px de haut (et non 3,5 rem, qui font 73 px à 21 px de base), un texte un peu plus petit et des marges serrées. */
const SHORT_BUTTON = '[@media(max-height:30rem)]:min-h-[48px] [@media(max-height:30rem)]:px-3 [@media(max-height:30rem)]:text-[0.9rem]';
const SHORT_NEXT = '[@media(max-height:30rem)]:grow';
const SHORT_GROUP = '[@media(max-height:30rem)]:contents';
const SHORT_LABEL = '[@media(max-height:30rem)]:sr-only';
/** Ce qui ne se montre que sur un écran bas : « 3 / 90 » à la place de « Ligne 3 sur 90 » (que la voix du lecteur d'écran continue de lire). */
const SHORT_ONLY = 'hidden [@media(max-height:30rem)]:inline';
const SHORT_NOTE = '[@media(max-height:30rem)]:basis-full';
const SHORT_PANEL = '[@media(max-height:30rem)]:max-h-[30vh]';

export function ReaderBar({
  line,
  total,
  speaking,
  speechSupported,
  settingsOpen,
  settingsPanel,
  nextRef,
  barRef,
  onPrevious,
  onNext,
  onListen,
  onStop,
  onToggleSettings,
}: {
  /** Rang de la ligne en cours, à partir de 0. */
  line: number;
  total: number;
  speaking: boolean;
  speechSupported: boolean;
  settingsOpen: boolean;
  /** Le panneau de réglages, montré au-dessus des boutons quand il est ouvert. */
  settingsPanel: ReactNode;
  nextRef: Ref<HTMLButtonElement>;
  /** La barre elle-même : le Lecteur mesure ce qu'elle recouvre pour garder la ligne en cours visible. */
  barRef?: Ref<HTMLDivElement>;
  onPrevious: () => void;
  onNext: () => void;
  onListen: () => void;
  onStop: () => void;
  onToggleSettings: () => void;
}) {
  const { band } = useAgeUi();
  const size = band === 'explorateur' ? 'lg' : 'md';
  const first = line <= 0;
  const last = line >= total - 1;

  return (
    <div
      ref={barRef}
      role="group"
      aria-label="Lecture du texte"
      className={cn(
        'z-10 overflow-hidden rounded-card border border-line bg-surface shadow-lift',
        total > 2 && 'sticky bottom-[var(--chrome-bottom,5.25rem)] lg:bottom-3',
      )}
    >
      {settingsOpen ? (
        <div className={`max-h-[42vh] overflow-y-auto border-b border-line/70 bg-bg-deep/30 p-3 sm:p-4 ${SHORT_PANEL}`} onKeyDown={containReadingKeys}>{settingsPanel}</div>
      ) : null}

      <div className={`space-y-3 p-3 ${SHORT_BAR}`}>
        <div className={`flex items-center gap-3 ${SHORT_STATUS}`}>
          <p aria-live="polite" className="shrink-0 text-[0.95rem] font-semibold text-ink">
            <span className={SHORT_LABEL}>
              Ligne {line + 1} sur {total}
            </span>
            <span aria-hidden="true" className={SHORT_ONLY}>
              {line + 1} / {total}
            </span>
          </p>
          <Meter value={line + 1} max={Math.max(1, total)} label="Avancement dans le texte" className={`min-w-0 flex-1 ${SHORT_METER}`} />
        </div>

        <div className={`grid grid-cols-[auto_1fr] gap-2 sm:flex sm:flex-wrap sm:items-stretch ${SHORT_BUTTONS}`}>
          <Button
            variant="secondary"
            size={size}
            icon={<ChevronUp />}
            disabled={first}
            onClick={onPrevious}
            onKeyDown={ignoreHeldEnter}
            className={`${COMPACT} ${SHORT_BUTTON} max-sm:gap-0`}
          >
            <span className={`sr-only sm:not-sr-only ${SHORT_LABEL}`}>Précédente</span>
          </Button>
          <Button
            ref={nextRef}
            variant="primary"
            size={size}
            icon={<ChevronDown />}
            hint="↓"
            disabled={last}
            onClick={onNext}
            // Le focus arrive ici quand on lance la lecture avec Entrée : une Entrée tenue ne saute pas les lignes (↓ répète, lui, exprès).
            onKeyDown={ignoreHeldEnter}
            className={`${COMPACT} ${SHORT_BUTTON} ${SHORT_NEXT} min-w-0 sm:grow`}
          >
            Ligne suivante
          </Button>
          <div className={`col-span-2 flex gap-2 sm:contents ${SHORT_GROUP}`}>
            {speaking ? (
              <Button variant="soft" size={size} icon={<Square />} onClick={onStop} className={`${COMPACT} ${SHORT_BUTTON} max-sm:grow`}>
                <span className={SHORT_LABEL}>Stop</span>
              </Button>
            ) : (
              <Button
                variant="secondary"
                size={size}
                icon={<Volume2 />}
                disabled={!speechSupported}
                aria-describedby={speechSupported ? undefined : 'lecteur-voix-absente'}
                onClick={onListen}
                className={`${COMPACT} ${SHORT_BUTTON} max-sm:grow`}
              >
                <span className={SHORT_LABEL}>Écouter</span>
              </Button>
            )}
            <Button
              variant={settingsOpen ? 'soft' : 'ghost'}
              size={size}
              icon={<Settings2 />}
              aria-expanded={settingsOpen}
              onClick={onToggleSettings}
              className={`${COMPACT} ${SHORT_BUTTON} max-sm:gap-0`}
            >
              <span className={`sr-only sm:not-sr-only ${SHORT_LABEL}`}>Réglages</span>
            </Button>
          </div>
        </div>

        {!speechSupported ? (
          <p id="lecteur-voix-absente" className={`text-[0.9rem] text-ink-soft ${SHORT_NOTE}`}>
            Ton texte reste privé : Précepteur ne peut pas le lire à voix haute. Suis-le ligne par ligne avec la règle.
          </p>
        ) : null}
      </div>
    </div>
  );
}
