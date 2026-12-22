'use client';

/**
 * « Mon carnet de tampons » : l'album qui se remplit avec ce que l'enfant a vraiment accompli.
 * - 6-8 ans : très visuel, gros tampons, une phrase lue à voix haute, 1 silhouette par catégorie.
 * - 9-12 ans : carnet de voyage à 3 pages, tampons légèrement penchés, zoom au clic.
 * - 13 ans et plus : liste sobre, du plus récent au plus ancien.
 * Les prochains tampons sont des silhouettes pointillées avec une phrase « Il arrive quand… » :
 * jamais un reproche, jamais un total à rattraper. Rien ne s'efface du carnet.
 */

import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, Lightbulb, Moon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useNomParure } from '@/ui/bienvenue/useParure';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useMotionTokens } from '@/ui/hooks';
import { Card, Chip, CompanionSays, Segmented } from '@/ui/kit';
import { SectionShell } from '@/ui/moi/SectionShell';
import { useUnivers } from '@/ui/univers';
import { relevantMilestones, isMilestoneOpen } from './milestones';
import { Rewards } from './Rewards';
import { StampArt } from './StampArt';
import { StampLine, StampSheet, StampTile, UpcomingRow, useStampSizes, useStampZoom } from './StampTiles';
import {
  capUpcomingForPage,
  CATEGORY_META,
  countOfPage,
  PAGES,
  stampCaption,
  stampNiveau,
  stampRotation,
  stampUnivers,
  stampsOfCategory,
  upcomingOfCategory,
  type StampCategory,
  type StampPage,
  type StoredStamp,
  type UpcomingStamp,
} from './stamps';
import { useStoredStamps, useUpcomingStamps } from './useCarnet';
import { useStampBook } from './useStampBook';

const PAGE_ICONS: Record<StampPage, ReactNode> = {
  soirees: <Moon />,
  savoirs: <BookOpen />,
  idees: <Lightbulb />,
};

/* ------------------------------ Compteur ------------------------------ */

