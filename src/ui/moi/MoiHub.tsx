'use client';

import { ReminderLink } from '@/ui/rappels/Child';

/**
 * « Mon espace » : l'accueil des sections. Chaque carte montre un résumé vivant (pas un menu muet).
 * Nombre de grandes cartes selon l'âge ; le reste passe en lignes discrètes.
 */

import Link from 'next/link';
import { useReturnToCard } from '@/ui/hooks';
import { ChevronRight } from 'lucide-react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi } from '@/ui/age';
import { parureLabel, useNomParure } from '@/ui/bienvenue/useParure';
import { themeLabel } from '@/ui/bienvenue/ThemePicker';
import { cn } from '@/ui/cn';
import { CompanionSays, PageHeader } from '@/ui/kit';
import { useFinishedMissionCount } from '@/ui/missions';
import { knownStamps } from '@/ui/carnet/stamps';
import { useStampBook } from '@/ui/carnet/useStampBook';
import { useUnivers } from '@/ui/univers';
import { earnedVictories } from './exploits';
import { VignetteMoi } from './Illustrations';
import { HUB_ORDER, SECTIONS, type SectionId } from './sections';
import { useCartablePdfs } from './useCartablePdfs';

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Le résumé de chaque carte, calculé à partir de l'état réel. */
function useSummaries(): Record<SectionId, string> {
  const passions = usePrecepteurStore((s) => s.passions);
  const nodes = usePrecepteurStore((s) => s.knowledgeGraphNodes);
  const cartable = usePrecepteurStore((s) => s.cartableFiles);
  const pdfs = useCartablePdfs();
  const companion = useProfileStore((s) => s.companion);
  const colorMode = useProfileStore((s) => s.colorMode);
  const textScale = useProfileStore((s) => s.textScale);
  const univers = useUnivers();
  const parure = useNomParure();
  const stampCount = useStampBook((s) => knownStamps(s.stamps).length);

  const done = useFinishedMissionCount();
  const victories = earnedVictories(nodes).length;
  // Un compte à zéro ne s'écrit pas (« 0 passion », « 0 victoire · 0 mission bouclée ») : il dit ce qui reste à venir, sans pression.
  const exploits = [
    ...(victories ? [plural(victories, 'victoire', 'victoires')] : []),
    ...(done ? [plural(done, 'devoir terminé', 'devoirs terminés')] : []),
  ];
  return {
    passions: `${passions.length ? plural(passions.length, 'passion', 'passions') : 'À choisir'} · univers ${univers.name}`,
    compagnon: companion.visible ? `${companion.name} · ${parureLabel(parure, companion.accent)}` : 'Masqué, comme tu préfères',
    confort: `Fond ${themeLabel(colorMode)} · texte ${textScale === 1 ? 'normal' : textScale === 1.12 ? 'grand' : 'très grand'}`,
    exploits: exploits.length ? exploits.join(' · ') : 'Ma semaine et mes réussites',
    carnet: stampCount === 0 ? 'Comment gagner un tampon ?' : plural(stampCount, 'tampon', 'tampons'),
    cartable: pdfs.loading ? 'Ouverture du cartable…' : pdfs.error ? 'Ton cartable ne s’est pas ouvert' : pdfs.files.length + cartable.length === 0 ? 'Vide pour l’instant' : [
      ...(pdfs.files.length ? [plural(pdfs.files.length, 'PDF conservé', 'PDF conservés')] : []),
      ...(cartable.length ? [plural(cartable.length, 'titre sans PDF', 'titres sans PDF')] : []),
    ].join(' · '),
    parents: 'Tes parents peuvent suivre tes progrès',
  };
}

export function MoiHub() {
  const { band } = useAgeUi();
  const summaries = useSummaries();
  const { big, more } = HUB_ORDER[band];
  const dense = band === 'pilote';
  useReturnToCard('rubrique-');

  return (
    <div className="self-hub space-y-6">
      <PageHeader title="Mon espace" />
      <CompanionSays mood="calme" text="Que veux-tu changer ou retrouver ?">
        Que veux-tu changer ou retrouver ?
      </CompanionSays>
      <ReminderLink />

      <ul
        className={cn(
          // Une seule colonne qui peut rétrécir (`minmax(0, 1fr)`) : sans elle, la colonne implicite prend la largeur du mot le plus
          // long d'une carte (« compagnon » à 130 % de texte) et élargit toute la page à 320 px.
          'grid grid-cols-1 gap-4 sm:grid-cols-2',
          dense && 'lg:grid-cols-3'
        )}
      >
        {big.map((id) => {
          const section = SECTIONS[id];
          return (
            <li key={id}>
              <Link
                id={`rubrique-${id}`}
                data-page-stop={section.title}
                href={section.href}
                className={cn(
                  // Si l'icône et le titre ne tiennent pas côte à côte (320 px, texte à 130 %), le titre passe sous l'icône.
                  'press-surface group flex h-full flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-line/60 bg-raised shadow-soft transition-[transform,border-color] duration-150 hover:-translate-y-0.5 hover:border-accent',
                  dense ? 'p-3.5' : 'p-5'
                )}
              >
                <VignetteMoi rubrique={id}>{section.icon}</VignetteMoi>
                {/* La flèche suit le titre : à 375 px, posée à côté de lui dans la carte, elle passait seule sur une ligne sous l'image. */}
                <span data-titre-carte="" className="flex min-w-0 flex-1 basis-[9rem] items-center gap-2">
                  <span className="min-w-0 flex-1 break-words">
                    <span className={cn('block font-display text-ink', dense ? 'text-[1.05rem]' : 'text-[1.3rem]')}>
                      {section.title}
                    </span>
                    <span className="mt-0.5 block text-[0.9rem] text-ink-soft">{summaries[id]}</span>
                  </span>
                  <ChevronRight className="hidden size-5 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5 min-[340px]:block" aria-hidden="true" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <section aria-labelledby="et-aussi" className="space-y-2">
        <h2 id="et-aussi" className="text-[0.78rem] font-semibold uppercase tracking-[0.14em] text-ink-faint">
          Et aussi
        </h2>
        <ul className="divide-y divide-line/60 overflow-hidden rounded-card border border-line/60 bg-surface">
          {more.map((id) => {
            const section = SECTIONS[id];
            return (
              <li key={id}>
                <Link
                  id={`rubrique-${id}`}
                  data-page-stop={section.title}
                  href={section.href}
                  className="press-surface tap flex items-center gap-3 px-4 py-3 transition-colors hover:bg-ink/5"
                >
                  <VignetteMoi rubrique={id}>{section.icon}</VignetteMoi>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink">{section.title}</span>
                    <span className="block text-[0.85rem] text-ink-soft">{summaries[id]}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-ink-faint" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
          <li>
            <Link
              id="rubrique-projets"
              data-page-stop="Mes projets et créations"
              href="/moi/projets"
              className="press-surface tap flex items-center gap-3 px-4 py-3 transition-colors hover:bg-ink/5"
            >
              <VignetteMoi rubrique="projets" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-ink">Mes projets et créations</span>
                <span className="block text-[0.85rem] text-ink-soft">
                  Tes programmes et les explications à partager en famille
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-ink-faint" aria-hidden="true" />
            </Link>
          </li>
        </ul>
      </section>
    </div>
  );
}
