import { motion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useCalmMotion } from '@/ui/hooks';
import { placeName } from '@/engines/arithmetic';

/** Les deux plateaux gardent le même ordre que les colonnes du cahier. */
export function PlaceExchange({ power, subtract }: { power: number; subtract: boolean }) {
  const [grouped, setGrouped] = useState(subtract);
  const calm = useCalmMotion();
  const leftName = placeName(power + 1);
  const rightName = placeName(power);
  return (
    <details className="maths-echange">
      <summary className="tap flex min-h-11 cursor-pointer items-center gap-1.5 font-medium text-ink-soft hover:text-ink">
        <ChevronRight className="maths-chevron size-4 shrink-0" aria-hidden="true" />
        Manipuler les jetons de cette colonne
      </summary>
      <div className="maths-plateau-echange">
        <div className="maths-colonnes">
          <div><strong>{leftName}</strong><span>{grouped ? 1 : 0}</span></div>
          <div><strong>{rightName}</strong><span>{grouped ? 0 : 10}</span></div>
        </div>
        <svg viewBox="0 0 240 54" aria-hidden="true" className="maths-jetons-echange">
          <rect x="22" y="6" width="76" height="41" rx="8" className="maths-boite" opacity={grouped ? 1 : 0} />
          {Array.from({ length: 10 }, (_, i) => {
            const column = i % 5;
            const row = Math.floor(i / 5);
            return <motion.image key={i} href="/illustrations/gouache-v1/maths-jeton.webp"
              width="14" height="14" initial={false}
              animate={{ x: grouped ? 25 + column * 14 : 135 + column * 19, y: grouped ? 10 + row * 17 : 7 + row * 23 }}
              transition={calm ? { duration: 0 } : { type: 'spring', bounce: 0, visualDuration: 0.48 }} />;
          })}
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <button className="tap rounded-btn border border-line bg-raised px-3 font-semibold" type="button"
          onClick={() => setGrouped(!grouped)}>
          {grouped ? 'Défaire le paquet de dix' : 'Faire un paquet de dix'}
        </button>
        <p role="status" className="text-[0.88rem] text-ink-soft">
          {grouped
            ? <>Les dix jetons sont dans la boîte. Elle compte pour <strong>1</strong> dans la colonne de gauche.</>
            : <>Compte les jetons à droite. Il y a <strong>deux rangées de cinq</strong>.</>}
        </p>
      </div>
    </details>
  );
}
