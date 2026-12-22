'use client';

import { useFamilyStore } from '@/stores/useFamilyStore';
import { useAgeUi } from '@/ui/age';
import { useFocusOnMount } from '@/ui/bienvenue/keys';
import { Button, Card, CompanionSays, Eyebrow, ReadAloudButton } from '@/ui/kit';
import { DossierShell, FinDossier, useManches } from '../DossierShell';
import { reprendreEstimation, useHorsPiste, type BrouillonEstimation } from '../progression';
import { Choix, Retour, useTouchesChiffres } from '../ui';
import {
  CONSIGNE_ESTIMATION, FIN_ESTIMATION, QUESTION_ESTIMATION_VERIFIEE, QUESTION_PREMIERE_ESTIMATION,
  SCENES_ESTIMATION_AVANCEE, SCENES_ESTIMATION_EXPLORATEUR, lireQuestionEstimation, type SceneEstimation,
} from './scenes-estimation';

type ChoixEstimation = BrouillonEstimation['premiere'];
type NiveauEstimation = BrouillonEstimation['niveau'];
const RANGS: readonly ChoixEstimation[] = [0, 1, 2];

function EnqueteEstimation({ scene, niveau, manche, profil, fin, avancer }: {
  scene: SceneEstimation;
  niveau: NiveauEstimation;
  manche: number;
  profil: string | null;
  fin: boolean;
  avancer: () => void;
}) {
  const sauvegarde = useHorsPiste(s => s.brouillonEstimation);
  const brouillon = reprendreEstimation(sauvegarde, manche, niveau);
  const compare = brouillon?.repereOuvert === true;
  const reponse = brouillon?.derniere ?? null;
  const resolu = reponse === scene.plausible;
  const montrerIndice = reponse !== null && !resolu;
  const titreRepere = useFocusOnMount<HTMLHeadingElement>(compare);
  const titreMesure = useFocusOnMount<HTMLHeadingElement>(resolu);
  const premiereEstimation = useFocusOnMount<HTMLParagraphElement>(brouillon !== null && !compare);

  function modifier(action: (courant: BrouillonEstimation | null) => BrouillonEstimation | null) {
    if (!profil || useFamilyStore.getState().activeProfileId !== profil) return;
    const store = useHorsPiste.getState();
    const courant = reprendreEstimation(store.brouillonEstimation, manche, niveau);
    const suite = action(courant);
    if (suite && suite !== courant) store.sauverBrouillonEstimation(suite);
  }

  function choisir(choix: ChoixEstimation) {
    modifier(courant => {
      if (!courant) return { manche, niveau, premiere: choix, repereOuvert: false, derniere: null };
      if (!courant.repereOuvert || courant.derniere === scene.plausible) return courant;
      return { ...courant, derniere: choix };
    });
  }

  function poursuivre() {
    const courant = reprendreEstimation(useHorsPiste.getState().brouillonEstimation, manche, niveau);
    if (courant?.derniere === scene.plausible) avancer();
  }

  useTouchesChiffres(RANGS.length, index => {
    const rang = RANGS[index];
    if (rang !== undefined) choisir(rang);
  }, !resolu && (!brouillon || compare));

  return (
    <Card tone="raised" className="space-y-4 p-6">
      <Eyebrow>Scène du jeu</Eyebrow>
      <h2 className="font-display text-[1.3rem] text-ink">{scene.titre}</h2>
      <p className="reading text-[1.1rem] text-ink">{scene.question}</p>
      {brouillon ? (
        <p ref={premiereEstimation} tabIndex={-1} className="text-ink-soft">
          Ta première estimation · {scene.choix[brouillon.premiere]}
        </p>
      ) : (
        <div className="space-y-2">
          <h3 className="font-display text-ink">{QUESTION_PREMIERE_ESTIMATION}</h3>
          <ReadAloudButton text={lireQuestionEstimation(scene, false)} about="la première question et ses choix" />
          <div className="space-y-2" role="group" aria-label="Ta première estimation">
            {RANGS.map((rang) => <Choix key={rang} numero={rang + 1} onClick={() => choisir(rang)}>{scene.choix[rang]}</Choix>)}
          </div>
        </div>
      )}

      {brouillon && !compare ? (
        <Button variant="primary" size="lg"
          onClick={() => modifier(courant => courant && { ...courant, repereOuvert: true })}>
          Comparer avec un repère
        </Button>
      ) : null}

      {compare && (
        <section className="space-y-3 rounded-card border border-cap/25 bg-cap-soft p-4">
          <h3 ref={titreRepere} tabIndex={-1} className="font-display text-ink">Un repère pour comparer</h3>
          <p className="reading">{scene.repere}</p>
          <ReadAloudButton text={scene.repere} about="le repère" />
        </section>
      )}

      {compare && !resolu && (
        <section className="space-y-3">
          <h3 className="font-display text-ink">{QUESTION_ESTIMATION_VERIFIEE}</h3>
          <ReadAloudButton text={lireQuestionEstimation(scene, true)} about="la question de vérification et ses choix" />
          <div className="space-y-2" role="group" aria-label="Ton estimation avec le repère">
            {RANGS.map((rang) => (
              <Choix key={rang} numero={rang + 1} pressed={reponse === rang}
                etat={reponse === rang ? 'indice' : 'libre'} onClick={() => choisir(rang)}>
                {scene.choix[rang]}
              </Choix>
            ))}
          </div>
          {montrerIndice && (
            <Retour ton="indice" titre="Un indice pour comparer">
              <p>{scene.indice}</p>
              <ReadAloudButton text={scene.indice} about="l’indice" />
            </Retour>
          )}
        </section>
      )}

      {brouillon && resolu && (
        <section className="space-y-3">
          <h3 ref={titreMesure} tabIndex={-1} className="font-display text-ink">
            {reponse === brouillon.premiere ? 'Tu as gardé ton estimation' : 'Tu as ajusté ton estimation'}
          </h3>
          <p>Ton estimation après comparaison · {scene.choix[scene.plausible]}</p>
          <Eyebrow>La mesure dans cette scène</Eyebrow>
          <p className="reading">{scene.verification}</p>
          <ReadAloudButton text={scene.verification} about="la vérification" />
          <Button variant="primary" size="lg" onClick={poursuivre} sound="step">
            {fin ? 'Poser le tampon' : 'Question suivante'}
          </Button>
        </section>
      )}
    </Card>
  );
}

