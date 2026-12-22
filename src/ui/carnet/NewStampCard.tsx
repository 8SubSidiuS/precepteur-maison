'use client';

/**
 * La petite carte de Ma Base : « Nouveau tampon dans ton carnet ». L'enfant la découvre à son retour,
 * jamais pendant le travail. Elle se ferme d'un clic (ou d'elle-même quand le carnet est ouvert) et
 * ne revient pas. Quand le carnet s'ouvre avec des tampons déjà gagnés, une seule carte d'accueil
 * les annonce, au lieu d'une pluie de nouveautés.
 */

import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useMemo } from 'react';
import { useNomParure } from '@/ui/bienvenue/useParure';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { useMotionTokens } from '@/ui/hooks';
import { ButtonLink, Card, IconButton, ReadAloudButton } from '@/ui/kit';
import { useUnivers } from '@/ui/univers';
import { milestoneCopy, relevantMilestones } from './milestones';
import { StampArt } from './StampArt';
import { diversifyStamps, knownStamps, sortStamps, stampCaption, stampNiveau, stampRotation, stampUnivers } from './stamps';
import { useStampBook } from './useStampBook';

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export function NewStampCard() {
  const fresh = useStampBook((s) => s.fresh);
  const welcome = useStampBook((s) => s.welcome);
  const stamps = useStampBook((s) => s.stamps);
  const milestonesNew = useStampBook((s) => s.milestonesNew);
  const milestonesSeen = useStampBook((s) => s.milestonesSeen);
  const dismissFresh = useStampBook((s) => s.dismissFresh);
  const companion = useProfileStore((s) => s.companion);
  const univers = useUnivers();
  const byAge = useByAge();
  const { band } = useAgeUi();
  const parure = useNomParure();
  const motionTokens = useMotionTokens();

  const visible = fresh.length > 0 || welcome;
  const total = knownStamps(stamps).length;

  // Un extra vient de s'ouvrir (ou l'était déjà à l'ouverture du carnet) : on le dit en une ligne, avec un lien direct.
  const relevant = relevantMilestones({ parure, companionVisible: companion.visible });
  const announced = (welcome ? milestonesSeen : milestonesNew).filter((kind) => relevant.some((m) => m.kind === kind));
  const single = announced.length === 1 ? milestoneCopy(announced[0], companion.name, band, parure).title : null;
  const extraBody =
    announced.length === 0
      ? null
      : single
        ? `Tu peux choisir ${single.charAt(0).toLowerCase()}${single.slice(1)}.`
        : 'Il y a des nouveautés dans « Mes décorations ».';
  const extra = extraBody !== null;

  // Les tampons à montrer : les nouveaux (3 au plus) ; pour la carte d'accueil, des plus récents, de catégories différentes (A-12 : trois
  // fois le même tampon n'apprend rien de ce que le carnet contient).
  const shown = useMemo(
    () =>
      welcome
        ? diversifyStamps(sortStamps(knownStamps(stamps)), 3)
        : knownStamps(Object.fromEntries(fresh.map((id) => [id, stamps[id]] as const).filter(([, stamp]) => Boolean(stamp)))).slice(-3),
    [welcome, fresh, stamps]
  );

  // Carnet tout juste ouvert : une carte d'accueil. Si un tampon est arrivé depuis, c'est lui qui fait le titre.
  const earlier = Math.max(0, total - fresh.length);
  const fixedTitle =
    fresh.length === 1
      ? 'Nouveau tampon dans ton carnet'
      : byAge({
          explorateur: 'Ton carnet de tampons est ouvert !',
          aventurier: 'Ton carnet de tampons est ouvert',
          pilote: 'Carnet de tampons ouvert',
        });
  const title = fresh.length > 1 ? `${fresh.length} nouveaux tampons dans ton carnet` : fixedTitle;
  const welcomeBody = !welcome || !earlier
    ? null
    : fresh.length === 0
      ? `Tu as déjà ${plural(earlier, 'tampon', 'tampons')} pour ${earlier > 1 ? 'tes réussites' : 'ta réussite'} d’avant.`
      : `Ton carnet contient aussi ${plural(earlier, 'tampon', 'tampons')} de tes activités précédentes.`;
  const body = [welcomeBody, extraBody].filter(Boolean).join(' ') || null;

  // Énoncé audio (6-8 ans) : sans les nombres ni le titre d'un palier, propres à l'enfant et jamais enregistrés. Le texte
  // affiché ne change pas ; l'énoncé garde les mêmes idées en phrases fixes, lues par la voix enregistrée.
  const speechTitle = fresh.length > 1 ? 'Nouveaux tampons dans ton carnet' : fixedTitle;
  const speechSentences = [
    speechTitle,
    welcome ? (fresh.length === 0 ? 'Tes réussites d’avant y sont déjà.' : 'Ton carnet vient de s’ouvrir.') : null,
    announced.length === 0 ? null : announced.length === 1 ? 'Il y a une nouveauté dans « Mes décorations ».' : 'Il y a des nouveautés dans « Mes décorations ».',
  ];
  const speech = speechSentences
    .filter((sentence): sentence is string => sentence !== null)
    .map((sentence) => (/[.!?…]$/.test(sentence) ? sentence : `${sentence}.`))
    .join(' ');

  const size = band === 'explorateur' ? 72 : band === 'pilote' ? 44 : 60;

  return (
    <AnimatePresence initial={false}>
      {visible ? (
        <motion.section
          key="nouveau-tampon"
          aria-label="Carnet de tampons"
          initial={{ opacity: 0, y: motionTokens.calm ? 0 : -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: motionTokens.calm ? 0 : -6 }}
          transition={{ duration: motionTokens.base }}
        >
          <Card tone="plain" className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3">
            {shown.length > 0 ? (
              <ul className="flex shrink-0 items-center" aria-hidden="true">
                {shown.map((stamp, i) => (
                  <li key={stamp.id} className={i > 0 ? '-ml-2' : undefined}>
                    <StampArt
                      category={stamp.category}
                      univers={stampUnivers(stamp, univers.id)}
                      niveau={stampNiveau(stamp)}
                      caption={stampCaption(stamp)}
                      rotate={stampRotation(stamp.id, band === 'explorateur' ? 4 : 7)}
                      size={size}
                      animate={!welcome}
                      fresh={!welcome}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="min-w-0 flex-1 basis-48">
              <p role="status" className="font-display text-[1.1rem] text-ink">
                {title}
              </p>
              {body ? <p className="text-[0.88rem] text-ink-soft">{body}</p> : null}
            </div>
            <div className="flex items-center gap-1">
              {band === 'explorateur' ? <ReadAloudButton text={speech} compact /> : null}
              <ButtonLink href={extra ? '/moi/carnet#mes-paliers' : '/moi/carnet'} variant="soft" size="sm">
                {extra ? 'Décorer' : 'Voir mon carnet'}
              </ButtonLink>
              <IconButton label="Fermer cette carte" icon={<X />} onClick={dismissFresh} />
            </div>
          </Card>
        </motion.section>
      ) : null}
    </AnimatePresence>
  );
}
