'use client';

/**
 * Dossier « Sous le capot de l’IA » (ancien module D5 : humilité, émergence et symbiose).
 * Posture humble et curieuse : l’IA est étonnante ET différente de toi. Trois cartes, un capot à
 * ouvrir à chaque fois ; jamais de mépris (« perroquet stupide ») ni de soumission magique.
 */

import { motion } from 'framer-motion';
import { ArrowRight, Wrench } from 'lucide-react';
import { useState } from 'react';
import { UNDER_THE_HOOD_SYMBIOSIS_CARDS } from '@/engines/critical-ai/glitch-injector';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useByAge } from '@/ui/age';
import { useEnterKey } from '@/ui/bienvenue/keys';
import { useMotionTokens } from '@/ui/hooks';
import { Button, Card, CompanionSays, Eyebrow, Kbd, ReadAloudButton } from '@/ui/kit';
import { DossierShell, FinDossier, useManches } from '../DossierShell';
import { useHorsPiste } from '../progression';
import { sansGuillemets } from '../texte';
import { Devinette, DevinetteGardee } from './Devinette';
import { useTexte } from '../ui';

const TEXTES: Record<string, { titre: string; gauche: string; droite: string }> = {
  EMERGENCE_RECOGNITION: {
    titre: 'Comment l’IA devine (et se trompe)',
    gauche: '1. Ce que fait la machine',
    droite: '2. Ton réflexe pour vérifier',
  },
  NATURE_DIFFERENCES: {
    titre: 'Vérifier dans le monde réel',
    gauche: '1. Ce qu’un beau texte ne prouve pas',
    droite: '2. La preuve à chercher dans le réel',
  },
  SYMBIOTIC_POSTURE: {
    titre: 'Choisir ce que tu gardes en main',
    gauche: '1. Ce que tu peux confier à l’outil',
    droite: '2. Ce que tu gardes pour apprendre',
  },
};