export function AVueDeNez() {
  const profil = useFamilyStore(s => s.activeProfileId);
  const niveau = useAgeUi().band === 'explorateur' ? 'explorateur' : 'avance';
  return <DossierEstimation key={profil} profil={profil} niveau={niveau} />;
}

function DossierEstimation({ profil, niveau }: { profil: string | null; niveau: NiveauEstimation }) {
  const { index, total, termine, avancer, rejouer } = useManches('nez', true);
  const scenes = niveau === 'explorateur' ? SCENES_ESTIMATION_EXPLORATEUR : SCENES_ESTIMATION_AVANCEE;
  const scene = scenes[index];
  const sauvegarde = useHorsPiste(s => s.brouillonEstimation);
  const brouillon = scene ? reprendreEstimation(sauvegarde, index, niveau) : null;
  const consigne = !brouillon
    ? CONSIGNE_ESTIMATION
    : !brouillon.repereOuvert
      ? 'Maintenant, clique sur « Comparer avec un repère ».'
      : scene && brouillon.derniere === scene.plausible
        ? 'Compare ton idée avec la vraie mesure.'
        : 'Regarde le repère : quel nombre choisis-tu maintenant ?';

  return (
    <DossierShell id="nez" index={index} total={total} termine={termine}>
      {termine ? (
        <FinDossier id="nez" phrase={FIN_ESTIMATION} onRejouer={rejouer} />
      ) : (
        <>
          <CompanionSays mood="curieux" text={CONSIGNE_ESTIMATION}>{consigne}</CompanionSays>
          {scene && <EnqueteEstimation key={niveau + index} scene={scene} niveau={niveau}
            profil={profil} manche={index} fin={index + 1 >= total} avancer={avancer} />}
        </>
      )}
    </DossierShell>
  );
}