function Counter({ stamps }: { stamps: StoredStamp[] }) {
  const { band } = useAgeUi();
  const parure = useNomParure();
  const univers = useUnivers();
  const companion = useProfileStore((s) => s.companion);
  const { silhouette, maxTilt } = useStampSizes();
  const count = stamps.length;

  const relevant = relevantMilestones({ parure, companionVisible: companion.visible });
  const next = relevant.find((m) => !isMilestoneOpen(m, count));
  const line = next ? `À ${next.at} tampons, une nouvelle décoration sera disponible.`
    : 'Tu as débloqué tous les choix. Tu peux continuer ta collection.';

  return (
    <Card tone="raised" className="flex flex-wrap items-center justify-between gap-4">
      <div className="space-y-1">
        <p className="flex items-baseline gap-2 font-display text-ink">
          <span className={cn('leading-none', band === 'explorateur' ? 'text-[3.2rem]' : 'text-[2.6rem]')}>{count}</span>
          <span className="text-[1.2rem] text-ink-soft">{count > 1 ? 'tampons' : 'tampon'}</span>
        </p>
        <p className="text-[0.9rem] text-ink-soft">{line}</p>
      </div>
      {band !== 'pilote' && count > 0 ? (
        // Les trois derniers tampons côte à côte ; sur un écran étroit (320 px, palier Explorateur, texte agrandi), ceux qui ne tiennent
        // pas passent à la ligne puis sont masqués par la hauteur d'une seule ligne, au lieu de dépasser de la carte.
        <ul
          className="flex max-w-full flex-wrap items-center overflow-hidden px-1 py-1"
          style={{ height: silhouette + 14 + 8 }}
          aria-hidden="true"
        >
          {stamps.slice(0, 3).map((stamp, i) => (
            <li key={stamp.id} className={cn(i > 0 && '-ml-1.5')}>
              <StampArt
                category={stamp.category}
                univers={stampUnivers(stamp, univers.id)}
                niveau={stampNiveau(stamp)}
                caption={stampCaption(stamp)}
                rotate={stampRotation(stamp.id, maxTilt)}
                size={silhouette + 14}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

/* ------------------------------ Carnet à pages (6-12 ans) ------------------------------ */

function CategorySection({
  category,
  stamps,
  upcoming,
  newIds,
  onOpen,
}: {
  category: StampCategory;
  stamps: StoredStamp[];
  upcoming: UpcomingStamp[];
  newIds: ReadonlySet<string>;
  onOpen: (stamp: StoredStamp) => void;
}) {
  const { band } = useAgeUi();
  const meta = CATEGORY_META[category];
  const earned = stampsOfCategory(stamps, category);
  const next = upcomingOfCategory(upcoming, category);
  if (earned.length === 0 && next.length === 0) return null;
  const headingId = `carnet-cat-${category}`;
  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h2 id={headingId} className="flex items-center gap-2 text-[1.05rem] text-ink">
        {meta.name}
        {earned.length > 0 ? <Chip tone="plain">{earned.length}</Chip> : null}
      </h2>
      {earned.length > 0 ? (
        <ul className={cn('grid grid-cols-2 gap-2', band === 'explorateur' ? 'sm:grid-cols-3' : 'sm:grid-cols-3 md:grid-cols-4')}>
          {earned.map((stamp) => (
            <StampTile key={stamp.id} stamp={stamp} isNew={newIds.has(stamp.id)} onOpen={onOpen} />
          ))}
        </ul>
      ) : null}
      {next.length > 0 ? (
        <ul className="grid grid-cols-1 gap-2" aria-label={`Prochains tampons : ${meta.name}`}>
          {next.map((item) => (
            <UpcomingRow key={item.key} item={item} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function BookPages({
  stamps,
  upcoming,
  newIds,
  onOpen,
}: {
  stamps: StoredStamp[];
  upcoming: UpcomingStamp[];
  newIds: ReadonlySet<string>;
  onOpen: (stamp: StoredStamp) => void;
}) {
  const motionTokens = useMotionTokens();
  const { band, maxChoices } = useAgeUi();
  // On ouvre le carnet à la page du tampon le plus récent.
  const [page, setPage] = useState<StampPage>(() => {
    const latest = stamps[0];
    return latest ? CATEGORY_META[latest.category].page : 'soirees';
  });
  const current = PAGES.find((p) => p.id === page) ?? PAGES[0];
  const pageCount = countOfPage(stamps, current.id);
  // Peu de silhouettes par page : jamais une liste de choses à faire.
  const pageUpcoming = capUpcomingForPage(upcoming, current.categories, maxChoices);

  return (
    <div className="space-y-4">
      <Segmented
        label="Pages du carnet"
        value={page}
        onChange={setPage}
        options={PAGES.map(p => {
          const count = countOfPage(stamps, p.id);
          return { value: p.id, label: count ? `${p.label} · ${count}` : p.label, icon: PAGE_ICONS[p.id] };
        })}
      />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={current.id}
          role="region"
          aria-label={current.label}
          data-page={current.id}
          initial={{ opacity: 0, x: motionTokens.calm ? 0 : 14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: motionTokens.calm ? 0 : -10 }}
          transition={{ duration: motionTokens.base }}
          className={cn(
            'moi-page space-y-7 rounded-card border border-line bg-surface p-4 shadow-soft sm:p-6',
            band === 'explorateur' && 'p-5'
          )}
        >
          {stamps.length > 0 && pageCount === 0 ? (
            <p className="text-ink-soft">Cette page est prête pour son premier tampon.</p>
          ) : null}
          {current.categories.map((category) => (
            <CategorySection
              key={category}
              category={category}
              stamps={stamps}
              upcoming={pageUpcoming}
              newIds={newIds}
              onOpen={onOpen}
            />
          ))}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------ Liste sobre (13 ans et plus) ------------------------------ */

function SoberList({ stamps, upcoming, onOpen }: { stamps: StoredStamp[]; upcoming: UpcomingStamp[]; onOpen: (stamp: StoredStamp) => void }) {
  return (
    <div className={cn('grid grid-cols-1 items-start gap-5', stamps.length > 0 && 'lg:grid-cols-2')}>
      {stamps.length > 0 && <Card tone="plain" as="section" aria-labelledby="liste-tampons" className="space-y-3 p-0">
        <h2 id="liste-tampons" className="px-4 pt-4 text-[1.15rem] text-ink">
          Tampons obtenus
        </h2>
        <ul className="divide-y divide-line/60 border-t border-line/60">
          {stamps.map((stamp) => (
            <StampLine key={stamp.id} stamp={stamp} onOpen={onOpen} />
          ))}
        </ul>
      </Card>}
      <Card tone="plain" as="section" aria-labelledby="prochains-tampons" className="space-y-3">
        <h2 id="prochains-tampons" className="text-[1.15rem] text-ink">
          Prochains tampons
        </h2>
        <ul className="space-y-2">
          {upcoming.map((item) => (
            <li key={item.key} className="text-[0.92rem] text-ink-soft">
              <span className="font-medium text-ink">{CATEGORY_META[item.category].name}</span> · {item.howTo}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

/* ------------------------------ Écran ------------------------------ */

export function CarnetScreen() {
  const { band } = useAgeUi();
  const byAge = useByAge();
  const stamps = useStoredStamps();
  const upcoming = useUpcomingStamps();
  const fresh = useStampBook((s) => s.fresh);
  const dismissFresh = useStampBook((s) => s.dismissFresh);
  const zoom = useStampZoom();

  // Les tampons nouveaux sont repérés « Nouveau » pendant cette visite, puis considérés comme vus :
  // la carte de Ma Base disparaît d'elle-même.
  const [newIds] = useState<ReadonlySet<string>>(() => new Set(fresh));
  useEffect(() => {
    dismissFresh();
  }, [dismissFresh]);

  const lead = byAge({
    explorateur: 'Chaque tampon te rappelle ce que tu as fait.',
    aventurier: 'Chaque tampon te rappelle une réussite.',
    pilote: 'Tes réussites sont classées par date.',
  });
  const says = byAge({
    explorateur: 'Touche un tampon pour le voir en grand.',
    aventurier: 'Touche un tampon pour te rappeler ce que tu as fait.',
  });

  return (
    <SectionShell title="Mon carnet de tampons" lead={stamps.length ? lead : 'Voici comment gagner ton premier tampon.'}>
      {band !== 'pilote' && stamps.length > 0 ? (
        <CompanionSays mood="fier" text={says} scene="moment">
          {says}
        </CompanionSays>
      ) : null}

      {stamps.length > 0 && <Counter stamps={stamps} />}

      {band === 'pilote' ? (
        <SoberList stamps={stamps} upcoming={upcoming} onOpen={zoom.show} />
      ) : (
        <BookPages stamps={stamps} upcoming={upcoming} newIds={newIds} onOpen={zoom.show} />
      )}

      <Rewards stampCount={stamps.length} />

      <StampSheet stamp={zoom.selected} open={zoom.open} onClose={zoom.close} />
    </SectionShell>
  );
}
