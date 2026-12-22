'use client';

/**
 * « Cap a grandi avec toi » : quand l'âge (ou le parent) fait passer Cap à l'allure suivante, l'enfant le voit une
 * fois, sur Ma Base, au lieu de découvrir un autre personnage sans explication (Tome 11 §1 : une seule identité qui
 * grandit, jamais imposée par l'âge seul).
 *
 * - Première visite : l'allure du palier d'âge est notée sans rien afficher.
 * - Allure du palier qui monte (Moussaillon → Navigateur → Hublot) alors que Cap suit le style : une carte avec Cap sur le lac, et deux choix : garder la nouvelle allure, ou garder celle d'avant (`mascotLook` fixé, modifiable
 *   ensuite dans Moi).
 * - Allure qui redescend (le parent a changé le style) ou allure choisie par l'enfant : rien à annoncer, l'allure du
 *   palier est simplement notée. On suit le PALIER, pas l'allure affichée : un enfant qui avait choisi son allure et
 *   revient à « Comme mon style » ne reçoit pas d'annonce à tort.
 */

import { useEffect } from 'react';
import { MASCOT_STAGES, useProfileStore, type MascotStage } from '@/stores/useProfileStore';
import { useAgeUi } from '@/ui/age';
import { Button, Card, Companion } from '@/ui/kit';
import { resolveMascotStage } from './contract';

const rank = (stage: MascotStage) => MASCOT_STAGES.indexOf(stage);

export function GrowthNotice() {
  const { companionStyle } = useAgeUi();
  const look = useProfileStore((s) => s.mascotLook);
  const seen = useProfileStore((s) => s.mascotStageSeen);
  const visible = useProfileStore((s) => s.companion.visible);
  const name = useProfileStore((s) => s.companion.name);
  const setSeen = useProfileStore((s) => s.setMascotStageSeen);
  const setLook = useProfileStore((s) => s.setMascotLook);

  /** Allure du palier d'âge (celle que Cap prend quand il suit le style). */
  const bandStage = resolveMascotStage('auto', companionStyle);
  const grew = look === 'auto' && seen !== null && rank(bandStage) > rank(seen);

  // Rien à annoncer (première visite, allure choisie, allure qui redescend) : on note l'allure du palier.
  useEffect(() => {
    if (!grew && seen !== bandStage) setSeen(bandStage);
  }, [grew, seen, bandStage, setSeen]);

  // Compagnon masqué : l'annonce attend qu'il revienne (l'allure vue n'est pas mise à jour entre-temps).
  if (!grew || !visible || seen === null) return null;
  const previous = seen;

  // Le compagnon porte le nom que l'enfant lui a choisi (« Cap », « Pépita »…) : ni « il », ni adjectif accordé au masculin.
  const hublot = bandStage === 'hublot';
  const title = hublot ? `${name} passe en mode hublot` : `${name} a grandi avec toi`;
  const text = hublot
    ? `${name} garde l’essentiel : un hublot et deux yeux, pour ne pas te déranger.`
    : `${name} a pris des airs de navigateur. L’allure change, mais c’est toujours ${name}, à tes côtés.`;

  return (
    <Card as="section" tone="tinted" className="flex flex-wrap items-center gap-5" aria-labelledby="cap-grandi-titre">
      <Companion mood="joie" size={104} stage={bandStage} scene="moment" playground light="couchant" />
      <div className="min-w-0 flex-1 space-y-3">
        <h2 id="cap-grandi-titre" className="text-[1.2rem] text-ink">
          {title}
        </h2>
        <p className="text-ink-soft">{text} Tu peux garder son allure d’avant si tu préfères.</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setSeen(bandStage)}>
            C’est bien comme ça
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setLook(previous);
              setSeen(bandStage);
            }}
          >
            Garder son allure d’avant
          </Button>
        </div>
      </div>
    </Card>
  );
}
