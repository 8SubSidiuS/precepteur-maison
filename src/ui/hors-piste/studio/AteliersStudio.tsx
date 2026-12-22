'use client';

/** « Le Studio d’idées » : les ateliers en grandes cartes, le double tamis et le carnet. */

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Boxes, ChevronLeft, CircuitBoard, Code2, FolderOpen, Gem, NotebookPen, Shell } from 'lucide-react';
import { motion } from 'framer-motion';
import { STUDIO_WORKSHOPS_CATALOG } from '@/engines/daily-life/studio-director';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useMotionTokens, useReturnToCard, useUiSound } from '@/ui/hooks';
import { ButtonLink, Chip, Kbd, PageHeader } from '@/ui/kit';
import { useUnivers } from '@/ui/univers';
import { ateliersPourAge, type AtelierMeta } from '../donnees-studio';
import { AtelierArt } from '../Illustrations';
import { useHorsPiste } from '../progression';
import { useMiseEnPageCartes, useTouchesChiffres } from '../ui';
import { VignetteCarnet } from '../vignettes-hub';
import { brouillonSain, brouillonVide, ETAPES_STUDIO, etincelleDe } from './etat';

const projets = [
  { slug: 'piko', titre: 'L’île de Piko', texte: 'Invente les réactions de Piko, un petit axolotl, et relève ses défis sur l’IA.', icon: Shell },
  { slug: 'coder', titre: 'Atelier Codex', texte: 'Écris du code et regarde ce qu’il fait.', icon: Code2 },
  { slug: 'projets', titre: 'Carnet de curiosités', texte: 'Transforme une question ou un dessin en projet.', icon: NotebookPen },
  { slug: 'programmer', titre: 'Programmer avec des blocs', texte: 'Guide Cap jusqu’au quai en évitant les rochers.', icon: Code2 },
  { slug: 'donnees', titre: 'Trier des colis', texte: 'Apprends à une machine à choisir le bon quai.', icon: Boxes },
  { slug: 'microbit', titre: 'Les lumières de micro:bit', texte: 'Dessine avec 25 lumières. Tu peux tout essayer à l’écran.', icon: CircuitBoard },
] as const;
const raccourci = 'tap flex min-w-0 items-center justify-center gap-2 rounded-btn border border-line bg-raised px-2 py-2 text-center text-[.9rem] font-semibold leading-tight text-ink hover:border-accent max-sm:flex-col sm:px-3';

function CarteAtelier({ meta, numero, estSonUnivers, reprise }: { meta: AtelierMeta; numero: number; estSonUnivers: boolean; reprise: number | null }) {
  const mise = useMiseEnPageCartes();
  const play = useUiSound();
  const { base, calm } = useMotionTokens();
  return (
    <motion.li
      initial={calm ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: base, delay: calm ? 0 : numero * 0.05 }}
    >
      <Link
        id={`studio-atelier-${meta.slug}`} href={`/hors-piste/studio/${meta.slug}`}
        onClick={() => play('tap')}
        className={cn('group flex h-full gap-3 rounded-card border-2 border-line bg-raised p-3 shadow-soft transition-all hover:-translate-y-1 hover:border-accent hover:shadow-lift max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_3.5rem] max-sm:gap-y-2', mise.carte)}
      >
        <div className={cn(mise.art, 'max-sm:col-start-2 max-sm:row-start-1 max-sm:self-center')}>
          <AtelierArt id={meta.id} teinte={meta.teinte} className="rounded-[18px] transition-transform duration-300 group-hover:scale-[1.02]" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2 px-1.5 pb-1.5 max-sm:contents">
          <div className="flex items-start justify-between gap-2 max-sm:col-start-1 max-sm:row-start-1 max-sm:self-center">
            <h2 className="text-[1.2rem] leading-tight text-ink">{meta.titre}</h2>
            <span aria-hidden="true" className="hidden sm:block">
              <Kbd>{numero}</Kbd>
            </span>
          </div>
          {(reprise !== null || estSonUnivers) && <div className="flex flex-wrap gap-2 max-sm:col-span-2">
            {reprise !== null && <Chip tone="wax" wrap>Reprendre · {ETAPES_STUDIO[reprise]}</Chip>}
            {estSonUnivers && <Chip tone="accent" wrap>Ton univers</Chip>}
          </div>}
          <p className="reading text-[0.93rem] leading-snug text-ink-soft max-sm:col-span-2">{meta.description}</p>
        </div>
      </Link>
    </motion.li>
  );
}

