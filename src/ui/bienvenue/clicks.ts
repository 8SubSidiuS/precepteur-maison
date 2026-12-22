/**
 * Un double clic (ou un double tap) n'est qu'un seul geste. Quand le premier clic fait apparaître la suite à la
 * place du bouton touché (les nuances sous la bulle, la dernière escale, « Retour à mes leçons » à la place de
 * « Cocher mes escales »), le second, une centaine de millisecondes plus tard, tomberait sur ce que l'enfant n'a
 * jamais vu et le choisirait ou le sauterait à sa place.
 *
 * `event.detail` compte les clics d'une même série (au même endroit, à moins d'une demi-seconde d'écart), quel que
 * soit l'élément touché ; il vaut 0 pour un clic venu du clavier (Entrée, Espace), qui n'est donc jamais retenu.
 */

import type { SyntheticEvent } from 'react';

/** Le clic est le deuxième (ou plus) d'une série rapide : il ne fait pas partie du geste voulu. */
export function isRepeatedClick(event: { detail: number }): boolean {
  return event.detail > 1;
}

/**
 * À poser en `onClickCapture` d'un conteneur : le second clic d'un double clic n'atteint rien de ce qu'il contient
 * (ni bouton, ni lien : la navigation du lien est retenue aussi).
 */
export function stopRepeatedClick(event: SyntheticEvent<Element, MouseEvent>): void {
  if (!isRepeatedClick(event.nativeEvent)) return;
  event.preventDefault();
  event.stopPropagation();
}
