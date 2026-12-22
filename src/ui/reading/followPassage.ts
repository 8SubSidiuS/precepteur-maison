/** Seuls les passages désignés par leur auteur sont lisibles. Jamais de collecte
 * de texte dans la page, les champs de réponse ou les contrôles d’un document. */
const passages = new WeakMap<HTMLElement, { text: string; lang?: string }>();

/** Les documents peuvent contenir une page entière sans saut de ligne.
 * Garder tous les caractères affichés, y compris les espaces et les lignes vides.
 * Une phrase terminée donne un point de reprise, sans couper les mots. */
export function readingBlocks(passage: string): string[] {
  return passage.split(/(\n+)/u).flatMap(paragraph => {
    if (paragraph.length <= 320) return [paragraph];
    const blocks: string[] = [];
    let block = '';
    for (const sentence of paragraph.split(/(?<=[.!?…])(?=\s)/u)) {
      if (block && block.length + sentence.length > 260) {
        blocks.push(block);
        block = '';
      }
      block += sentence;
    }
    return [...blocks, block];
  });
}

export function followPassage(element: HTMLElement | null, text: string, lang?: string) {
  if (!element || !text.trim()) return;
  passages.set(element, { text, lang });
  element.dataset.followPassage = '';
  return () => {
    passages.delete(element);
    delete element.dataset.followPassage;
  };
}

export function sourceOfPassage(element: HTMLElement) {
  return passages.get(element);
}

/** Le point de lecture est dans le premier tiers de la zone réellement disponible.
 * Le sommaire fixe ne doit pas l'emporter sur le chapitre qu'on vient de rejoindre. */
export function visiblePassage(main: HTMLElement): HTMLElement | null {
  const shell = main.parentElement;
  const header = shell?.querySelector('[data-barre="haut"]');
  const dock = shell?.querySelector('[data-barre="bas"]');
  const top = Math.max(0, header?.getBoundingClientRect().bottom ?? 0);
  const bottom = Math.min(window.innerHeight, dock?.getBoundingClientRect().top ?? window.innerHeight);
  if (bottom <= top) return null;
  const line = top + (bottom - top) / 3;
  let best: HTMLElement | null = null;
  let distance = Infinity;
  for (const element of main.querySelectorAll<HTMLElement>('[data-follow-passage]')) {
    if (element.closest('[hidden], [inert], [aria-hidden=true], details:not([open])')) continue;
    const rect = element.getBoundingClientRect();
    const visible = Math.min(rect.bottom, bottom) - Math.max(rect.top, top);
    if (!rect.width || !rect.height || visible < Math.min(rect.height / 2, 28)) continue;
    const pinned = element.closest('.fiche-index[data-pinned]');
    if (pinned && getComputedStyle(pinned).position === 'sticky') continue;
    const delta = Math.max(rect.top - line, line - rect.bottom, 0);
    if (delta < distance) {
      best = element;
      distance = delta;
    }
  }
  return best;
}
