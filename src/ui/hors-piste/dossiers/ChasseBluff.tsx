'use client';

/**
 * Dossier « Chasse au bluff » (ancien onglet « Glitches F6 »).
 * Annonce loyale → texte sérieux qui contient un bluff → gros bouton (ou touche F6, écoutée ici,
 * sans télécommande) → l’enfant montre le passage qui cloche. Le texte reste disponible jusqu’à ce que l’enfant
 * choisisse un passage ou demande une explication.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CONTROLLED_GLITCHES_CATALOG,
  evaluateGlitchInjectionSafety,
} from '@/engines/critical-ai/glitch-injector';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { useEnterKey, useFocusOnMount } from '@/ui/bienvenue/keys';
import { Button, ButtonLink, Card, Chip, CompanionSays, ReadAloudButton } from '@/ui/kit';
import { PICTOS } from '@/ui/pictos';
import { DossierShell, FinDossier, useManches } from '../DossierShell';
import { FicheDuJeu } from '../FicheDuJeu';
import { reprendreBluff, useHorsPiste, type BrouillonBluff } from '../progression';
import { decouperEnMorceaux } from '../texte';
import { Choix, Retour, TexteSurligne, useFete, useTexte, useTouchesChiffres } from '../ui';
import {
  lireBilanPreuveBluff, lireQuestionPreuveBluff, phrasesDeLaFiche,
} from './preuve-bluff';

const GLITCHES = Object.values(CONTROLLED_GLITCHES_CATALOG);

/** Deuxième indice, selon le genre de bluff (jamais la réponse). */
const INDICES: Record<(typeof GLITCHES)[number]['category'], string> = {
  PLAUSIBLE_HISTORICAL_OR_TEXT_HALLUCINATION: 'Pense à l’époque : est-ce que ça existait déjà ?',
  MAGNITUDE_PHYSICAL_ILLUSION: 'Regarde les chiffres : un seul est impossible dans la vraie vie.',
  FAKE_OR_CONTRADICTORY_SOURCE: 'Vérifie la citation : est-ce que le texte source dit vraiment ça ?',
};

const nouveauBrouillon = (manche: number): BrouillonBluff =>
  ({ manche, phase: 'lecture', ecartes: [], preuveEcartee: null });

export function ChasseBluff() {
  const profil = useFamilyStore(s => s.activeProfileId);
  return <DossierBluff key={profil} profil={profil} />;
}