export function AteliersStudio() {
  const router = useRouter();
  const byAge = useByAge();
  const { band, maxChoices } = useAgeUi();
  const univers = useUnivers();
  const mise = useMiseEnPageCartes();
  const nbCartes = usePrecepteurStore((s) => s.studioPostcards.length);
  const nbPepites = usePrecepteurStore((s) => s.divergentNuggetsArchive.length);
  const brouillons = useHorsPiste(s => s.brouillons);
  const passions = usePrecepteurStore(s => s.passions);
  useReturnToCard('studio-');
  const ateliers = ateliersPourAge(band, univers.id).map(meta => {
    const draft = brouillonSain(brouillons[meta.id]);
    const preset = STUDIO_WORKSHOPS_CATALOG.find(item => item.id === meta.id);
    if (!preset || brouillonVide(draft)) return { meta, reprise: null };
    return { meta, reprise: etincelleDe(draft, preset, passions) ? draft.etape : 0 };
  }).sort((a, b) => Number(b.reprise !== null) - Number(a.reprise !== null)).slice(0, maxChoices);

  useTouchesChiffres(ateliers.length, i => router.push(`/hors-piste/studio/${ateliers[i].meta.slug}`));

  return (
    <div className="space-y-5 sm:space-y-7">
      <ButtonLink href="/hors-piste#activite-studio" variant="ghost" size="sm" icon={<ChevronLeft />} className="-ml-2">
        Loisirs
      </ButtonLink>
      <PageHeader title="Le Studio d’idées" lead={byAge({
        explorateur: 'Choisis un atelier et invente ta carte postale.',
        aventurier: 'Choisis ce que tu veux créer.',
        pilote: 'Crée une carte postale ou poursuis un projet.',
      })} />
      <nav aria-label="Dans le Studio" className="flex flex-wrap gap-x-4 gap-y-1">
        <a href="#studio-projets" className={raccourci}>Autres ateliers</a>
        <Link href="/moi/projets" className={raccourci}>
          <FolderOpen aria-hidden="true" className="size-5 text-accent" /> Mes projets
        </Link>
        <Link id="studio-carnet" href="/hors-piste/carnet?depuis=studio" className={raccourci}>
          <span aria-hidden="true" className="w-7 shrink-0"><VignetteCarnet px={28} /></span> Mes cartes postales{nbCartes > 0 && ` (${nbCartes})`}
        </Link>
      </nav>
      <ul className={cn('grid grid-cols-1 gap-4', mise.grille)} aria-label="Les ateliers">
        {ateliers.map(({ meta, reprise }, i) => (
          <CarteAtelier key={meta.id} meta={meta} numero={i + 1} reprise={reprise} estSonUnivers={meta.univers === univers.id && univers.id !== 'horizon'} />
        ))}
      </ul>

      <section aria-labelledby="studio-projets" className="space-y-3">
        <h2 id="studio-projets" tabIndex={-1} className="scroll-mt-2 text-2xl font-semibold text-ink">Autres ateliers</h2>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {projets.map(({ slug, titre, texte, icon: Icon }) => <li key={slug}>
            <Link data-page-stop={titre} id={`studio-projet-${slug}`} href={`/hors-piste/studio/${slug}`}
              className="group flex h-full items-start gap-3 rounded-card border border-line bg-surface p-4 hover:border-accent">
              <Icon aria-hidden="true" className="mt-1 size-5 shrink-0 text-accent" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink [overflow-wrap:anywhere]">{titre}</span>
                <span className="block text-sm leading-snug text-ink-soft">{texte}</span>
              </span>
              <ArrowRight aria-hidden="true" className="mt-1 size-4 shrink-0 text-ink-soft group-hover:text-accent" />
            </Link>
          </li>)}
        </ul>
      </section>
        {band !== 'explorateur' ? (
          <Link
            data-page-stop="Mon idée avec mes mots" id="studio-double-tamis" href="/hors-piste/studio/double-tamis"
            className="group flex items-center gap-4 rounded-card border-2 border-line bg-raised p-5 shadow-soft transition-all hover:-translate-y-0.5 hover:border-accent hover:shadow-lift"
          >
            <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-lilac-soft text-lilac" aria-hidden="true">
              <Gem className="size-7" />
            </span>
            <span className="min-w-0">
              <span className="block font-display text-[1.2rem] text-ink">Mon idée avec mes mots</span>
              <span className="block text-[0.92rem] text-ink-soft">
                Reformule une idée pour l’école.{nbPepites > 0 && ` Ton coffre contient ${nbPepites} pépite${nbPepites > 1 ? 's' : ''}.`}
              </span>
            </span>
          </Link>
        ) : null}
    </div>
  );
}
