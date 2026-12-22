'use client';

import { useProfileStore } from '@/stores/useProfileStore';

/** Le dessin et sa légende prennent ensemble le sens d'écriture de l'enfant. */
export function HandsDiagram() {
  const left = useProfileStore((s) => s.writingHand === 'gauche');
  const spaceHand = left ? 'Main droite' : 'Main gauche';
  const penHand = left ? 'Main gauche' : 'Main droite';
  const penSlot = { hand: penHand, action: 'le stylo', step: '1 · J’écris les 3 mots sur le cahier' };
  const spaceSlot = { hand: spaceHand, action: 'sur Espace', step: '2 · J’appuie pour voir la suite' };
  const slots = left ? [penSlot, spaceSlot] : [spaceSlot, penSlot];

  return (
    <figure className="mx-auto w-full max-w-md self-start overflow-hidden rounded-card border border-line bg-raised shadow-soft"
      aria-label={`${spaceHand} sur la barre Espace, stylo dans la ${penHand.toLowerCase()}`}>
      <img src="/illustrations/gouache-v1/mains-cahier.webp" alt="" width={820} height={410}
        className={left ? 'block h-auto w-full -scale-x-100' : 'block h-auto w-full'} />
      <figcaption className="grid grid-cols-2 gap-2.5 px-3 py-2.5 text-center text-sm">
        {slots.map(({ hand, action, step }) => (
          <span key={hand} className="flex flex-col items-center gap-0.5 rounded-lg border border-line/70 bg-surface/80 px-2 py-1.5">
            <strong className="block text-ink">{hand}</strong>{' '}
            <span className="font-medium text-ink-soft">{action}</span>
            <span className="mt-0.5 text-[0.76rem] leading-tight text-ink-soft">{step}</span>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
