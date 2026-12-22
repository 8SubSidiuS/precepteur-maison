'use client';

/**
 * Porte d'entrée du carnet depuis « Mes exploits » : le nombre de tampons, les trois derniers en petit,
 * un lien. Aucun total à atteindre.
 */

import { useMemo } from 'react';
import { useAgeUi } from '@/ui/age';
import { ButtonLink, Card } from '@/ui/kit';
import { useUnivers } from '@/ui/univers';
import { StampArt } from './StampArt';
import { knownStamps, sortStamps, stampCaption, stampNiveau, stampRotation, stampUnivers } from './stamps';
import { useStampBook } from './useStampBook';

export function CarnetTeaser() {
  const stamps = useStampBook((s) => s.stamps);
  const univers = useUnivers();
  const { band } = useAgeUi();
  const known = useMemo(() => knownStamps(stamps), [stamps]);
  const recent = useMemo(() => sortStamps(known).slice(0, 3), [known]);
  const count = known.length;

  return (
    <Card tone="tinted" as="section" aria-labelledby="carnet-exploits" className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <div className="moi-album" aria-hidden="true"><img alt="" width={840} height={420} src="/illustrations/gouache-v1/moi-carnet.webp" />
      {recent.length > 0 && band !== 'pilote' && (
        <ul className="moi-empreintes" aria-hidden="true">
          {recent.map(stamp => (
            <li key={stamp.id} className="min-w-0">
              <StampArt
                category={stamp.category}
                univers={stampUnivers(stamp, univers.id)}
                niveau={stampNiveau(stamp)}
                caption={stampCaption(stamp)}
                rotate={stampRotation(stamp.id, band === 'explorateur' ? 4 : 7)}
                size={band === 'explorateur' ? 76 : 64}
              />
            </li>
          ))}
        </ul>
      )}</div>
      <div className="min-w-0 flex-1 basis-48">
        <h2 id="carnet-exploits" className="text-[1.15rem] text-ink">
          Mon carnet de tampons
        </h2>
        <p className="text-[0.9rem] text-ink-soft">
          {count === 0
            ? 'Découvre comment gagner ton premier tampon.'
            : `Tu as déjà ${count} tampon${count > 1 ? 's' : ''}.`}
        </p>
      </div>
      <ButtonLink href="/moi/carnet" variant="soft">
        Ouvrir mon carnet
      </ButtonLink>
    </Card>
  );
}
