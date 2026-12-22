'use client';

/**
 * « Permis PC » — le vrai permis de compétences de l'enfant.
 * Une carte à 5 niveaux, 17 compétences à tamponner (14 mini-jeux de 2-3 minutes et 3 outils de la boîte à outils),
 * un seul bouton principal « Commencer : … » (jamais ouverte) ou « Continuer : … », et jamais de chronomètre ni de note.
 */

import { useRef, useState } from 'react';
import type { DojoLevelNumber } from '@/engines/hardware-ergonomics/dojo-engine';
import { useAgeUi, useByAge } from '@/ui/age';
import { ButtonLink, Card, Eyebrow, PageHeader, Stamp } from '@/ui/kit';
import { startOrContinue, useDojoAttempts } from '@/ui/dojo/attempts';
import { GAME_SKILLS, TOOL_HREF, TOOL_SKILLS, TOTAL_SKILLS } from '@/ui/dojo/curriculum';
import { LevelPanel } from '@/ui/dojo/LevelPanel';
import { MedalsStrip } from '@/ui/dojo/MedalsStrip';
import { SkillMedal } from '@/ui/dojo/medals';
import { ProgressMap } from '@/ui/dojo/ProgressMap';
import { TracksAttempt } from '@/ui/dojo/TracksAttempt';
import { TransferCard } from '@/ui/dojo/TransferCard';
import { useDojoProgress } from '@/ui/dojo/useDojoProgress';

export default function DojoPage() {
  const progress = useDojoProgress();
  const byAge = useByAge();
  const { band } = useAgeUi();
  const [selected, setSelected] = useState<DojoLevelNumber | null>(null);

  const panel = useRef<HTMLElement>(null);
  function openLevel(level: DojoLevelNumber) {
    setSelected(level);
    requestAnimationFrame(() => {
      const title = panel.current?.querySelector('h2');
      title?.focus({ preventScroll: true });
      title?.scrollIntoView({ block: 'start' });
    });
  }

  const shownLevel = progress.levels[(selected ?? progress.currentLevel) - 1];
  const next = progress.next;
  // « Commencer » tant que cette compétence n'a jamais été ouverte, « Continuer » ensuite.
  const nextAttempted = useDojoAttempts((s) => (next ? Boolean(s.attempted[next.skillId]) : false));
  const nextHref = next ? (next.text.tool ? TOOL_HREF[next.text.tool] : `/dojo/${next.skillId}`) : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Permis PC"
        lead={byAge({
          explorateur: `${TOTAL_SKILLS} défis à réussir : ${GAME_SKILLS} petits jeux et ${TOOL_SKILLS} outils. Les jeux se font sur un ordinateur, avec un clavier et une souris.`,
          aventurier: `${TOTAL_SKILLS} défis à réussir : ${GAME_SKILLS} petits jeux de 2 ou 3 minutes et ${TOOL_SKILLS} outils de maths. Les jeux se font sur un ordinateur, avec un clavier et une souris.`,
          pilote: `Clavier, souris et fichiers : ${TOTAL_SKILLS} défis (${GAME_SKILLS} jeux, ${TOOL_SKILLS} outils) de quelques minutes. Les jeux se font sur un ordinateur, avec un clavier et une souris.`,
        })}
      />

      {/* La route des 5 niveaux + le seul gros bouton */}
      <section aria-labelledby="carte-titre">
        <Card tone="raised" className="overflow-hidden p-0">
          <div className="flex flex-col gap-4 border-b border-line/60 bg-bg/40 px-[16px] py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            {next && nextHref ? (
              <div className="grid w-full min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="dojo-next flex min-w-0 items-center gap-3">
                  <SkillMedal skillId={next.skillId} level={next.level} done={false} size={band === 'explorateur' ? 64 : 52} />
                  <p className="text-sm font-semibold text-ink-soft">À toi de jouer · niveau {next.level}</p>
                </div>
                <TracksAttempt skillId={next.skillId}>
                  <ButtonLink
                    href={nextHref}
                    variant="primary"
                    size="xl"
                    sound="whoosh"
                    className="min-w-0 px-[12px] sm:max-w-80 sm:px-6"
                  >
                    {startOrContinue(nextAttempted)} : {next.text.title}
                  </ButtonLink>
                </TracksAttempt>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-4">
                  <Stamp label="Permis" sublabel="complet" tone="kelp" />
                  <p className="reading text-ink">
                    Les {TOTAL_SKILLS} défis sont réussis. Tu peux refaire ton jeu préféré.
                  </p>
                </div>
                <ButtonLink href="/outils" variant="secondary" size="lg">
                  Ouvrir ma boîte à outils
                </ButtonLink>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4 px-6 pt-6">
            <div>
              {/* Le Permis PC est le monde commun (K1) : la carte est une mer, son surtitre ne nomme jamais un univers. */}
              <Eyebrow>Ta carte</Eyebrow>
              <h2 id="carte-titre" className="mt-1 text-[1.5rem] text-ink">
                {progress.allDone
                  ? 'Ton permis est complet'
                  : byAge({ explorateur: 'Ta route des jeux', aventurier: 'Ta route vers le permis', pilote: 'Ta progression' })}
              </h2>
            </div>
            <p className="text-right">
              <span className="font-display text-[2.6rem] leading-none text-ink">{progress.done}</span>
              <span className="font-display text-[1.6rem] text-ink-faint"> / {TOTAL_SKILLS}</span>
              <span className="block text-[0.85rem] text-ink-soft">{progress.done > 1 ? 'défis réussis' : 'défi réussi'}</span>
            </p>
          </div>

          <div className="px-3 pb-10 pt-3 sm:px-8">
            <ProgressMap progress={progress} selected={shownLevel.level} onSelect={openLevel} />
          </div>

        </Card>
      </section>

      {/* Le détail du niveau choisi sur la carte */}
      <section ref={panel} id="competences-niveau" aria-labelledby="niveau-titre">
        <LevelPanel key={shownLevel.level} level={shownLevel} isNextDestination={shownLevel.level === progress.nextDestination} />
      </section>

      <TransferCard />

      <details className="child-options space-y-3">
        <summary>Découvrir la programmation</summary>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <ButtonLink href="/hors-piste/studio/programmer?entree=dojo" variant="secondary">
            Je guide Cap sur une grille
          </ButtonLink>
          <ButtonLink href="/hors-piste/studio/donnees?entry=dojo" variant="secondary">
            {byAge({
              explorateur: 'Je trie des exemples',
              aventurier: 'J’apprends à la machine à trier',
              pilote: 'J’entraîne un modèle avec des exemples',
            })}
          </ButtonLink>
          <ButtonLink href="/hors-piste/studio/microbit?entry=dojo" variant="secondary">
            Les lumières de micro:bit
          </ButtonLink>
          <ButtonLink href="/hors-piste/studio/projets?entry=dojo" variant="secondary">
            Mes projets
          </ButtonLink>
        </div>
      </details>

      <details className="child-options space-y-3">
        <summary>Voir tous mes défis</summary>
        <MedalsStrip progress={progress} />
      </details>
    </div>
  );
}