function DossierBluff({ profil }: { profil: string | null }) {
  const { index, total, termine, avancer, rejouer } = useManches('bluff', true);
  const byAge = useByAge();
  const { maxChoices } = useAgeUi();
  const t = useTexte();
  const { fete, element: feteElement } = useFete();

  const recordGlitchResolution = usePrecepteurStore((s) => s.recordGlitchResolution);
  const energie = usePrecepteurStore((s) => s.situationalContextCt.inferredEnergyScore);
  const fatigue = usePrecepteurStore((s) => s.eveningFatigueDecision.action);
  const quarantaine = usePrecepteurStore((s) => s.isSessionQuarantinedOutlier);

  const sauvegarde = useHorsPiste(s => s.brouillonBluff);
  const brouillon = reprendreBluff(sauvegarde, index);
  const { phase, ecartes, preuveEcartee } = brouillon ?? { phase: 'intro', ecartes: [], preuveEcartee: null };
  const [forcer, setForcer] = useState(false);
  const titrePreuve = useFocusOnMount<HTMLHeadingElement>(phase === 'preuve');
  const resultatPreuve = useFocusOnMount<HTMLDivElement>(phase === 'gagne');

  const glitch = GLITCHES[Math.min(index, GLITCHES.length - 1)];
  const texte = t(glitch.injectedTextWithSabotage);
  const phrasesSource = useMemo(() => phrasesDeLaFiche(glitch.sourceExcerpt), [glitch]);
  const morceaux = useMemo(
    () => decouperEnMorceaux(texte, glitch.sabotagedSpanToSpot, maxChoices),
    [texte, glitch.sabotagedSpanToSpot, maxChoices]
  );

  const securite = evaluateGlitchInjectionSafety({
    inferredEnergyScore: energie,
    isEveningFatigueHigh:
      fatigue === 'TRIGGER_60S_MOVEMENT_BREAK' || fatigue === 'TRIGGER_EVENING_CIRCUIT_BREAKER_FAST_LANDING',
    isSessionQuarantinedOutlier: quarantaine,
    isDiscoveringHardConcept: false,
    sessionsSinceLastGlitch: 3,
  });
  const bloque = !securite.canInjectControlledGlitch && !forcer;

  const modifier = useCallback((action: (courant: BrouillonBluff | null) => BrouillonBluff | null) => {
    if (!profil || useFamilyStore.getState().activeProfileId !== profil || termine || bloque) return;
    const store = useHorsPiste.getState();
    const courant = reprendreBluff(store.brouillonBluff, index);
    const suite = action(courant);
    if (suite && suite !== courant) store.sauverBrouillonBluff(suite);
  }, [profil, termine, bloque, index]);

  const demarrer = useCallback(() => modifier(courant => courant ?? nouveauBrouillon(index)), [index, modifier]);
  const alarme = useCallback(() => modifier(courant =>
    courant?.phase === 'lecture' ? { ...courant, phase: 'pointage' } : courant), [modifier]);
  useEffect(() => {
    if (phase !== 'lecture') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'F6') {
        event.preventDefault();
        alarme();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, alarme]);

  const gagner = (courant: BrouillonBluff): BrouillonBluff => {
    fete('Bluff démasqué !');
    return { ...courant, phase: 'gagne' };
  };
  const choisirMorceau = (i: number) => modifier(courant => {
    if (courant?.phase !== 'pointage' || !morceaux[i]) return courant;
    if (morceaux[i].estBluff) return { ...courant, phase: 'preuve' };
    return courant.ecartes.includes(i) ? courant : { ...courant, ecartes: [...courant.ecartes, i] };
  });
  const choisirPreuve = (i: number) => modifier(courant => {
    if (courant?.phase !== 'preuve' || !phrasesSource[i]) return courant;
    return phrasesSource[i] === glitch.sourceEvidence ? gagner(courant) : { ...courant, preuveEcartee: i };
  });
  useTouchesChiffres(morceaux.length, choisirMorceau, !bloque && phase === 'pointage');
  useTouchesChiffres(phrasesSource.length, choisirPreuve, !bloque && phase === 'preuve');
  useEnterKey(demarrer, phase === 'intro' && !termine && !bloque);

  const montrerMoi = () => modifier(courant =>
    courant && courant.phase !== 'gagne' ? { ...courant, phase: 'rembobine' } : courant);

  const suite = () => {
    if (!profil || useFamilyStore.getState().activeProfileId !== profil) return;
    const store = useHorsPiste.getState();
    const courant = reprendreBluff(store.brouillonBluff, index);
    if (courant?.phase !== 'gagne' && courant?.phase !== 'rembobine') return;
    // Une seule observation au passage à la suite. Lire à nouveau ou rejouer ne compte pas deux fois.
    if (!store.resolus.bluff && (store.manches.bluff ?? 0) === index) {
      recordGlitchResolution(courant.phase === 'gagne' && courant.ecartes.length === 0 && courant.preuveEcartee === null);
    }
    avancer();
    if (index + 1 < total) store.sauverBrouillonBluff(nouveauBrouillon(index + 1));
  };

  const libelleAlarme = byAge({
    explorateur: 'C’est faux !',
    aventurier: 'Une erreur ?',
    pilote: 'Je doute',
  });

  // Le moteur nomme le bouton « Tu dis n’importe quoi ! » : chez les 13 ans et plus il s'appelle « Je doute »
  // (comme à la télécommande), et l'annonce doit citer le bouton tel qu'il est écrit à l'écran.
  const annonceMoteur = t(securite.loyalAnnouncementBanner ?? glitch.loyalDetectiveAnnouncement);
  const annonce = byAge({
    explorateur: 'Attention, détective ! Je vais te raconter une histoire. Dedans, une chose est fausse : c’est un bluff. À toi de la trouver !',
    aventurier: annonceMoteur.replace('Tu dis n’importe quoi !', libelleAlarme),
    pilote: annonceMoteur.replace('Tu dis n’importe quoi !', libelleAlarme),
  });

  if (termine) {
    return (
      <DossierShell id="bluff" index={index} total={total} termine>
        <FinDossier
          id="bluff"
          phrase={byAge({
            explorateur: 'Tu peux rouvrir la fiche quand une phrase te fait douter.',
            aventurier: 'Pour vérifier une citation du robot, tu peux retrouver la phrase dans son texte d’origine.',
            pilote: 'Tu peux vérifier un détail, un chiffre ou une citation, même quand le texte paraît convaincant.',
          })}
          onRejouer={rejouer}
        />
        {feteElement}
      </DossierShell>
    );
  }

  if (bloque) {
    return (
      <DossierShell id="bluff" index={index} total={total} termine={false}>
        <Card tone="sea" className="space-y-4">
          <p className="reading text-[1.05rem] text-ink">
            {quarantaine
              ? 'Pas de bluff pour cette séance : on garde cette chasse pour une autre fois.'
              : 'Ce soir, tu as besoin de douceur : pas de bluff caché pour l’instant. Un autre dossier peut te plaire ?'}
          </p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/hors-piste/detective#dossier-bluff" variant="primary" size="lg">
              Choisir un autre dossier
            </ButtonLink>
            {!quarantaine ? (
              <Button variant="secondary" size="lg" onClick={() => setForcer(true)}>
                Jouer quand même
              </Button>
            ) : null}
          </div>
        </Card>
      </DossierShell>
    );
  }

  const resultat = phase === 'gagne' || phase === 'rembobine';

  return (
    <DossierShell id="bluff" index={index} total={total} termine={false}>
      {phase === 'intro' ? (
        <section className="space-y-5">
          <CompanionSays mood="curieux" text={annonce}>
            {annonce}
          </CompanionSays>
          <Button variant="primary" size="xl" hint="Entrée" onClick={demarrer} sound="whoosh">
            C’est parti
          </Button>
        </section>
      ) : (
        <section className="space-y-5" aria-label="Le texte à examiner">
          <Card tone="raised" className="space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Chip tone="lilac" wrap>
                Mode détective : 1 bluff caché
              </Chip>
              <ReadAloudButton text={texte} about="le texte à examiner" />
            </div>

            {phase === 'pointage' ? (
              <div className="space-y-3">
                <p className="font-display text-[1.15rem] text-ink">
                  {byAge({
                    explorateur: 'Touche le morceau qui cloche.',
                    aventurier: 'Bien joué ! Touche le morceau qui cloche.',
                    pilote: 'Désigne le passage faux.',
                  })}
                </p>
                <div className="hp-deposition space-y-2.5">
                  {morceaux.map((morceau, i) => (
                    <Choix
                      key={`${i}-${morceau.texte}`}
                      numero={i + 1}
                      etat={ecartes.includes(i) ? 'indice' : 'libre'}
                      onClick={() => choisirMorceau(i)}
                    >
                      {morceau.texte}
                    </Choix>
                  ))}
                </div>
                {ecartes.length > 0 ? (
                  <Retour ton="indice">
                    <p>{INDICES[glitch.category]}</p>
                  </Retour>
                ) : null}
              </div>
            ) : (
              <p className="reading text-[1.2rem] leading-[1.75] text-ink">
                {resultat || phase === 'preuve' ? <TexteSurligne texte={texte} passage={glitch.sabotagedSpanToSpot} actif /> : texte}
              </p>
            )}
            {phase === 'preuve' ? (
              <section className="space-y-3 rounded-card border border-line p-3">
                <h2 ref={titrePreuve} tabIndex={-1} className="font-display text-[1.15rem] text-ink">{glitch.sourceQuestion}</h2>
                <ReadAloudButton text={lireQuestionPreuveBluff(glitch)} about="la question et les phrases de la fiche" />
                <div className="space-y-2" role="group" aria-label="Les phrases de la fiche du jeu">
                  {phrasesSource.map((phrase, i) => (
                    <Choix key={phrase} numero={i + 1} pressed={preuveEcartee === i}
                      etat={preuveEcartee === i ? 'indice' : 'libre'} onClick={() => choisirPreuve(i)}>
                      {phrase}
                    </Choix>
                  ))}
                </div>
                {preuveEcartee !== null && (
                  <Retour ton="indice">
                    <p>{glitch.sourceHint}</p>
                    <ReadAloudButton text={glitch.sourceHint} about="l’indice de la fiche" />
                  </Retour>
                )}
              </section>
            ) : <FicheDuJeu key={glitch.id} texte={glitch.sourceExcerpt} />}
          </Card>

          {!resultat ? (
            <div className="flex flex-wrap items-center gap-3">
              {phase === 'lecture' && (
                <Button variant="primary" size="xl" icon={PICTOS.f6} hint="F6" onClick={alarme} className="w-full sm:w-auto sm:min-w-[16rem]">
                  {libelleAlarme}
                </Button>
              )}
              <Button variant="secondary" size="lg" onClick={montrerMoi}>
                {phase === 'preuve' ? 'Montre-moi la preuve' : 'Montre-moi le bluff'}
              </Button>
            </div>
          ) : null}

          {phase === 'gagne' ? (
            <div ref={resultatPreuve} tabIndex={-1}>
              <Retour ton="juste" titre="Bluff démasqué">
                <p>{t(glitch.f6VictoryExplanation)}</p>
                <p>
                  <strong>Ce que montre la fiche :</strong> {t(glitch.contradictingDocumentFact)}
                </p>
                <ReadAloudButton text={t(lireBilanPreuveBluff(glitch))}
                  about={glitch.category === 'FAKE_OR_CONTRADICTORY_SOURCE' ? 'la vérification de la citation' : 'la vérification du bluff'} />
              </Retour>
            </div>
          ) : null}

          {phase === 'rembobine' ? (
            <Retour ton="indice" titre="Le bluff était là">
              <p>
                {byAge({
                  explorateur: 'Il était bien caché ! Regarde le passage surligné.',
                  aventurier: 'Il était bien caché, celui-là. Regarde le passage surligné : c’était lui, le bluff.',
                  pilote: 'Voici le passage inventé. Compare-le avec l’explication.',
                })}
              </p>
              <p>
                <strong>Ce que montre la fiche :</strong> {t(glitch.contradictingDocumentFact)}
              </p>
              <ReadAloudButton text={t(glitch.contradictingDocumentFact)} about="la preuve expliquée" />
            </Retour>
          ) : null}

          {resultat ? (
            <Button variant="primary" size="lg" onClick={suite} sound="step">
              {index + 1 >= total ? 'Poser le tampon' : 'Texte suivant'}
            </Button>
          ) : null}
        </section>
      )}
      {feteElement}
    </DossierShell>
  );
}
