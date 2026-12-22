'use client';

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

const PAGE_SIZE = 6;

/** La clé du composant suit la saisie. Seul « Voir la suite » déplace le focus. */
export function FinderResults<T>({ items, single, children }: {
  items: readonly T[];
  single?: RefObject<HTMLAnchorElement | null>;
  children: (item: T, ref: RefObject<HTMLAnchorElement | null> | undefined, index: number) => ReactNode;
}) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const revealed = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (limit > PAGE_SIZE) revealed.current?.focus();
  }, [limit]);

  return <>
    <ul className="finder-results">
      {items.slice(0, limit).map((item, index) => children(item,
        items.length === 1 ? single : index === limit - PAGE_SIZE ? revealed : undefined, index))}
    </ul>
    {items.length > limit && <button data-finder-choice className="tap w-full rounded-btn bg-accent-soft px-3 py-2 font-semibold"
      type="button" onClick={() => setLimit(limit + PAGE_SIZE)}>Voir la suite ({items.length - limit})</button>}
  </>;
}
