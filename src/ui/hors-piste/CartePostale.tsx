'use client';

/**
 * Carte postale de création : le souvenir d’un parcours de Studio (brief écrit par l’enfant,
 * esquisse choisie, outils de direction utilisés, loi du réel vérifiée). Un timbre aux couleurs
 * de son univers, un éventuel croquis, et la signature de l’enfant.
 */

import { motion } from 'framer-motion';
import type { StudioCreationPostcard } from '@/engines/daily-life/studio-director';
import { STUDIO_WORKSHOPS_CATALOG } from '@/engines/daily-life/studio-director';
import { useProfileStore, useParentLabel } from '@/stores/useProfileStore';
import { cn } from '@/ui/cn';
import { useMotionTokens } from '@/ui/hooks';
import { Chip, ReadAloudButton } from '@/ui/kit';
import { de } from '@/ui/text';
import { useUnivers, type ResolvedUnivers } from '@/ui/univers';
import { CroquisVue } from './Croquis';
import { atelierParId, nomLoiSimple } from './donnees-studio';
import { EtudeEsquisse } from './EtudeEsquisse';
import { contenuCarte, lectureCarte } from './contenu-carte';
import { EmblemeUnivers } from './Scenes';
import { useTexte } from './ui';
import { CachetPoste } from '@/ui/illustrations/atelier';

/** Le liseré « par avion » des vieilles cartes postales : des biais alternés, aux couleurs de l'application (jetons, jamais en dur). */
const LISERE_PAR_AVION =
  'repeating-linear-gradient(135deg, var(--c-buoy) 0 10px, transparent 10px 16px, var(--c-cap) 16px 26px, transparent 26px 32px)';

const UNIVERS_CONNUS: readonly string[] = ['traversee', 'falaise', 'orbite', 'circuit', 'horizon'];

/**
 * L'univers du timbre : celui du jour où la carte a été postée (K7, C-16), sinon, pour une carte postée avant ce champ, l'univers du moment
 * (`actuel`). Une valeur inconnue d'une autre version est écartée.
 */
export function universDeLaCarte(carte: Pick<StudioCreationPostcard, 'universId'>, actuel: ResolvedUnivers): ResolvedUnivers {
  return carte.universId && UNIVERS_CONNUS.includes(carte.universId) ? carte.universId : actuel;
}

const ACTIONS: Record<string, string> = {
  KEEP_ELEMENT: 'Idée gardée',
  REJECT_CLICHE: 'Cliché jeté',
  PUSH_CURSOR_EXTREME: 'Idée poussée à fond',
};

export function CartePostale({
  carte,
  croquis,
  anime,
  className,
}: {
  carte: StudioCreationPostcard;
  croquis?: string[];
  anime?: boolean;
  className?: string;
}) {
  const t = useTexte();
  const childName = useProfileStore((s) => s.childName);
  const parent = useParentLabel();
  const univers = useUnivers();
  const { base, calm } = useMotionTokens();
  const atelier = STUDIO_WORKSHOPS_CATALOG.find((w) => w.id === carte.workshopId);
  const meta = atelierParId(carte.workshopId);
  const esquisse = atelier?.sketches.find((s) => s.sketchId === carte.selectedSketchId);
  const { titre, projet, cliche, choix, relue, adaptation } = contenuCarte(carte);
  const titreEsquisse = titre || (esquisse ? t(esquisse.title.replace(/^Esquisse [AB]\s*—\s*/u, '')) : t(carte.workshopTitleFr));
  const date = new Date(carte.createdAtIso);
  const dateLisible = Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

  return (
    <motion.article
      aria-label={`Carte postale : ${titreEsquisse}`}
      initial={anime && !calm ? { opacity: 0, y: 18, rotate: -2 } : false}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={{ duration: base * 1.6, type: 'spring', stiffness: 160, damping: 18 }}
      style={{ backgroundImage: "url('/illustrations/gouache-v1/papier.webp')", backgroundBlendMode: 'soft-light', backgroundSize: '28rem 28rem' }}
      className={cn(
        'relative grid grid-cols-1 gap-5 overflow-hidden rounded-card border-2 border-wax/50 bg-wax-soft p-5 shadow-soft sm:grid-cols-[1fr_11rem]',
        className
      )}
    >
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5" style={{ backgroundImage: LISERE_PAR_AVION }} />
      <div className="min-w-0 space-y-3 pt-1">
        <p className="text-[0.75rem] font-semibold uppercase tracking-[0.16em] text-ink-soft">
          Carte postale · {meta?.titre ?? 'Studio'}
        </p>
        <h2 className="break-words text-[1.35rem] leading-tight text-ink">{titreEsquisse}</h2>
        <p className="reading whitespace-pre-wrap break-words text-[1rem] leading-relaxed text-ink">{projet}</p>
        {choix.length > 0 ? (
          <div className="space-y-1">
            <p className="text-[0.82rem] font-semibold uppercase tracking-wide text-ink-soft">{relue ? 'Les détails de ma création' : 'Mes choix'}</p>
            <ul className="list-disc space-y-0.5 pl-5 text-[0.95rem] text-ink">
              {choix.map((decision) => (
                <li key={decision} className="whitespace-pre-wrap break-words">{relue ? decision : t(decision)}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {adaptation && <p className="whitespace-pre-wrap break-words text-ink"><strong>Mon changement</strong> · {adaptation}</p>}
        <ReadAloudButton text={lectureCarte(titreEsquisse, projet, choix, adaptation, relue)} about="ma création" />
        <div className="flex flex-wrap gap-2">
          {carte.appliedDirectionActions.map((action) => (
            <Chip key={action} tone="plain" wrap className="bg-raised/70">
              {action === 'REJECT_CLICHE' && cliche ? `Cliché jeté : ${cliche}` : (ACTIONS[action] ?? action)}
            </Chip>
          ))}
          <Chip tone="kelp" wrap>
            Ce que j’ai testé · {t(nomLoiSimple(carte.physicalLawValidated))}
          </Chip>
        </div>
        <p className="text-[0.88rem] text-ink-soft">
          De la part <strong className="text-ink">{de(childName)}</strong> · pour {parent}
          {dateLisible ? ` · ${dateLisible}` : ''}
        </p>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-col sm:items-end">
        {/* Le timbre dessine lui-même son bord denté ; le cachet de la poste le chevauche (registre C, D2). */}
        <div className="relative size-[4.75rem] shrink-0 rotate-3" aria-hidden="true">
          <EmblemeUnivers univers={universDeLaCarte(carte, univers.id)} />
          <CachetPoste className="absolute -bottom-4 -left-9 w-[4.5rem] -rotate-12" />
        </div>
        {croquis && croquis.length > 0 ? (
          <div className="w-full max-w-[11rem] -rotate-2">
            <CroquisVue traits={croquis} />
          </div>
        ) : null}
        {esquisse ? (
          <EtudeEsquisse atelier={carte.workshopId} variante={esquisse.sketchId} poussee={carte.appliedDirectionActions.includes('PUSH_CURSOR_EXTREME')} className="w-1/2 max-w-[11rem] -rotate-2 sm:w-full" />
        ) : null}
      </div>
    </motion.article>
  );
}
