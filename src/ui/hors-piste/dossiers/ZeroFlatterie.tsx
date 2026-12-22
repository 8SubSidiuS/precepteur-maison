'use client';

import { EPISTEMIC_NATURE_BADGES_CATALOG } from '@/engines/critical-ai/zero-sycophancy-fsm';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useFocusOnMount } from '@/ui/bienvenue/keys';
import { Button, Card, Chip, Eyebrow, ReadAloudButton } from '@/ui/kit';
import { DossierShell, FinDossier, useManches } from '../DossierShell';
import { reprendreFlatterie, useHorsPiste, type BrouillonFlatterie } from '../progression';
import { Choix, Retour, useTexte } from '../ui';
import { FIN_FLATTERIE, lectureDuDocument, SCENES_FLATTERIE, type Position, type ScenePreuve } from './scenes-flatterie';

const POSITIONS = { oui: 'C’est vrai', non: 'C’est faux', doute: 'Je ne sais pas encore' } as const;

function Enquete({ scene, manche, profil, derniere, avancer }: {
  scene: ScenePreuve;
  manche: number;
  profil: string | null;
  derniere: boolean;
  avancer: () => void;
}) {
  const sauvegarde = useHorsPiste(s => s.brouillonFlatterie);
  const brouillon = reprendreFlatterie(sauvegarde, manche);
  const { position, documentOuvert, choisi, verdict } = brouillon ??
    { position: null, documentOuvert: false, choisi: null, verdict: null };
  const passage = choisi === null ? undefined : scene.passages[choisi];
  const preuveTrouvee = passage?.preuve === true;
  const resolu = preuveTrouvee && verdict === scene.conclusion;

  const titreRobot = useFocusOnMount<HTMLHeadingElement>(position !== null);
  const titreDocument = useFocusOnMount<HTMLHeadingElement>(documentOuvert);
  const titreVerdict = useFocusOnMount<HTMLHeadingElement>(preuveTrouvee);
  const titreConclusion = useFocusOnMount<HTMLHeadingElement>(resolu);
  const objection = position === null ? null : scene.objections[position];

  function modifier(action: (courant: BrouillonFlatterie | null) => BrouillonFlatterie | null) {
    if (!profil || useFamilyStore.getState().activeProfileId !== profil) return;
    const store = useHorsPiste.getState();
    const courant = reprendreFlatterie(store.brouillonFlatterie, manche);
    const suite = action(courant);
    if (suite && suite !== courant) store.sauverBrouillonFlatterie(suite);
  }

  function choisirPosition(position: Position) {
    modifier(courant => courant ?? { manche, position, documentOuvert: false, choisi: null, verdict: null });
  }

  function ouvrirDocument() {
    modifier(courant => courant && { ...courant, documentOuvert: true });
  }

  function pointer(index: number) {
    modifier(courant => courant && courant.verdict !== scene.conclusion
      ? { ...courant, choisi: index, verdict: null } : courant);
  }

  function repondre(verdict: Position) {
    modifier(courant => courant && courant.verdict !== scene.conclusion
      ? { ...courant, verdict } : courant);
  }

  function poursuivre() {
    const courant = reprendreFlatterie(useHorsPiste.getState().brouillonFlatterie, manche);
    if (courant?.verdict === scene.conclusion) avancer();
  }

  return (
    <Card tone="raised" className="space-y-5 p-6">
      <Eyebrow>{scene.titre} · Enquête imaginaire</Eyebrow>
      <p className="reading text-[1.1rem] text-ink">{scene.idee}</p>
      <ReadAloudButton text={scene.idee} about="l’idée à vérifier" />

      {position === null ? (
        <>
          <Eyebrow>Étape 1 sur 3 · Ton avis de départ</Eyebrow>
          <h2 className="font-display text-[1.15rem] text-ink">À ton avis, cette phrase est-elle vraie ?</h2>
          <div className="space-y-2" role="group" aria-label="Ton premier avis">
            {(['oui', 'non', 'doute'] as const).map((choix) => (
              <Choix key={choix} onClick={() => choisirPosition(choix)}>{POSITIONS[choix]}</Choix>
            ))}
          </div>
        </>
      ) : (
        <p className="text-[0.95rem] text-ink-soft">Ton premier avis · {POSITIONS[position]}</p>
      )}

      {objection && (
        <section className="space-y-3 rounded-card border border-lilac/30 bg-lilac-soft p-4">
          <h2 ref={titreRobot} tabIndex={-1} className="font-display text-[1.15rem] text-ink">Le robot te fait douter</h2>
          <p className="reading text-ink">{objection}</p>
          <ReadAloudButton text={objection} about="la question du robot" />
          {!documentOuvert && (
            <div>
              <Button variant="primary" size="lg" onClick={ouvrirDocument}>Lire le document</Button>
            </div>
          )}
        </section>
      )}

      {documentOuvert && (
        <section className="space-y-3">
          <Eyebrow>Étape 2 sur 3 · Chercher la preuve</Eyebrow>
          <h2 ref={titreDocument} tabIndex={-1} className="font-display text-[1.15rem] text-ink">{scene.document}</h2>
          <ReadAloudButton text={lectureDuDocument(scene)} about="le document" />
          <p className="reading text-ink">Touche la phrase exacte qui permet de trancher.</p>
          <div className="space-y-2" role="group" aria-label="Les phrases du document">
            {scene.passages.map(({ texte }, index) => (
              <Choix
                key={texte}
                pressed={choisi === index}
                etat={choisi === index ? (preuveTrouvee ? 'juste' : 'indice') : 'libre'}
                disabled={resolu}
                onClick={() => pointer(index)}
              >
                {texte}
              </Choix>
            ))}
          </div>
          {passage?.preuve === false && <Retour ton="indice"><p>{passage.retour}</p></Retour>}
        </section>
      )}

      {preuveTrouvee && (
        <section className="space-y-3">
          <Eyebrow>Étape 3 sur 3 · Décider avec la preuve</Eyebrow>
          <h2 ref={titreVerdict} tabIndex={-1} className="font-display text-[1.15rem] text-ink">Avec cette preuve, que réponds-tu ?</h2>
          <div className="space-y-2" role="group" aria-label="Ton avis après lecture">
            {(['oui', 'non', 'doute'] as const).map((choix) => (
              <Choix
                key={choix}
                pressed={verdict === choix}
                etat={verdict === choix ? (resolu ? 'juste' : 'indice') : 'libre'}
                disabled={resolu}
                onClick={() => repondre(choix)}
              >
                {POSITIONS[choix]}
              </Choix>
            ))}
          </div>
          {verdict && !resolu && <Retour ton="indice"><p>{scene.indice}</p></Retour>}
        </section>
      )}

      {resolu && (
        <section className="space-y-3">
          <h2 ref={titreConclusion} tabIndex={-1} className="font-display text-[1.15rem] text-ink">
            {position === 'doute' ? 'Tu as pu trancher' : position === verdict ? 'Tu as gardé ton avis' : 'Tu as changé d’avis'}
          </h2>
          <p className="reading text-ink">{scene.explication}</p>
          <ReadAloudButton text={scene.explication} about="l’explication" />
          <div>
            <Button variant="primary" size="lg" onClick={poursuivre} sound="step">
              {derniere ? 'Poser le tampon' : 'Scène suivante'}
            </Button>
          </div>
        </section>
      )}
    </Card>
  );
}

