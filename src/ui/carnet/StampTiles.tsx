'use client';

/**
 * Les briques d'affichage du carnet : un tampon obtenu (en couleur, cliquable pour le zoom), une
 * silhouette (ce qui peut arriver ensuite, en une phrase) et la feuille de zoom.
 */

import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Button, Chip, ReadAloudButton, Sheet } from '@/ui/kit';
import { useUnivers } from '@/ui/univers';
import { StampArt, StampSvg } from './StampArt';
import {
  CATEGORY_META,
  stampCaption,
  stampDateLine,
  stampNiveau,
  stampUnivers,
  stampWhen,
  stampRotation,
  upcomingNiveau,
  type StoredStamp,
  type UpcomingStamp,
} from './stamps';

/** Taille d'un tampon dans la grille, selon l'âge : très gros pour les 6-8 ans, carnet pour les 9-12 ans. */
export function useStampSizes() {
  const { band } = useAgeUi();
  return {
    band,
    tile: band === 'explorateur' ? 136 : 108,
    silhouette: band === 'explorateur' ? 84 : 60,
    maxTilt: band === 'explorateur' ? 4 : 7,
  };
}

/** Un tampon obtenu : le dessin, son nom, un clic pour le zoom. */
export function StampTile({
  stamp,
  isNew,
  onOpen,
}: {
  stamp: StoredStamp;
  isNew?: boolean;
  onOpen: (stamp: StoredStamp) => void;
}) {
  const univers = useUnivers();
  const { tile, maxTilt } = useStampSizes();
  const meta = CATEGORY_META[stamp.category];
  const today = localIsoDay(new Date());
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(stamp)}
        aria-label={`${stamp.title}. ${meta.name}. ${stampDateLine(stamp, today)}. Voir le détail.`}
        className="group flex h-full min-h-11 w-full cursor-pointer flex-col items-center gap-2 rounded-card p-2 text-center transition-colors hover:bg-ink/5"
      >
        <StampArt
          category={stamp.category}
          univers={stampUnivers(stamp, univers.id)}
          niveau={stampNiveau(stamp)}
          caption={stampCaption(stamp)}
          rotate={stampRotation(stamp.id, maxTilt)}
          size={tile}
          animate={isNew}
          fresh={isNew}
          className="transition-transform duration-150 group-hover:scale-[1.04]"
        />
        <span className="line-clamp-2 text-[0.88rem] font-medium leading-snug text-ink">{stamp.title}</span>
        {isNew ? <Chip tone="wax">Nouveau</Chip> : null}
      </button>
    </li>
  );
}

/** Un tampon à venir : silhouette pointillée et une phrase, jamais un reproche. */
export function UpcomingRow({ item }: { item: UpcomingStamp }) {
  const univers = useUnivers();
  const { band, silhouette } = useStampSizes();
  return (
    // La phrase passe sous la silhouette quand elle aurait moins de 9 rem : à 320 px, palier Explorateur (silhouette de 84 px,
    // bouton de lecture), il ne lui restait que 27 px de large.
    <li className="flex flex-wrap items-center gap-3 rounded-card border-2 border-dashed border-line p-3">
      <StampArt category={item.category} univers={univers.id} niveau={upcomingNiveau(item)} state="silhouette" size={silhouette} />
      <p className={cn('reading min-w-0 flex-[1_1_9rem] text-ink-soft', band === 'explorateur' ? 'text-[1.02rem]' : 'text-[0.92rem]')}>{item.howTo}</p>
      {/* Une page porte jusqu'à trois silhouettes (une par catégorie) : le nom du bouton dit laquelle il lit. */}
      {band === 'explorateur' ? <ReadAloudButton text={item.howTo} compact about={`prochain tampon, ${CATEGORY_META[item.category].name}`} /> : null}
    </li>
  );
}

/** Ligne sobre d'un tampon (13 ans et plus) : petit dessin, nom, catégorie et date. */
export function StampLine({ stamp, onOpen }: { stamp: StoredStamp; onOpen: (stamp: StoredStamp) => void }) {
  const univers = useUnivers();
  const meta = CATEGORY_META[stamp.category];
  const today = localIsoDay(new Date());
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(stamp)}
        className="tap flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-ink/5"
      >
        <StampSvg category={stamp.category} univers={stampUnivers(stamp, univers.id)} niveau={stampNiveau(stamp)} size={40} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-ink">{stamp.title}</span>
          <span className="block text-[0.82rem] text-ink-soft">
            {meta.name} · {stampWhen(stamp, today)}
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-ink-faint" aria-hidden="true" />
      </button>
    </li>
  );
}

/** Les tampons déjà enregistrés citaient une touche de PC (« · Ctrl + Z ») : inutile dans un carnet, et faux sur un Mac. */
const stampDetail = (stamp: StoredStamp) => stamp.detail.replace(/ · Ctrl[^.]*/u, '');

/** Zoom : le tampon en grand, la date et ce qui a été accompli. Le contenu reste le temps de la fermeture. */
export function StampSheet({ stamp, open, onClose }: { stamp: StoredStamp | null; open: boolean; onClose: () => void }) {
  const univers = useUnivers();
  const { band } = useAgeUi();
  const today = localIsoDay(new Date());
  if (!stamp) return null;
  const meta = CATEGORY_META[stamp.category];
  const dateLine = stampDateLine(stamp, today);
  const spoken = `${stamp.title}. ${dateLine}. ${stampDetail(stamp)}`;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={stamp.title}
      size="sm"
      footer={
        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            Fermer
          </Button>
        </div>
      }
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="moi-tampon-papier"><StampArt
          category={stamp.category}
          univers={stampUnivers(stamp, univers.id)}
          niveau={stampNiveau(stamp)}
          caption={stampCaption(stamp)}
          rotate={stampRotation(stamp.id, band === 'explorateur' ? 4 : 7)}
          size={band === 'explorateur' ? 230 : 200}
          animate
        /></div>
        <Chip tone="plain">{meta.name}</Chip>
        {dateLine ? <p className="text-[0.92rem] font-medium text-ink-soft">{dateLine}</p> : null}
        <div className="space-y-1">
          <p className="text-[0.78rem] font-semibold uppercase tracking-[0.12em] text-ink-faint">Ce que tu as accompli</p>
          <p className="reading mx-auto text-ink">{stampDetail(stamp)}</p>
        </div>
        <ReadAloudButton text={spoken} />
      </div>
    </Sheet>
  );
}

/** Ouverture / fermeture d'un zoom : `selected` reste affiché pendant l'animation de fermeture. */
export function useStampZoom() {
  const [selected, setSelected] = useState<StoredStamp | null>(null);
  const [open, setOpen] = useState(false);
  return {
    selected,
    open,
    show: (stamp: StoredStamp) => {
      setSelected(stamp);
      setOpen(true);
    },
    close: () => setOpen(false),
  };
}
