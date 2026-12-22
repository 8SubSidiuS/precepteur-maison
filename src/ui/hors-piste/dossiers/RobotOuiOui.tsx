'use client';

import { ArrowRight, Send } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { findFlatteryCues } from '@/engines/critical-ai/zero-sycophancy-fsm';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useEnterKey, useFocusOnMount } from '@/ui/bienvenue/keys';
import { Button, Card, Eyebrow, ReadAloudButton } from '@/ui/kit';
import { DossierShell, FinDossier, useManches } from '../DossierShell';
import { Robot } from '../Robot';
import { useHorsPiste } from '../progression';
import { Choix, Retour, useFete } from '../ui';
import {
  accordPrevision, AVIS, COMPARAISON, ENQUETES_ROBOT, INDICE_COMPARAISON, lectureComparaison, lecturePrevision,
  LECTURE_QUESTION_COMPARAISON, QUESTION_COMPARAISON, REPONSES_ROBOT, reprendreRobot,
  type BrouillonRobot, type Comparaison, type EnqueteRobot, type Verdict,
} from './enquetes-robot';

const EXEMPLE_FLATTERIE = 'Tu as tout à fait raison ! Quelle idée géniale ! Donc le périmètre vaut 142,5 m.';

function DetecteurFlatterie() {
  const [texte, setTexte] = useState(EXEMPLE_FLATTERIE);
  const [formules, setFormules] = useState<string[] | null>(null);
  return (
    <Card tone="plain" className="space-y-3">
      <h2 className="text-[1.15rem] text-ink">Le détecteur de compliments creux</h2>
      <p className="reading text-[0.95rem] text-ink-soft">
        Lis la réponse ou colle ton texte. Quels mots te donnent envie de croire le robot ?
      </p>
      <label className="block">
        <span className="sr-only">Réponse du robot à tester</span>
        <textarea
          rows={2}
          value={texte}
          onChange={(e) => { setTexte(e.target.value); setFormules(null); }}
          className="w-full rounded-card border-2 border-line bg-raised p-3 text-[1rem] text-ink focus:border-accent"
        />
      </label>
      <Button disabled={!texte.trim()} onClick={() => setFormules(findFlatteryCues(texte))}>Repérer les formules</Button>
      {formules && <Retour ton="info" titre="Ce que le détecteur a trouvé">
        {formules.length > 0 ? (
          <ul className="list-disc pl-5">{formules.map((formule, i) => <li key={i}>« {formule} »</li>)}</ul>
        ) : <p>Le détecteur reconnaît quelques formules. Il n’en a trouvé aucune ici.</p>}
        <p>Choisis une affirmation du robot. Quelle observation ou quel document t’aiderait à la vérifier ?</p>
      </Retour>}
    </Card>
  );
}

const VERDICTS: { id: Verdict; libelle: string }[] = [
  { id: 'confirme', libelle: 'L’idée tient' },
  { id: 'contredit', libelle: 'L’idée ne tient pas' },
  { id: 'insuffisant', libelle: 'Il manque une preuve' },
];

