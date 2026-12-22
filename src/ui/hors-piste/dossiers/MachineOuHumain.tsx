'use client';

/**
 * Dossier de délégation contextualisée. L'identifiant « machine » conserve la progression existante.
 * Jeu de tri en Clic-Clic : clic sur une carte pour la prendre, clic sur une boîte pour la poser.
 * Jamais de glisser-déposer obligatoire. Trois manches, deux cartes et deux boîtes à chaque fois.
 */

import { ArrowRight, Bot, HeartHandshake } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AUTOMATABLE_VS_IRREPLACEABLE_GRID } from '@/engines/critical-ai/ballpark-check';
import { useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { Button, Card, CompanionSays, Eyebrow, ReadAloudButton } from '@/ui/kit';
import { DossierShell, FinDossier, useManches } from '../DossierShell';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { reprendreTriMachine, useHorsPiste, type NatureCarteTri } from '../progression';
import { MANCHES_TRI } from '../donnees';
import { Retour, useFete, useTexte } from '../ui';
import { MessageAssistant } from './MessageAssistant';
import { effacerRelancesAssistant } from './RelanceAssistant';
import { PREUVES } from './comparaison-assistant';
import { INDICES_TRI, lectureBilanTri, lectureIndiceTri, lectureMancheTri } from './textes-tri';

type Nature = NatureCarteTri;

interface CarteTri {
  id: string;
  nature: Nature;
  texte: string;
}

const BOITES: Array<{ nature: Nature; titre: string; sous: string; icone: typeof Bot }> = [
  { nature: 'machine', titre: 'Je confie à un outil', sous: 'Pour ce devoir', icone: Bot },
  { nature: 'humain', titre: 'Je vérifie moi-même', sous: 'Avec une source ou un adulte si besoin', icone: HeartHandshake },
];

export function MachineOuHumain() {
  const profil = useFamilyStore((s) => s.activeProfileId);
  return <DossierTri key={profil} profil={profil} />;
}

function DossierTri({ profil }: { profil: string | null }) {
  const { index, total, termine, avancer, rejouer } = useManches('machine', true);
  const byAge = useByAge();
  const t = useTexte();
  const play = useUiSound();
  const { fete, element: feteElement } = useFete();
  const [prise, setPrise] = useState<string | null>(null);
  const sauvegarde = useHorsPiste((s) => s.brouillonMachine);
  const brouillon = reprendreTriMachine(sauvegarde, index);
  const indice = brouillon.erreurTri && INDICES_TRI[brouillon.erreurTri];

  const manche = MANCHES_TRI[Math.min(index, MANCHES_TRI.length - 1)];
  const ligneMoteur = AUTOMATABLE_VS_IRREPLACEABLE_GRID.find((l) => l.id === manche.id);

  const cartes: CarteTri[] = useMemo(() => {
    const machine: CarteTri = { id: `${manche.id}-m`, nature: 'machine', texte: manche.machine };
    const humain: CarteTri = { id: `${manche.id}-h`, nature: 'humain', texte: manche.humain };
    return index % 2 === 0 ? [machine, humain] : [humain, machine];
  }, [manche, index]);

  const toutesPlacees = brouillon.rangees.length === cartes.length;
  const avecSimulation = manche.id === 'CROSS_DOMAIN_CONNECTION';

  const poser = (nature: Nature) => {
    if (!prise || !profil || useFamilyStore.getState().activeProfileId !== profil) return;
    const carte = cartes.find((c) => c.id === prise);
    if (!carte) return;
    const store = useHorsPiste.getState();
    const courant = reprendreTriMachine(store.brouillonMachine, index);
    if (courant.rangees.includes(carte.nature)) return;
    setPrise(null);
    if (carte.nature === nature) {
      play('step');
      const rangees = [...courant.rangees, nature];
      store.sauverBrouillonMachine({ ...courant, rangees, erreurTri: undefined });
      if (rangees.length === cartes.length) fete('Bien trié !');
    } else {
      store.sauverBrouillonMachine({ ...courant, erreurTri: carte.nature });
    }
  };

  const suite = () => {
    if (!profil || useFamilyStore.getState().activeProfileId !== profil) return;
    const courant = reprendreTriMachine(useHorsPiste.getState().brouillonMachine, index);
    if (courant.rangees.length !== cartes.length) return;
    const m = courant.message;
    if (avecSimulation && (m?.etape !== 'verifie' || m.extrait !== PREUVES[m.variante ?? 'comparaison'].extrait)) return;
    if (avecSimulation) effacerRelancesAssistant();
    setPrise(null);
    avancer();
  };

  if (termine) {
    return (
      <DossierShell id="machine" index={index} total={total} termine>
        <FinDossier
          id="machine"
          phrase={byAge({
            explorateur: 'Tu peux choisir une aide, puis vérifier avec une source ou un adulte.',
            aventurier: 'Pour chaque devoir, choisis ce que tu apprends, ce que tu confies à un outil et comment tu vérifies.',
            pilote: 'Cherche une preuve avant de croire la machine. En cas de doute, demande à une personne qui connaît le sujet.',
          })}
          onRejouer={() => {
            rejouer();
            setPrise(null);
          }}
        />
        {feteElement}
      </DossierShell>
    );
  }

  const ligne = toutesPlacees
    ? byAge({
        explorateur: 'Bravo ! Regarde l’exemple.',
        aventurier: 'Bravo ! Regarde l’exemple.',
        pilote: 'Tri terminé. Voici un cas concret.',
      })
    : prise
      ? byAge({
          explorateur: 'Maintenant, touche la bonne boîte.',
          aventurier: 'Carte en main : clique sur la boîte où elle va.',
          pilote: 'Choisis la boîte.',
        })
      : byAge({
          explorateur: 'Touche une carte pour la prendre.',
          aventurier: 'Clique d’abord sur une carte pour la prendre.',
          pilote: 'Prends d’abord une carte.',
        });

  return (
    <DossierShell id="machine" index={index} total={total} termine={false}>
      <CompanionSays mood="curieux" text={ligne}>
        {ligne}
      </CompanionSays>

      <Card tone="raised" className="space-y-5 p-6">
        {ligneMoteur ? <Eyebrow>{ligneMoteur.categoryTitle.replace(/^\d+\.\s*/, '')}</Eyebrow> : null}
        <p className="reading text-[1rem] text-ink">{manche.contexte}</p>
        <ReadAloudButton text={lectureMancheTri(manche, index)} about="la situation et les cartes" />
        {!toutesPlacees && (
          <p className="flex flex-wrap items-center gap-2 rounded-card bg-bg px-3 py-2 text-sm text-ink-soft" aria-hidden="true">
            <span className={!prise ? 'font-semibold text-ink' : ''}>1. Clique sur une carte</span>
            <span>→</span>
            <span className={prise ? 'font-semibold text-ink' : ''}>2. Clique sur sa boîte</span>
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2" role="group" aria-label="Les cartes à trier">
          {cartes.map((carte) => {
            const placee = brouillon.rangees.includes(carte.nature);
            return (
              <button
                key={carte.id}
                type="button"
                disabled={Boolean(placee)}
                aria-pressed={prise === carte.id}
                onClick={() => {
                  play('pick');
                  setPrise(prise === carte.id ? null : carte.id);
                  if (brouillon.erreurTri && profil && useFamilyStore.getState().activeProfileId === profil)
                    useHorsPiste.getState().sauverBrouillonMachine({ ...brouillon, erreurTri: undefined });
                }}
                className={cn(
                  'tap rounded-card border-2 px-4 py-4 text-left text-[1.05rem] font-medium leading-snug transition-all',
                  placee
                    ? 'border-dashed border-line bg-bg text-ink-soft'
                    : prise === carte.id
                      ? '-translate-y-1 border-accent bg-accent-soft text-ink shadow-lift'
                      : 'cursor-pointer border-line bg-surface text-ink shadow-soft hover:border-accent'
                )}
              >
                {placee ? 'Carte rangée ↓' : t(carte.texte)}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2" role="group" aria-label="Les boîtes">
          {BOITES.map((boite) => {
            const Icone = boite.icone;
            const dedans = cartes.filter((c) => c.nature === boite.nature && brouillon.rangees.includes(c.nature));
            return (
              <button
                key={boite.nature}
                type="button"
                disabled={!prise}
                onClick={() => poser(boite.nature)}
                className={cn(
                  'hp-casier tap flex min-h-[7.5rem] flex-col items-start gap-1 rounded-card border-2 border-dashed px-4 py-4 text-left transition-colors',
                  prise ? 'cursor-pointer border-accent bg-accent-soft/40 hover:bg-accent-soft' : 'border-line bg-bg-deep/30'
                )}
              >
                <span className="flex items-center gap-2 font-display text-[1.1rem] text-ink">
                  <Icone className="size-5 text-accent-deep dark:text-accent" aria-hidden="true" />
                  {boite.titre}
                </span>
                <span className="text-[0.85rem] text-ink-soft">{boite.sous}</span>
                <span className="hp-plateau">
                  {dedans.map((carte) => (
                    <span key={carte.id} className="hp-fiche hp-carte-rangee">
                      {t(carte.texte)}
                    </span>
                  ))}
                </span>
              </button>
            );
          })}
        </div>

        {indice && brouillon.erreurTri ? (
          <Retour ton="indice" titre="Presque, regarde ça">
            <p className="font-semibold">{t(manche[brouillon.erreurTri])}</p>
            <p>{indice}</p>
            <ReadAloudButton text={lectureIndiceTri(manche, brouillon.erreurTri)} about="l’indice de tri" />
          </Retour>
        ) : null}

        {toutesPlacees && ligneMoteur ? (
          <Retour ton="juste" titre="Ton rôle dans ce devoir">
            <p>{t(ligneMoteur.irreplaceableHumanSkill80Pct)}</p>
            <p>
              <strong>Exemple :</strong> {t(ligneMoteur.exampleForChild)}
            </p>
            <ReadAloudButton text={lectureBilanTri(ligneMoteur)} about="ton rôle dans ce devoir" />
          </Retour>
        ) : null}
      </Card>

      {toutesPlacees && avecSimulation ? (
        <MessageAssistant
          brouillon={brouillon.message}
          onChange={(message) => {
            if (profil && useFamilyStore.getState().activeProfileId === profil) {
              useHorsPiste.getState().sauverBrouillonMachine({ ...brouillon, message });
            }
          }}
          onTerminer={suite}
        />
      ) : null}
      {toutesPlacees && !avecSimulation ? (
        <Button variant="primary" size="lg" iconRight={<ArrowRight />} onClick={suite} sound="step">
          {index + 1 >= total ? 'Poser le tampon' : 'Suite'}
        </Button>
      ) : null}
      {feteElement}
    </DossierShell>
  );
}
