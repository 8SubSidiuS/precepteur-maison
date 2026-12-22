'use client';

/**
 * « Le bureau du détective » : la carte des dossiers (jamais plus de `maxChoices` à la fois,
 * pagination douce), avec le tampon « Résolu » sur chaque dossier terminé.
 */

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { isComfortNeedEnabled } from '@/engines/telemetry-n1/universal-vector-6d';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import type { AgeBand } from '@/stores/useProfileStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useMotionTokens, useUiSound } from '@/ui/hooks';
import { ButtonLink, Chip, CompanionSays, Kbd, Meter, PageHeader, Segmented, Stamp } from '@/ui/kit';
import { dossiersPourAge, type DossierMeta } from './donnees';
import { EnqueteSources } from './EnqueteSources';
import { DossierArt } from './Illustrations';
import { reprendrePhares } from './dossiers/enquetes-medias';
import { reprendreRobot } from './dossiers/enquetes-robot';
import { aUnBrouillonFabrique, mancheDepart, reprendreBluff, reprendreEstimation, reprendreFlatterie, reprendreTriMachine, useHorsPiste } from './progression';
import { Pagination, useMiseEnPageCartes, useTouchesChiffres } from './ui';

function rememberDossier(id: string) {
  window.history.replaceState(null, '', `#dossier-${id}`);
}

function actionDeReprise(dossier: DossierMeta, etat: ReturnType<typeof useHorsPiste.getState>, band: AgeBand): string | null {
  const manche = mancheDepart(etat.manches, dossier.id, dossier.manches);
  if (dossier.id === 'phares') {
    const enquete = reprendrePhares(etat.brouillonPhares, manche);
    if (enquete?.miseAJour) return 'Reprendre la réponse de l’école';
    if (enquete) return `Reprendre au signal ${enquete.signal + 1} sur 3`;
  }
  if (dossier.id === 'bluff' && reprendreBluff(etat.brouillonBluff, manche))
    return `Reprendre le texte ${manche + 1}`;
  if (dossier.id === 'nez' && reprendreEstimation(etat.brouillonEstimation, manche, band === 'explorateur' ? 'explorateur' : 'avance'))
    return `Reprendre l’estimation ${manche + 1}`;
  if (dossier.id === 'flatterie' && reprendreFlatterie(etat.brouillonFlatterie, manche))
    return `Reprendre l’enquête ${manche + 1}`;
  if (dossier.id === 'robot' && reprendreRobot(etat.brouillonRobot, manche))
    return `Reprendre l’enquête ${manche + 1}`;
  if (dossier.id === 'magicien' && aUnBrouillonFabrique(etat.brouillonFabrique, manche)) return `Reprendre la publication ${manche + 1}`;
  if (dossier.id === 'machine') {
    const tri = reprendreTriMachine(etat.brouillonMachine, manche);
    if (tri.rangees.length || tri.erreurTri) return `Reprendre la manche ${manche + 1}`;
  }
  return manche > 0 ? `Reprendre · ${manche} sur ${dossier.manches}` : null;
}

function CarteDossier({ dossier, numero }: { dossier: DossierMeta; numero: number }) {
  const byAge = useByAge();
  const mise = useMiseEnPageCartes();
  const { band } = useAgeUi();
  const play = useUiSound();
  const { base, calm } = useMotionTokens();
  const resolu = useHorsPiste((s) => Boolean(s.resolus[dossier.id]));
  const manche = useHorsPiste((s) => mancheDepart(s.manches, dossier.id, dossier.manches));
  const reprise = useHorsPiste((s) => actionDeReprise(dossier, s, band));
  const action = reprise ?? (resolu ? 'Rejouer' : `${dossier.manches} manche${dossier.manches > 1 ? 's' : ''}`);

  return (
    <motion.li
      initial={calm ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: base, delay: calm ? 0 : numero * 0.04 }}
    >
      <Link
        id={`dossier-${dossier.id}`}
        href={`/hors-piste/detective/${dossier.id}`}
        onNavigate={() => rememberDossier(dossier.id)}
        onClick={() => play('tap')}
        className={cn(
          'group relative flex h-full gap-3 rounded-card border-2 bg-raised p-3 shadow-soft transition-all',
          mise.carte,
          'hover:-translate-y-1 hover:border-accent hover:shadow-lift',
          resolu ? 'border-kelp/40' : 'border-line'
        )}
      >
        <div className={cn('relative', mise.art)}>
          <DossierArt id={dossier.id} teinte={dossier.teinte} className="rounded-[18px] transition-transform duration-300 group-hover:scale-[1.02]" />
          {resolu ? (
            <div className="pointer-events-none absolute right-2 top-2">
              <Stamp label="Résolu" tone="kelp" animate={false} className="bg-raised/90 px-3 py-1" />
            </div>
          ) : null}
        </div>
        <div className="flex flex-1 flex-col gap-1.5 px-1.5 pb-1.5">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-[1.15rem] leading-tight text-ink">{dossier.titre}</h2>
            <span aria-hidden="true" className="hidden sm:block">
              <Kbd>{numero}</Kbd>
            </span>
          </div>
          <p className="reading text-[0.92rem] leading-snug text-ink-soft">
            {byAge({ explorateur: dossier.accroche.explorateur, aventurier: dossier.accroche.aventurier, pilote: dossier.accroche.pilote })}
          </p>
          <div className="mt-auto flex items-center gap-2 pt-1.5">
            {Array.from({ length: dossier.manches }, (_, i) => (
              <span
                key={i}
                aria-hidden="true"
                className={cn('size-2.5 rounded-full', (resolu && !reprise) || i < manche ? 'bg-kelp' : 'bg-line')}
              />
            ))}
            <span className="text-[0.8rem] font-medium text-ink-faint">
              {action}
            </span>
          </div>
        </div>
      </Link>
    </motion.li>
  );
}