function Enquete({ scene, manche, profil, onSuite, derniere }: {
  scene: EnqueteRobot;
  manche: number;
  profil: string | null;
  onSuite: () => void;
  derniere: boolean;
}) {
  const sauvegarde = useHorsPiste(s => s.brouillonRobot);
  const brouillon = reprendreRobot(sauvegarde, manche);
  const { avis, robotInterroge, observation, prevision, comparaison, verdict } = brouillon ?? {};
  const choixPrevision = observation === 'preuve' && prevision === undefined;
  const attendu = accordPrevision(scene, prevision);
  const choixComparaison = observation === 'preuve' && attendu !== null && comparaison !== attendu;
  const resultatVisible = Boolean(observation) && !choixPrevision;
  const peutJuger = resultatVisible && !choixComparaison;
  const avantApres = observation === 'preuve' && prevision !== undefined ? lectureComparaison(scene, prevision) : null;
  const { fete, element: feteElement } = useFete();
  const descriptionRobot = useId();
  const titre = useFocusOnMount<HTMLHeadingElement>(Boolean(robotInterroge));
  const titrePrevision = useFocusOnMount<HTMLHeadingElement>(choixPrevision);
  const resultatRef = useFocusOnMount<HTMLDivElement>(resultatVisible);
  const titreVerdict = useFocusOnMount<HTMLHeadingElement>(peutJuger && observation === 'preuve' && comparaison !== undefined);
  const resolu = observation === 'preuve' && verdict === scene.preuve.verdict;
  const retourRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (resolu) retourRef.current?.focus();
  }, [resolu]);

  function sauver(patch: Partial<BrouillonRobot>) {
    const store = useHorsPiste.getState();
    const premierAvis = patch.avis ?? avis;
    if (!premierAvis || !profil || useFamilyStore.getState().activeProfileId !== profil || store.brouillonRobot !== sauvegarde) return;
    store.sauverBrouillonRobot({ ...brouillon, ...patch, manche, avis: premierAvis });
  }
  const interroger = () => sauver({ robotInterroge: true });
  const peutInterroger = Boolean(avis) && !robotInterroge;
  useEnterKey(interroger, peutInterroger);
  const indices = scene.preuveEnPremier ? (['preuve', 'echo'] as const) : (['echo', 'preuve'] as const);

  const examiner = (cible: 'echo' | 'preuve') => {
    if (observation === cible) return;
    sauver({ observation: cible, verdict: undefined });
  };

  const juger = (choix: Verdict) => {
    if (!peutJuger) return;
    sauver({ verdict: choix });
    if (observation === 'preuve' && choix === scene.preuve.verdict) fete('Enquête vérifiée !');
  };

  return (
    <Card tone="raised" className="space-y-5 p-6">
      <Eyebrow>{scene.titre} · Enquête imaginaire</Eyebrow>
      <div className="flex flex-wrap items-start gap-2">
        <p className="reading text-[1.1rem] text-ink">{scene.idee}</p>
        <ReadAloudButton text={scene.idee} about="l’idée à tester" />
      </div>

      {!robotInterroge ? (
        <>
          <Eyebrow>Étape 1 sur 3 · Ton premier avis</Eyebrow>
          <h2 className="font-display text-[1.15rem] text-ink">À première vue, qu’en penses-tu ?</h2>
          <div className="space-y-2" role="group" aria-label="Ton premier avis">
            {AVIS.map((choix) => (
              <Choix key={choix} pressed={avis === choix} etat={avis === choix ? 'choisi' : 'libre'} onClick={() => sauver({ avis: choix })}>
                {choix}
              </Choix>
            ))}
          </div>
          <Button variant="primary" size="lg" icon={<Send />} hint={peutInterroger ? 'Entrée' : undefined} disabled={!peutInterroger} onClick={interroger}>
            Demande au robot
          </Button>
        </>
      ) : (
        <>
          <p className="text-[0.95rem] text-ink-soft">Ton premier avis · {avis}</p>
          <div className="hp-fiche flex items-center gap-3 rounded-card border border-wax/40 bg-wax-soft px-4 py-3">
            <Robot humeur="flatteur" className="w-14 shrink-0" />
            <p id={descriptionRobot} className="reading text-ink"><strong>Le robot répond.</strong> « {avis && REPONSES_ROBOT[avis]} »</p>
          </div>
          {avis && <ReadAloudButton text={REPONSES_ROBOT[avis]} about="la réponse du robot" />}
          <p className="rounded-card bg-bg px-3 py-2 text-[0.92rem] text-ink-soft">
            <strong className="text-ink">Pourquoi va-t-il dans ton sens ?</strong> Un robot flatteur cherche à te faire plaisir : il approuve ton avis sans vérifier dans le réel.
          </p>
          <Eyebrow>Étape 2 sur 3 · Choisir un test</Eyebrow>
          <h2 ref={titre} tabIndex={-1} aria-describedby={descriptionRobot} className="font-display text-[1.15rem] text-ink">Que veux-tu examiner ?</h2>
          <div className="space-y-2" role="group" aria-label="Les vérifications possibles">
            {indices.map((cible) => (
              <Choix key={cible} pressed={observation === cible} etat={observation === cible ? 'choisi' : 'libre'}
                disabled={resolu} onClick={() => examiner(cible)}>
                {scene[cible].action}
              </Choix>
            ))}
          </div>
          {choixPrevision && (
            <div className="space-y-2" role="group" aria-label="Ta prévision">
              <h3 ref={titrePrevision} tabIndex={-1} className="font-display text-[1.08rem]">{scene.prevision.question}</h3>
              <ReadAloudButton text={lecturePrevision(scene)} about="les prévisions possibles" />
              {([0, 1, 2] as const).map(i => (
                <Choix key={i} onClick={() => sauver({ prevision: i })}>{scene.prevision.choix[i]}</Choix>
              ))}
            </div>
          )}
          {resultatVisible && observation && (
            <div ref={resultatRef} tabIndex={-1} role="group" aria-label={avantApres ? 'Ta prévision et le résultat' : 'Observation'}
              aria-describedby={avantApres ? descriptionRobot + '-prevision ' + descriptionRobot + '-resultat' : descriptionRobot + '-resultat'}
              className="space-y-3">
              {observation === 'preuve' && prevision !== undefined && (
                <div className="rounded-card border border-line p-3">
                  <p className="font-medium">Ta prévision</p>
                  <p id={descriptionRobot + '-prevision'} className="reading">{scene.prevision.choix[prevision]}</p>
                </div>
              )}
              <Retour ton="info" titre="Ce que tu observes">
                <p id={descriptionRobot + '-resultat'}>{scene[observation].resultat}</p>
              </Retour>
              {avantApres
                ? <ReadAloudButton text={avantApres} about="ta prévision et le résultat" />
                : <ReadAloudButton text={scene[observation].resultat} about="le résultat de la vérification" />}
            </div>
          )}
          {choixComparaison && (
            <div className="space-y-2" role="group" aria-label="Comparer ta prévision">
              <h3 className="font-display text-[1.08rem]">{QUESTION_COMPARAISON}</h3>
              <ReadAloudButton text={LECTURE_QUESTION_COMPARAISON} about="la question de comparaison" />
              {(Object.keys(COMPARAISON) as Comparaison[]).map(id => (
                <Choix key={id} pressed={comparaison === id} etat={comparaison === id ? 'indice' : 'libre'}
                  onClick={() => sauver({ comparaison: id })}>{COMPARAISON[id]}</Choix>
              ))}
              {comparaison && <Retour ton="indice">
                <p>{INDICE_COMPARAISON}</p>
                <ReadAloudButton text={INDICE_COMPARAISON} about="l’indice sur ta prévision" />
              </Retour>}
            </div>
          )}
          {peutJuger && (
            <>
              {observation === 'preuve' && comparaison && <p className="text-ink-soft">Ta comparaison · {COMPARAISON[comparaison]}</p>}
              <Eyebrow>Étape 3 sur 3 · Ton verdict</Eyebrow>
              <h3 ref={titreVerdict} tabIndex={-1} aria-describedby={descriptionRobot + '-idee'}
                className="font-display text-[1.08rem] text-ink">Que te permet de dire cet indice ?</h3>
              <div className="space-y-2">
                <p id={descriptionRobot + '-idee'} className="reading">L’idée à vérifier · {scene.idee}</p>
                <ReadAloudButton text={scene.idee} about="l’idée à vérifier avant ton verdict" />
              </div>
              <div className="space-y-2" role="group" aria-label="Ton verdict après vérification">
                {VERDICTS.map(({ id, libelle }) => (
                  <Choix key={id} pressed={verdict === id}
                    etat={verdict === id ? (resolu ? 'juste' : 'choisi') : 'libre'}
                    disabled={resolu} onClick={() => juger(id)}>
                    {libelle}
                  </Choix>
                ))}
              </div>
            </>
          )}
          {verdict && (
            <div ref={retourRef} tabIndex={-1}>
              <Retour ton={resolu ? 'juste' : 'indice'} titre={resolu ? 'Tu as vérifié l’idée' : 'À toi de poursuivre'}>
                {observation === 'echo' ? (
                  <>
                    <p>{verdict === 'insuffisant' ? 'Exact, il manque une preuve.' : 'Cet indice ne suffit pas pour trancher.'}</p>
                    <p>{scene.echo.retour} Essaie l’autre vérification.</p>
                  </>
                ) : (
                  <>
                    <p>{resolu ? scene.preuve.retour : scene.indice}</p>
                    {!resolu && <p>Relis l’observation, puis essaie un autre verdict.</p>}
                  </>
                )}
              </Retour>
              <ReadAloudButton text={observation === 'echo' ? scene.echo.retour : resolu ? scene.preuve.retour : scene.indice} about="le verdict" />
            </div>
          )}
          {resolu && (
            <Button variant="primary" size="lg" iconRight={<ArrowRight />} onClick={() => {
              const courant = reprendreRobot(useHorsPiste.getState().brouillonRobot, manche);
              if (courant?.observation === 'preuve' && courant.verdict === scene.preuve.verdict) onSuite();
            }} sound="step">
              {derniere ? 'Poser le tampon' : 'Autre idée à tester'}
            </Button>
          )}
        </>
      )}
      {feteElement}
    </Card>
  );
}

