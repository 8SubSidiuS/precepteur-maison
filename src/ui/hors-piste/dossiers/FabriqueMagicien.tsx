'use client';

import { ArrowRight } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { Button, ButtonLink, Card, CompanionSays, ReadAloudButton } from '@/ui/kit';
import { DossierShell, FinDossier, useManches } from '../DossierShell';
import { AUCUN_EFFET_FABRIQUE, reprendreFabrique, useHorsPiste, type BrouillonFabrique } from '../progression';
import { PostViral } from '../PostViral';
import { SceneFaux } from '../Scenes';
import { Choix, Retour, useTouchesChiffres } from '../ui';
import {
  COMPARAISON_FABRIQUE, EFFETS_FABRIQUE, FIN_FABRIQUE, INTRO_FABRIQUE, QUESTION_PISTES_FABRIQUE, SCENES_FABRIQUE,
  lireAffirmation, lireBrouillonLegende, lireChoixEvenementFabrique, lireChoixFabrique, lireChoixLegende, lirePisteFabrique,
} from './fabrique-textes';

type Effet = keyof typeof EFFETS_FABRIQUE;
export function FabriqueMagicien() {
  const profil = useFamilyStore(s => s.activeProfileId);
  return <DossierFabrique key={profil} profil={profil} />;
}

