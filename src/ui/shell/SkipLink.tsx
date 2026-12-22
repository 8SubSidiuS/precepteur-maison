/**
 * Lien d'évitement : premier élément atteint au clavier, il saute le rail de navigation et les outils de calme pour
 * aller droit au contenu (`<main id="contenu">`). Invisible tant qu'il n'a pas le focus.
 */
export function SkipLink() {
  return (
    <a
      href="#contenu"
      className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-3 focus-visible:top-3 focus-visible:z-[100] focus-visible:rounded-btn focus-visible:bg-ink focus-visible:px-4 focus-visible:py-2.5 focus-visible:font-semibold focus-visible:text-bg"
    >
      Aller au contenu
    </a>
  );
}