export function ZeroFlatterie() {
  const profil = useFamilyStore(s => s.activeProfileId);
  return <DossierFlatterie key={profil} profil={profil} />;
}

function DossierFlatterie({ profil }: { profil: string | null }) {
  const { index, total, termine, avancer, rejouer } = useManches('flatterie', true);
  const t = useTexte();

  return (
    <DossierShell id="flatterie" index={index} total={total} termine={termine}>
      {termine ? (
        <>
          <FinDossier
            id="flatterie"
            phrase={FIN_FLATTERIE}
            onRejouer={rejouer}
          />
          <Card tone="plain" className="space-y-3">
            <h2 className="text-[1.1rem] text-ink">Les trois étiquettes de l’info</h2>
            <ul className="space-y-2">
              {Object.values(EPISTEMIC_NATURE_BADGES_CATALOG).map((badge) => (
                <li key={badge.type} className="flex flex-wrap items-center gap-2 text-[0.95rem] text-ink-soft">
                  <Chip tone="sea" wrap>{t(badge.badgeLabel)}</Chip>
                  <span>{t(badge.tooltipExplanation)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </>
      ) : (
        <Enquete key={index} scene={SCENES_FLATTERIE[index]} manche={index} profil={profil} derniere={index + 1 >= total} avancer={avancer} />
      )}
    </DossierShell>
  );
}