function DossierFabrique({ profil }: { profil: string | null }) {
  const { index, total, termine, avancer, rejouer } = useManches('magicien', true);
  const sauvegarde = useHorsPiste(s => s.brouillonFabrique);
  const brouillon = reprendreFabrique(sauvegarde, index);
  const { effets, avecEffets, effetsCompares, pistesVues, piste, reponse } = brouillon;
  const titreSuite = useRef<HTMLHeadingElement>(null);
  const retourSuite = useRef<HTMLDivElement>(null);
  const descriptionSuite = useId();
  const vientDeVerifier = useRef(false);
  const vientDeRepondre = useRef(false);
  const scene = SCENES_FABRIQUE[Math.min(index, SCENES_FABRIQUE.length - 1)];
  const juste = reponse === scene.bonneReponse;
  const legende = 'editionLegende' in scene;
  const suiteEnquete = legende ? scene.editionLegende : scene.verificationEvenement;
  const cleSuite = legende ? 'reponseLegende' : 'reponseEvenement';
  const reponseSuite = brouillon[cleSuite];
  const peutAvancer = juste && reponseSuite === suiteEnquete.bonneReponse;
  const doitVerifier = juste && !peutAvancer;
  const pisteOuverte = piste === null ? null : scene.pistes[piste];
  const aUnEffet = Object.values(effets).some(Boolean);
  const affichage = avecEffets ? effets : AUCUN_EFFET_FABRIQUE;
  const pisteDirecteVue = pistesVues.includes(scene.pisteDirecte);

  const modifier = (action: (courant: BrouillonFabrique) => BrouillonFabrique) => {
    if (!profil || useFamilyStore.getState().activeProfileId !== profil || termine) return;
    const store = useHorsPiste.getState();
    store.sauverBrouillonFabrique(action(reprendreFabrique(store.brouillonFabrique, index)));
  };

  const repondre = (choix: number) => modifier(courant => {
    if (!courant.pistesVues.includes(scene.pisteDirecte) || courant.reponse === scene.bonneReponse) return courant;
    vientDeRepondre.current = choix === scene.bonneReponse;
    return { ...courant, reponse: choix };
  });
  const verifier = (choix: number) => modifier(courant => {
    if (courant.reponse !== scene.bonneReponse || courant[cleSuite] === suiteEnquete.bonneReponse ||
      (choix !== 0 && choix !== 1)) return courant;
    vientDeVerifier.current = true;
    return { ...courant, [cleSuite]: choix };
  });
  useTouchesChiffres(
    doitVerifier ? suiteEnquete.choix.length : scene.choix.length,
    doitVerifier ? verifier : repondre,
    !termine && (doitVerifier || (pisteDirecteVue && !juste)),
  );

  useEffect(() => {
    if (!juste || !vientDeRepondre.current) return;
    vientDeRepondre.current = false;
    titreSuite.current?.focus();
  }, [juste]);

  useEffect(() => {
    if (reponseSuite === undefined || !vientDeVerifier.current) return;
    vientDeVerifier.current = false;
    retourSuite.current?.focus();
  }, [reponseSuite]);

  const modifierEffet = (effet: Effet) => modifier(courant => {
    const suivants = { ...courant.effets, [effet]: !courant.effets[effet] };
    const restentDesEffets = Object.values(suivants).some(Boolean);
    return {
      ...courant, effets: suivants, avecEffets: restentDesEffets,
      effetsCompares: restentDesEffets ? courant.effetsCompares : courant.effets,
    };
  });

  const changerPresentation = (avec: boolean) => modifier(courant => {
    if (!Object.values(courant.effets).some(Boolean)) return courant;
    return { ...courant, avecEffets: avec, effetsCompares: avec ? courant.effetsCompares : courant.effets };
  });

  const suite = () => {
    const courant = reprendreFabrique(useHorsPiste.getState().brouillonFabrique, index);
    if (courant.reponse === scene.bonneReponse && courant[cleSuite] === suiteEnquete.bonneReponse) avancer();
  };

  if (termine) {
    return (
      <DossierShell id="magicien" index={index} total={total} termine>
        <FinDossier id="magicien" phrase={FIN_FABRIQUE} onRejouer={rejouer} />
      </DossierShell>
    );
  }

  const consigneCompagnon = !effetsCompares
    ? (aUnEffet ? 'Maintenant, clique sur « Sans les effets » pour comparer.' : 'Clique d’abord sur un bouton pour ajouter un effet au message.')
    : !pisteDirecteVue
      ? 'Ouvre une piste pour chercher d’où vient vraiment ce message.'
      : 'Réponds à la question grâce à ce que tu viens de vérifier.';

  return (
    <DossierShell id="magicien" index={index} total={total} termine={false}>
      <CompanionSays mood="curieux" text={aUnEffet || effetsCompares ? consigneCompagnon : INTRO_FABRIQUE}>{consigneCompagnon}</CompanionSays>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <Card tone="plain" className="space-y-3">
          <h2 className="text-[1.15rem] text-ink">Les effets de présentation</h2>
          <div role="group" aria-label="Les effets de présentation" className="flex flex-wrap gap-2">
            {(Object.keys(EFFETS_FABRIQUE) as Effet[]).map(effet => (
              <Button key={effet} variant={effets[effet] ? 'primary' : 'secondary'}
                aria-pressed={effets[effet]} onClick={() => modifierEffet(effet)}>
                {EFFETS_FABRIQUE[effet]}
              </Button>
            ))}
          </div>
          {aUnEffet && (
            <div role="group" aria-label="Comparer les deux présentations" className="flex flex-wrap gap-2">
              <Button variant={!avecEffets ? 'primary' : 'secondary'} aria-pressed={!avecEffets}
                onClick={() => changerPresentation(false)}>
                Sans les effets
              </Button>
              <Button variant={avecEffets ? 'primary' : 'secondary'} aria-pressed={avecEffets}
                onClick={() => changerPresentation(true)}>
                Avec les effets
              </Button>
            </div>
          )}
        </Card>
        <div className="space-y-2">
          <PostViral recetteId={scene.id} texte={scene.message}
            titre={avecEffets ? 'Avec les effets' : 'Sans les effets'} {...affichage} />
          <ReadAloudButton text={lireAffirmation(scene.message)} about="l’affirmation du message" />
        </div>
      </div>
      {effetsCompares && (
        <Card tone="raised" className="space-y-3">
          <h2 className="text-[1.15rem] text-ink">{QUESTION_PISTES_FABRIQUE}</h2>
          <p className="reading">{COMPARAISON_FABRIQUE}</p>
          <ReadAloudButton text={COMPARAISON_FABRIQUE} about="la comparaison" />
          <div className="flex flex-wrap gap-2" role="group" aria-label="Pistes de vérification">
            {scene.pistes.map(({ titre }, i) => (
              <Button key={titre} variant={piste === i ? 'primary' : 'secondary'} aria-pressed={piste === i}
                onClick={() => modifier(courant => ({
                  ...courant,
                  piste: i,
                  pistesVues: courant.pistesVues.includes(i) ? courant.pistesVues : [...courant.pistesVues, i],
                }))}>
                {titre}
              </Button>
            ))}
          </div>
          {pisteOuverte && (
            <div className="space-y-2 rounded-card border border-line p-3">
              <p className="reading font-medium" role="status">{pisteOuverte.document} {pisteOuverte.retour}</p>
              <ReadAloudButton text={lirePisteFabrique(pisteOuverte)} about={pisteOuverte.titre} />
            </div>
          )}
          {pisteDirecteVue && !juste && (
            <div className="space-y-3" role="group" aria-label={scene.question}>
              <h3 className="text-[1.1rem] text-ink">{scene.question}</h3>
              <ReadAloudButton text={lireChoixFabrique(scene)} about="la question et les choix" />
              {scene.choix.map((choix, i) => (
                <Choix key={choix} numero={i + 1} onClick={() => repondre(i)}>{choix}</Choix>
              ))}
            </div>
          )}
          {reponse !== null && (
            <div>
              <Retour ton={juste ? 'juste' : 'indice'} titre={juste && !legende ? 'Tu as vérifié l’origine' : juste ? 'Tu as vérifié' : 'Essaie encore'}>
                <p>{juste ? scene.conclusion : scene.aide}</p>
                <ReadAloudButton text={juste ? scene.conclusion : scene.aide} about="le retour" />
              </Retour>
            </div>
          )}
          {juste && (
            <section className="space-y-3">
              {doitVerifier && (
                <div className="space-y-3" role="group" aria-label={suiteEnquete.question}>
                  <h3 ref={titreSuite} tabIndex={-1} className="text-[1.1rem] text-ink">{suiteEnquete.question}</h3>
                  {legende && <details className="rounded-card border border-line p-3">
                    <summary className="tap flex min-h-11 cursor-pointer items-center font-medium">Relire la fiche du musée des Traversées</summary>
                    <p className="reading my-2">{scene.pistes[scene.pisteDirecte].document}</p>
                    <ReadAloudButton text={lirePisteFabrique(scene.pistes[scene.pisteDirecte])} about="la fiche pour choisir la légende" />
                  </details>}
                  <ReadAloudButton text={legende ? lireChoixLegende() : lireChoixEvenementFabrique()}
                    about={legende ? 'les deux légendes proposées' : 'la question sur l’accident et ses choix'} />
                  {reponseSuite !== undefined && (
                    <div ref={retourSuite} tabIndex={-1} role="group" aria-label="Indice" aria-describedby={descriptionSuite}>
                      <Retour ton="indice" titre={legende ? 'Relis la fiche du musée' : 'Relis le document du studio'}>
                        <p id={descriptionSuite}>{suiteEnquete.aide}</p>
                        <ReadAloudButton text={suiteEnquete.aide} about={legende ? 'l’indice sur la légende' : 'le retour sur l’accident'} />
                      </Retour>
                    </div>
                  )}
                  {suiteEnquete.choix.map((choix, i) => (
                    <Choix key={choix} numero={i + 1} pressed={reponseSuite === i}
                      etat={reponseSuite === i ? 'indice' : 'libre'} onClick={() => verifier(i)}>
                      {choix}
                    </Choix>
                  ))}
                </div>
              )}
              {peutAvancer && (
                <div ref={retourSuite} tabIndex={-1} role="group" aria-label={legende ? 'Légende vérifiée' : 'Conclusion'} aria-describedby={descriptionSuite}>
                  {legende ? <div className="space-y-3">
                    <div className="space-y-1">
                      <h3 className="font-medium">Le message d’origine</h3>
                      <blockquote className="reading">{scene.message}</blockquote>
                      <ReadAloudButton text={lireAffirmation(scene.message)} about="le message d’origine" />
                    </div>
                    <figure aria-label="Ton brouillon pour le journal de la classe" className="space-y-2 rounded-card border border-line p-3">
                      <h3 className="font-medium">Ton brouillon pour le journal de la classe</h3>
                      <SceneFaux scene="tablette" passagers />
                      <figcaption id={descriptionSuite} className="reading">
                        <p>{scene.editionLegende.choix[scene.editionLegende.bonneReponse]}</p>
                        <p className="mt-1 text-sm text-ink-soft">{scene.editionLegende.source}</p>
                      </figcaption>
                    </figure>
                    <ReadAloudButton text={lireBrouillonLegende()} about="la légende de ton brouillon" />
                  </div> : <Retour ton="juste" titre="Ce que tu sais">
                    <p id={descriptionSuite}>{scene.verificationEvenement.conclusion}</p>
                    <ReadAloudButton text={scene.verificationEvenement.conclusion} about="le retour sur l’accident" />
                  </Retour>}
                </div>
              )}
            </section>
          )}
          {peutAvancer && (
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="lg" iconRight={<ArrowRight />} onClick={suite} sound="step">
                {index + 1 >= total ? 'Poser le tampon' : 'Autre publication'}
              </Button>
              <ButtonLink href="/hors-piste/detective/phares" variant="secondary" size="lg">Tester avec les 3 phares</ButtonLink>
            </div>
          )}
        </Card>
      )}
    </DossierShell>
  );
}