export function BureauDetective() {
  const router = useRouter();
  const byAge = useByAge();
  const { band, maxChoices } = useAgeUi();
  const resolus = useHorsPiste((s) => s.resolus);
  const enqueteSources = usePrecepteurStore(({ multiProfileToolkit: toolkit }) =>
    isComfortNeedEnabled(toolkit, 'DEFIS_ACCELERES')
    && !toolkit.pendingConfirmation.includes('DEFIS_ACCELERES')
  );
  const mise = useMiseEnPageCartes();
  const dossiers = dossiersPourAge(band);
  const enCours = useHorsPiste((s) => dossiers.findIndex(dossier => actionDeReprise(dossier, s, band) !== null));
  const premier = enCours >= 0 ? enCours : Math.max(0, dossiers.findIndex((d) => !resolus[d.id]));
  const [selection, setSelection] = useState<{ id: string; focus: boolean } | null>(null);
  const selectedIndex = dossiers.findIndex(d => d.id === selection?.id);
  const page = Math.floor((selectedIndex < 0 ? premier : selectedIndex) / maxChoices);
  const visible = dossiers.slice(page * maxChoices, (page + 1) * maxChoices);
  const pageCount = Math.ceil(dossiers.length / maxChoices);

  useEffect(() => {
    function restore() {
      const hash = window.location.hash;
      setSelection(hash.startsWith('#dossier-') ? { id: hash.slice('#dossier-'.length), focus: true } : null);
    }
    restore();
    window.addEventListener('hashchange', restore);
    window.addEventListener('popstate', restore);
    return () => {
      window.removeEventListener('hashchange', restore);
      window.removeEventListener('popstate', restore);
    };
  }, []);
  useEffect(() => {
    if (!selection?.focus || selectedIndex < 0) return;
    const frame = requestAnimationFrame(() => {
      const card = document.getElementById(`dossier-${selection.id}`);
      card?.focus({ preventScroll: true });
      card?.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [selection, selectedIndex]);
  function selectPage(index: number, focus: boolean) {
    const id = dossiers[index * maxChoices].id;
    rememberDossier(id);
    setSelection({ id, focus });
  }

  const nbResolus = dossiers.filter((d) => resolus[d.id]).length;
  const tout = nbResolus === dossiers.length;

  useTouchesChiffres(visible.length, i => {
    rememberDossier(visible[i].id);
    router.push(`/hors-piste/detective/${visible[i].id}`);
  });

  const bilan = byAge({
    explorateur: 'Tu as résolu tous les dossiers ! Tu peux les rejouer.',
    aventurier: 'Tous les dossiers sont résolus. Tu peux les rejouer quand tu veux.',
    pilote: 'Tous les dossiers sont résolus. Rejoue celui de ton choix.',
  });

  return (
    <div className="space-y-6">
      <div>
        <ButtonLink href="/hors-piste#activite-detective" variant="ghost" size="sm" icon={<ChevronLeft />} className="-ml-2">
          Loisirs
        </ButtonLink>
      </div>
      <PageHeader
        title="Le bureau du détective"
        lead={byAge({
          explorateur: 'Des enquêtes pour devenir un super détective.',
          aventurier: 'Choisis une enquête. Cherche les indices, sans note.',
          pilote: 'Entraîne ton esprit critique. Ici, rien n’est noté.',
        })}
        action={
          <div className="flex flex-wrap items-center gap-3">
            <Chip tone={tout ? 'kelp' : 'plain'} wrap>
              {nbResolus} résolu{nbResolus > 1 ? 's' : ''} sur {dossiers.length}
            </Chip>
            <Meter value={nbResolus} max={dossiers.length} tone="kelp" label="Dossiers résolus" className="w-28" />
          </div>
        }
      />
      {tout && <CompanionSays mood="fier" text={bilan} scene="ambient">{bilan}</CompanionSays>}

      {pageCount > 1 && (
        <Segmented
          label="Dossiers à afficher"
          value={page}
          options={Array.from({ length: pageCount }, (_, index) => {
            const debut = index * maxChoices + 1;
            const fin = Math.min((index + 1) * maxChoices, dossiers.length);
            return { value: index, label: debut === fin ? `Dossier ${fin}` : `Dossiers ${debut} à ${fin}` };
          })}
          onChange={index => selectPage(index, false)}
        />
      )}
      <ul className={cn('grid grid-cols-1 gap-4', mise.grille)} aria-label="Les dossiers">
        {visible.map((dossier, i) => (
          <CarteDossier key={dossier.id} dossier={dossier} numero={i + 1} />
        ))}
      </ul>
      <Pagination page={page} pages={pageCount} libelle="Autres dossiers"
        onPrecedente={() => selectPage(page - 1, true)} onSuivante={() => selectPage(page + 1, true)} />
      {enqueteSources && <EnqueteSources />}
    </div>
  );
}