export function SousLeCapot() {
  const { index, total, termine, avancer, rejouer } = useManches('capot', true);
  const resolu = useHorsPiste(s => Boolean(s.resolus.capot));
  const profil = useFamilyStore(s => s.activeProfileId);
  const byAge = useByAge();
  const t = useTexte();
  const { base, calm } = useMotionTokens();
  const [carteOuverte, setCarteOuverte] = useState<number | null>(null);
  const ouvert = carteOuverte === index;
  // Une validation reçue d’un autre onglet change aussi le capot à ouvrir.
  if (carteOuverte !== null && !ouvert) setCarteOuverte(null);

  const carte = UNDER_THE_HOOD_SYMBIOSIS_CARDS[Math.min(index, UNDER_THE_HOOD_SYMBIOSIS_CARDS.length - 1)];
  const libelles = TEXTES[carte.id] ?? { titre: t(carte.title), gauche: 'L’IA', droite: 'Toi' };

  const force = t(carte.aiStrengthAndLimit);
  const verification = t(carte.humanIrreplaceableStrength);
  const exemple = sansGuillemets(t(carte.concreteDialogueForChild));
  const devinette = carte.id === 'SYMBIOTIC_POSTURE';

  const suite = () => {
    setCarteOuverte(null);
    avancer();
  };

  // Entrée ouvre le capot, comme le bouton.
  useEnterKey(() => setCarteOuverte(index), !ouvert && !termine);

  if (termine) {
    return (
      <DossierShell id="capot" index={index} total={total} termine>
        <DevinetteGardee key={profil} />
        <FinDossier
          id="capot"
          phrase={byAge({
            explorateur: 'Une IA peut t’aider vite, mais elle peut se tromper. Vérifie avec une fiche ou un adulte.',
            aventurier: 'Une IA devine sa réponse à partir d’exemples. Vérifie avec une preuve, et fais toi-même ce que tu veux apprendre.',
            pilote: 'Comprends comment l’outil produit sa réponse, garde la main sur ton apprentissage et vérifie avec des preuves.',
          })}
          onRejouer={() => {
            rejouer();
            setCarteOuverte(null);
          }}
        />
      </DossierShell>
    );
  }

  const ligne = ouvert
    ? byAge({
        explorateur: 'Voici une idée pour utiliser une aide et vérifier.',
        aventurier: 'Voici une possibilité, une limite et une façon de vérifier.',
        pilote: 'Une possibilité, une limite et une vérification à adapter à la situation.',
      })
    : byAge({
        explorateur: 'Ouvrons le capot de l’IA. Qu’y a-t-il dedans ?',
        aventurier: 'Ouvrons le capot de l’IA pour voir comment ça marche vraiment, sans la sous-estimer.',
        pilote: 'Regardons sous le capot, sans mépris ni naïveté.',
      });

  return (
    <DossierShell id="capot" index={index} total={total} termine={false}>
      {resolu && !devinette && <DevinetteGardee key={profil} />}
      <CompanionSays mood="curieux" text={ligne}>
        {ligne}
      </CompanionSays>

      <Card tone="raised" className="space-y-5 p-6">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-2xl bg-cap-soft text-cap" aria-hidden="true">
            <Wrench className="size-6" />
          </span>
          <div>
            <Eyebrow>Carte {index + 1} sur {total}</Eyebrow>
            <h2 className="text-[1.4rem] text-ink">{libelles.titre}</h2>
          </div>
        </div>

        <button type="button" className="hp-boite-enquete" aria-expanded={ouvert} aria-controls="contenu-capot"
          onClick={() => setCarteOuverte(ouvert ? null : index)}>
          <span className="hp-coffret" data-ouvert={ouvert} aria-hidden="true">
            <img src="/illustrations/gouache-v1/hp-capot.webp" width={720} height={360} alt="" />
            <span className="hp-note-capot">L’IA</span><span className="hp-note-capot">Toi</span>
            <img className="hp-couvercle" src="/illustrations/gouache-v1/hp-capot-ferme.webp" width={720} height={360} alt="" />
          </span>
          <span className="hp-poignee">{ouvert ? 'Refermer le capot' : 'Ouvrir le capot'} {!ouvert && <Kbd aria-hidden>Entrée</Kbd>}</span>
        </button>
        {ouvert && (
          <motion.div id="contenu-capot"
            initial={calm ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: base }}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center gap-2 rounded-card border border-line bg-bg px-3 py-2 text-sm text-ink-soft" aria-hidden="true">
              <span className="font-semibold text-ink">Repère :</span>
              <span>1. L’IA propose une piste probable</span>
              <span>→</span>
              <span>2. Tu vérifies avec une preuve ou une mesure</span>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5 rounded-card border border-cap/20 bg-cap-soft p-4">
                <h3 className="font-display text-[1.05rem] text-ink">{libelles.gauche}</h3>
                <p className="reading text-[1rem] text-ink">{force}</p>
              </div>
              <div className="space-y-1.5 rounded-card border border-wax/40 bg-wax-soft p-4">
                <h3 className="font-display text-[1.05rem] text-ink">{libelles.droite}</h3>
                <p className="reading text-[1rem] text-ink">{verification}</p>
              </div>
            </div>
            <ReadAloudButton text={[force, verification].join(' ')} about="les explications de la carte" />
            {devinette ? <Devinette key={profil} /> : <div className="space-y-1.5 rounded-card border border-lilac/25 bg-lilac-soft p-4">
              <h3 className="font-display text-[1.05rem] text-ink">Un dialogue d’exemple préparé pour cet atelier</h3>
              <p className="reading text-[1.02rem] italic text-ink">« {exemple} »</p>
              <ReadAloudButton text={exemple} about="le dialogue d’exemple" />
            </div>}
          </motion.div>
        )}
      </Card>

      {ouvert ? (
        <Button variant="primary" size="lg" iconRight={<ArrowRight />} onClick={suite} sound="step">
          {index + 1 >= total ? 'Poser le tampon' : 'Carte suivante'}
        </Button>
      ) : null}
    </DossierShell>
  );
}
