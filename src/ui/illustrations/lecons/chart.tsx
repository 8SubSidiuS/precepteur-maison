/**
 * Les pièces d'une île d'escale, peintes à la manière de l'étalon : l'île (colline sur sable, emblème de la matière) et son état à la
 * forme (brume, anneau et fanion, damier). Tout est en rôles (`R`), en géométrie du kit, sans filtre. Aucun mouvement : l'animation,
 * quand il y en a une, vient du composant qui pose ces formes.
 *
 * Le fond de carte marine (`FondDeCarte`, `ChartLines`, `FarIslet`, `CompassRose`, `chartSeaBackground`) et la colline sur sable
 * (`IleSocle`) sont dans le kit `@/ui/illustrations/atelier` depuis le rangement d'intégration (2026-10-21).
 *
 * Contrat (z-route importe ces noms) : `landOf`, `IslandArt`, `IslandBody`, `IslandBase`.
 */

import type { CSSProperties } from 'react';
import { BancDeBrume, Damier, Decor, Fanion, IleSocle, R, darken, terreDe } from '../atelier';
import { Emblem, type EmblemKind } from './emblems';

export type IslandState = 'todo' | 'current' | 'done';

/** La terre d'une île : la couleur de matière, tirée vers la terre pour rester une île et non une pastille (`HorizonStrip` l'emploie). */
export function landOf(color: string) {
  const t = terreDe(color);
  return { shade: t.ombre, base: t.base, light: t.clair };
}

/**
 * Le socle d'une île, sans emblème : eau claire, plage, colline (ombre à droite, lumière à gauche). Boîte de 120 × 100, ligne
 * d'eau à y = 77. `fogged` et `outline` : dans la brume (rivage en pointillés), jamais un échec.
 */
export function IslandBase({ color, fogged = false, outline = false }: { color: string; fogged?: boolean; outline?: boolean }) {
  return <IleSocle couleur={color} brume={outline ? 0.6 : fogged ? 0.4 : 0} />;
}

/**
 * Corps d'une île d'escale : le socle, l'emblème de la matière, puis selon l'état la brume, l'anneau et le fanion, ou le damier.
 * L'état se lit à la FORME (R10) : à découvrir = dans la brume (un banc devant, le rivage en pointillés) ; en cours = l'anneau et
 * le fanion de l'accent, cernés de clair (R5) ; vue = nette. La dernière escale porte un damier.
 */
export function IslandBody({
  kind,
  color,
  state,
  arrival = false,
  accent = R.acc,
}: {
  kind: EmblemKind;
  color: string;
  state: IslandState;
  /** Dernière escale : un drapeau à damier plutôt qu'un fanion. */
  arrival?: boolean;
  accent?: string;
}) {
  const brume = state === 'todo' ? 0.4 : 0;
  const ombre = accent === R.acc ? R.accOmbre : darken(accent, 34);
  return (
    <g data-island={state}>
      <IleSocle couleur={color} brume={brume} />
      <g transform="translate(36 15) scale(1.2)">
        <Emblem kind={kind} color={color} brume={brume} />
      </g>
      {state === 'todo' ? <BancDeBrume cx={60} cy={85} w={112} h={22} /> : null}
      {state === 'done' ? (
        // Déjà explorée : un petit embarcadère clair au rivage confirme le passage, même sans couleur.
        <path d="M52 74H68L70 81H50Z" fill={R.mur} stroke={R.rocheOmbre} strokeWidth={0.9} strokeLinejoin="round" data-role="ponton-fait" />
      ) : null}
      {state === 'current' ? (
        // Tu es ici : l'anneau de l'accent, cerné de clair, et un fanion planté sur la colline.
        <g>
          <ellipse cx={60} cy={77} rx={58} ry={18.4} fill="none" stroke={R.lisere} strokeWidth={3.6} />
          <ellipse cx={60} cy={77} rx={58} ry={18.4} fill="none" stroke={accent} strokeWidth={1.8} />
          <g transform="translate(94 66)">
            <Fanion gabarit="petit" haut={36} large={15} couleur={accent} ombre={ombre} />
          </g>
        </g>
      ) : arrival ? (
        // L'arrivée : un drapeau à damier, qui se lit par sa forme.
        <g transform="translate(94 66)">
          <Damier haut={36} large={15} brume={brume} />
        </g>
      ) : null}
    </g>
  );
}

/** Une île d'escale complète, en SVG décoratif (`aria-hidden`). La boîte est de 128 × 100, ratio 1,28. */
export function IslandArt({
  kind,
  color,
  state,
  arrival,
  className,
}: {
  kind: EmblemKind;
  color: string;
  state: IslandState;
  arrival?: boolean;
  className?: string;
}) {
  return (
    <Decor kind="objet" viewBox="-4 0 128 100" className={className} style={{ '--il-mat': color } as CSSProperties}>
      {/* la couleur de la matière est posée par le cadre (`--il-mat`) : le dessin ne dit que `R.mat` (recette 7 de la bible) */}
      <IslandBody kind={kind} color={R.mat} state={state} arrival={arrival} />
    </Decor>
  );
}

