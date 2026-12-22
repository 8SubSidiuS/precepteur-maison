/**
 * Lumière et ombre portée : faisceaux de phare, lueur d'une lanterne, ombre posée sur l'eau ou la terre.
 * Les faisceaux et la lueur sont les seuls lavis de la scène (comptés : 12 au plus par bandeau). Besoin : `faisceau`, `lueur`.
 */

import { useId } from 'react';
import { useDegrade, useIdLocal } from './Decor';
import { f } from './geometrie';
import { mix, R } from './palette';

/** `opacity` = fonction de la nuit : discret le jour, plein la nuit (une seule définition pour les deux thèmes). */
const SELON_NUIT = (jour: number): { opacity: string } => ({ opacity: `calc(${jour} + ${1 - jour}*var(--il-nuit))` });

/**
 * Les deux faisceaux d'un phare, depuis la lanterne en (0, 0) : un seul tracé, un seul dégradé (fort à la lanterne, nul aux
 * extrémités). Besoin : `faisceau` ; avec une `couleur` (la lumière d'un phare d'alerte, d'un phare calme), le tracé porte son propre
 * dégradé, déclaré à côté (un de plus au budget du dessin).
 */
export function Faisceaux({ longueur = 160, demi = 13, jour = 0.2, couleur }: { longueur?: number; demi?: number; jour?: number; couleur?: string }) {
  const g = useDegrade();
  // un dégradé par instance : deux phares de deux couleurs dans le même dessin ne partagent pas le même identifiant
  const propre = useIdLocal(`faisceau-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`);
  const L = longueur;
  return (
    <>
      {couleur ? (
        <defs>
          <linearGradient id={propre.id} x1="0" y1="0" x2="1" y2="0">
            <stop offset={0} stopColor={couleur} stopOpacity={0} />
            <stop offset={0.5} stopColor={couleur} stopOpacity={0.62} />
            <stop offset={1} stopColor={couleur} stopOpacity={0} />
          </linearGradient>
        </defs>
      ) : null}
      <path
        d={`M0 0L${f(-L)} ${f(-demi)}L${f(-L)} ${f(demi)}ZM0 0L${f(L)} ${f(-demi)}L${f(L)} ${f(demi)}Z`}
        fill={couleur ? propre.url : g('faisceau')}
        style={SELON_NUIT(jour)}
      />
    </>
  );
}

/**
 * La lueur d'une lanterne ou d'une fenêtre : un disque de dégradé radial (jamais un flou). Besoin : `lueur` ; avec une `couleur`, le disque
 * porte son propre dégradé (clair au centre, la couleur autour).
 */
export function Lueur({ r = 30, cx = 0, cy = 0, jour = 0.4, couleur }: { r?: number; cx?: number; cy?: number; jour?: number; couleur?: string }) {
  const g = useDegrade();
  const propre = useIdLocal(`lueur-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`);
  return (
    <>
      {couleur ? (
        <defs>
          <radialGradient id={propre.id} cx="50%" cy="50%" r="50%">
            <stop offset={0} stopColor={mix('white', 40, couleur)} stopOpacity={0.95} />
            <stop offset={0.35} stopColor={couleur} stopOpacity={0.45} />
            <stop offset={1} stopColor={couleur} stopOpacity={0} />
          </radialGradient>
        </defs>
      ) : null}
      <circle cx={cx} cy={cy} r={r} fill={couleur ? propre.url : g('lueur')} style={SELON_NUIT(jour)} />
    </>
  );
}

/**
 * Une ombre portée : une ellipse sombre posée sous un objet (jamais un flou ni un filtre). `ton` : le fond sur lequel elle
 * tombe (`mer` ou `terre`) ; la nuance est un mélange opaque, la forme est petite.
 */
export function OmbrePortee({ cx, cy, rx, ry, sur = 'mer' }: { cx: number; cy: number; rx: number; ry: number; sur?: 'mer' | 'terre' }) {
  return <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={sur === 'mer' ? mix(R.mer4, 40, R.mer2) : mix(R.rocheOmbre, 40, R.terre)} />;
}

/** Un reflet vertical dans l'eau sous un objet clair (une touche effilée, opaque). */
export function ReflectionVerticale({ x, y, longueur, largeur, couleur }: { x: number; y: number; longueur: number; largeur: number; couleur: string }) {
  const w = largeur / 2;
  return <path d={`M${f(x - w)} ${f(y)}Q${f(x - w - 1)} ${f(y + longueur / 2)} ${f(x)} ${f(y + longueur)}Q${f(x + w + 1)} ${f(y + longueur / 2)} ${f(x + w)} ${f(y)}Z`} fill={mix(couleur, 32, R.mer2)} />;
}