export function RobotOuiOui() {
  const profil = useFamilyStore(s => s.activeProfileId);
  return <DossierRobot key={profil} profil={profil} />;
}

function DossierRobot({ profil }: { profil: string | null }) {
  const { index, total, termine, avancer, rejouer } = useManches('robot', true);
  const [outil, setOutil] = useState(false);

  if (termine) {
    return (
      <DossierShell id="robot" index={index} total={total} termine>
        <FinDossier
          id="robot"
          phrase="Quand le robot te donne raison, essaie cette question : « Quel test pourrait montrer que je me trompe ? » Regarde le résultat avant de décider."
          onRejouer={() => {
            setOutil(false);
            rejouer();
          }}
        />
        <div>
          <Button variant="secondary" size="md" onClick={() => setOutil((o) => !o)} aria-expanded={outil}>
            {outil ? 'Cacher le détecteur' : 'Essayer le détecteur de compliments creux'}
          </Button>
        </div>
        {outil ? <DetecteurFlatterie /> : null}
      </DossierShell>
    );
  }

  return (
    <DossierShell id="robot" index={index} total={total} termine={false}>
      <Enquete
        key={index}
        profil={profil}
        manche={index}
        scene={ENQUETES_ROBOT[Math.min(index, ENQUETES_ROBOT.length - 1)]}
        onSuite={avancer}
        derniere={index + 1 >= total}
      />
    </DossierShell>
  );
}
