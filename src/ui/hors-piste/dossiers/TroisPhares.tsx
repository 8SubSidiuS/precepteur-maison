'use client';

import { ArrowRight, ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { isSheetOpen, useFocusOnMount } from '@/ui/bienvenue/keys';
import { useUiSound } from '@/ui/hooks';
import { Button, Card, Eyebrow, ReadAloudButton } from '@/ui/kit';
import { DossierShell, FinDossier, useManches } from '../DossierShell';
import { useHorsPiste, type BrouillonPhares } from '../progression';
import { Choix, Retour, useTouchesChiffres } from '../ui';
import {
  CONSIGNE_PISTES, CONSIGNE_TRAJET, CONSIGNE_VERDICT, ENQUETES_MEDIAS, INDICE_PISTES, INDICE_TRAJET,
  lectureChoixMedia, lectureConsigneParc, lectureDeLaPiece, lectureMiseAJourInitiale, lectureRecitsParc, lectureReponseEcole, lecturesDuSignal,
  MISE_A_JOUR_ECOLE, ORIGINES_PARC, pistesSuffisantes, PREUVE_TRAJET, reprendrePhares, temoinsParcTrouves,
  type EtapeMedia, type PieceMedia,
} from './enquetes-medias';

import { ComparaisonParc } from './ComparaisonParc';

const SIGNAUX = ['Faire une pause', 'Trouver l’origine', 'Décider quoi dire'];
const LANTERNES = [{ x: 16.3, y: 31 }, { x: 48.3, y: 19.5 }, { x: 81.9, y: 21.5 }];

export function TroisPhares() {
  const profil = useFamilyStore(s => s.activeProfileId);
  return <ParcoursPhares key={profil} profil={profil} />;
}

function ParcoursPhares({ profil }: { profil: string | null }) {
  const { index, total, termine, avancer, rejouer } = useManches('phares', true);
  const play = useUiSound();
  const idPistes = useId();
  const [peintureDisponible, setPeintureDisponible] = useState(true);
  const titreSignal = useRef<HTMLHeadingElement>(null);
  const reponseEcole = useRef<HTMLHeadingElement>(null);
  const retourReussi = useRef<HTMLDivElement>(null);
  const aAvance = useRef(false);
  const enquete = ENQUETES_MEDIAS[Math.min(index, ENQUETES_MEDIAS.length - 1)];
  const brouillonPhares = useHorsPiste(s => s.brouillonPhares);
  const brouillon = reprendrePhares(brouillonPhares, index) ?? { manche: index, signal: 0 as const, pistes: [] };
  const { signal: courant, pistes: pistesVues, pisteOuverte, miseAJour } = brouillon;
  const verdictVideo = enquete.etapes[2];
  const chercheTrajet = index === 0 && courant === 2 && brouillon.reponse === verdictVideo.juste;
  const reponse = (chercheTrajet ? brouillon.trajet : brouillon.reponse) ?? null;
  const sauver = (patch: Partial<BrouillonPhares>) => {
    if (!profil || useFamilyStore.getState().activeProfileId !== profil) return;
    useHorsPiste.getState().sauverBrouillonPhares({ ...brouillon, ...patch });
  };
  const etape = chercheTrajet ? PREUVE_TRAJET : enquete.etapes[courant];
  const juste = reponse === etape.juste;
  const auParc = index === 1 && courant === 1 && juste;
  const signalExamine = juste && (!auParc || temoinsParcTrouves(brouillon.temoinsParc));
  const { message, consigne, avecChoix } = lecturesDuSignal(enquete, courant);
  const questionLue = chercheTrajet ? lectureChoixMedia(etape) : avecChoix;
  const recherche = courant === 1;
  const peutRepondre = chercheTrajet ? pisteOuverte === 'recoupement' || reponse !== null : !recherche || pistesSuffisantes(pistesVues);
  const rechercheDePistes = chercheTrajet ? CONSIGNE_TRAJET : recherche ? consigne : CONSIGNE_VERDICT;
  const manqueOrigine = recherche && !peutRepondre && pistesVues.length >= 2;
  const indicePiste = manqueOrigine ? INDICE_PISTES : chercheTrajet && pisteOuverte && !peutRepondre ? INDICE_TRAJET : null;
  const avecMiseAJour = index === 1 && courant === 2 && juste;
  const fermetureConfirmee = miseAJour?.fermeture === MISE_A_JOUR_ECOLE.fermeture.juste;
  const verdictAudioJuste = miseAJour?.audio === MISE_A_JOUR_ECOLE.audio.juste;
  const { fermeture, audio } = MISE_A_JOUR_ECOLE;
  const consigneActive = chercheTrajet ? (peutRepondre ? questionLue : indicePiste ?? CONSIGNE_TRAJET) : consigne;
  let lecture = reponse === null ? consigneActive : juste ? etape.retour : etape.aide;
  if (auParc) {
    lecture = !brouillon.temoinsParc?.verifie ? [lectureConsigneParc(), lectureRecitsParc()].join(' ')
      : signalExamine ? ORIGINES_PARC.retour : ORIGINES_PARC.aide;
  }
  if (miseAJour) {
    if (miseAJour.fermeture === undefined) lecture = lectureMiseAJourInitiale();
    else if (!fermetureConfirmee) lecture = fermeture.aide;
    else if (miseAJour.audio === undefined) lecture = lectureChoixMedia(audio);
    else lecture = verdictAudioJuste ? audio.retour : audio.aide;
  }

  const repondre = (choix: number) => {
    if ((choix !== 0 && choix !== 1) || !peutRepondre || isSheetOpen()) return;
    if (chercheTrajet) sauver({ trajet: choix });
    else if (index === 0 && courant === 2 && choix === verdictVideo.juste) {
      aAvance.current = true;
      sauver({ reponse: choix, pisteOuverte: null });
    } else sauver({ reponse: choix });
    play(choix === etape.juste ? 'unlock' : 'soft');
  };
  useTouchesChiffres(2, repondre, !termine && !juste && peutRepondre);

  const ecoleContactee = miseAJour !== undefined;
  useEffect(() => {
    if (ecoleContactee) reponseEcole.current?.focus();
    else if (juste) retourReussi.current?.focus();
  }, [ecoleContactee, juste]);

  useEffect(() => {
    if (aAvance.current) titreSignal.current?.focus();
  }, [courant, index, chercheTrajet]);

  const ouvrirPiste = (nature: PieceMedia['nature']) => {
    sauver({
      pisteOuverte: pisteOuverte === nature ? null : nature,
      pistes: pistesVues.includes(nature) ? pistesVues : [...pistesVues, nature],
    });
  };

  const suite = () => {
    if (auParc && !temoinsParcTrouves(reprendrePhares(useHorsPiste.getState().brouillonPhares, index)?.temoinsParc)) return;
    aAvance.current = true;
    if (courant === 2) {
      if (index === 0 && reprendrePhares(useHorsPiste.getState().brouillonPhares, index)?.trajet !== PREUVE_TRAJET.juste) return;
      avancer();
      return;
    }
    sauver({ signal: courant === 0 ? 1 : 2, reponse: null, pisteOuverte: null });
  };

  if (termine) {
    return (
      <DossierShell id="phares" index={index} total={total} termine>
        <FinDossier
          id="phares"
          phrase="Fais une pause, cherche d’où vient le message et vérifie son histoire. Tu peux dire « je ne sais pas encore » et attendre avant de partager."
          onRejouer={rejouer}
        />
      </DossierShell>
    );
  }

  return (
    <DossierShell id="phares" index={index} total={total} termine={false} sansRoute>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <Card tone="raised" className="space-y-3">
          <Eyebrow>Message inventé pour le jeu</Eyebrow>
          <h2 className="text-[1.2rem] text-ink">{enquete.media}</h2>
          <p className="reading">{enquete.publication}</p>
          <p className="text-ink-soft">{enquete.compte}</p>
          <ReadAloudButton
            text={message}
            about="le message"
          />
        </Card>

        <div className="space-y-4">
          <Card tone="sea" className="p-4">
            {peintureDisponible && (
              <div className="hp-vue-phares" aria-hidden="true">
                <img src="/illustrations/gouache-v1/hp-vigie.webp" alt="" width={900} height={300}
                  onError={() => setPeintureDisponible(false)} />
                {LANTERNES.map(({ x, y }, i) => {
                  const eclaire = i < courant || (i === courant && signalExamine);
                  return (
                    <span key={i} className="hp-lanterne" data-examine={eclaire}
                      style={{ left: `${x}%`, top: `${y}%`, opacity: eclaire ? 1 : 0 }} />
                  );
                })}
              </div>
            )}
            <ol className="grid grid-cols-3 gap-2 pt-2" aria-label="Les trois signaux">
              {SIGNAUX.map((nom, i) => {
                const eclaire = i < courant || (i === courant && signalExamine);
                return (
                  <li key={nom} aria-current={i === courant ? 'step' : undefined}
                    className="hp-signal flex flex-col items-center gap-1 text-center">
                    <span className="text-[0.78rem] font-semibold leading-tight text-ink">{i + 1}. {nom}</span>
                    <span className="text-xs text-ink-soft">{eclaire ? 'Examiné' : i === courant ? 'À examiner' : 'En attente'}</span>
                  </li>
                );
              })}
            </ol>
          </Card>

          <Card tone="raised" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Eyebrow>Signal {courant + 1} sur 3</Eyebrow>
              {!termine && <ReadAloudButton key={lecture} text={lecture} about="ce signal" />}
            </div>
            {auParc && brouillon.temoinsParc ? <ComparaisonParc essai={brouillon.temoinsParc}
              sauver={temoinsParc => sauver({ temoinsParc })} /> : <>
            {chercheTrajet && (
              <div className="space-y-2">
                <p className="reading">{verdictVideo.retour}</p>
                <ReadAloudButton text={verdictVideo.retour} about="l’origine de la vidéo" />
              </div>
            )}
            <h2 ref={titreSignal} tabIndex={-1} className="text-[1.2rem] text-ink">
              {chercheTrajet ? 'Une question de ton amie' : recherche ? 'Où veux-tu chercher ?' : etape.question}
            </h2>
            {courant > 0 && (
              <div className="space-y-3">
                {recherche && <p className="reading">{enquete.piste} {CONSIGNE_PISTES}</p>}
                {!recherche && <p className="reading">{rechercheDePistes}</p>}
                <ReadAloudButton text={rechercheDePistes} about="la recherche de pistes" />
                <ul className="space-y-2" aria-label="Les pistes de l’enquête">
                  {enquete.pieces.map(piece => {
                    const ouverte = pisteOuverte === piece.nature;
                    const vue = pistesVues.includes(piece.nature);
                    const id = `${idPistes}-${piece.nature}`;
                    const extrait = recherche && peutRepondre && vue ? piece.extrait : undefined;
                    return (
                      <li key={piece.nature} className="rounded-card border border-line">
                        <button
                          type="button"
                          aria-expanded={ouverte}
                          aria-controls={id}
                          className="tap flex min-h-11 w-full items-center gap-2 rounded-card px-3 py-2 text-left"
                          onClick={() => ouvrirPiste(piece.nature)}
                        >
                          <span className="min-w-0 flex-1 break-words font-medium">{piece.titre}</span>
                          {vue && <span className="text-xs text-ink-soft">Vue</span>}
                          <ChevronDown aria-hidden="true" className={ouverte ? 'size-4 shrink-0 rotate-180' : 'size-4 shrink-0'} />
                        </button>
                        <div id={id} hidden={!ouverte} className="space-y-2 border-t border-line p-3">
                          {ouverte && (
                            <>
                              <p className="text-sm font-semibold text-ink">{piece.provenance}</p>
                              <p className="reading text-ink">{piece.texte}{piece.extrait && <> <strong>{piece.extrait}</strong></>}</p>
                              <ReadAloudButton text={lectureDeLaPiece(piece)} about={piece.titre} />
                            </>
                          )}
                        </div>
                        {!ouverte && extrait && (
                          <div className="space-y-2 border-t border-line p-3">
                            <p className="reading font-semibold text-ink">{extrait}</p>
                            <ReadAloudButton text={extrait} about={piece.titre} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {indicePiste && (
                  <Retour ton="indice">
                    <p>{indicePiste}</p>
                    <ReadAloudButton text={indicePiste} about={chercheTrajet ? 'l’indice sur les trajets' : 'l’indice sur l’origine'} />
                  </Retour>
                )}
              </div>
            )}
            {!juste && peutRepondre && (
              <div className="space-y-2">
                {(recherche || chercheTrajet) && <h3 className="text-[1.05rem] text-ink">{etape.question}</h3>}
                <ReadAloudButton text={questionLue} about="la question et les choix" />
              </div>
            )}
            {!juste && peutRepondre && (
              <div className="space-y-2.5" role="group" aria-label="Ta réponse">
                {etape.choix.map((choix, i) => (
                  <Choix key={choix} numero={i + 1} etat={reponse === i ? 'indice' : 'libre'}
                    pressed={reponse === i} onClick={() => repondre(i)}>{choix}</Choix>
                ))}
              </div>
            )}
            {reponse !== null && (
              <div ref={juste ? retourReussi : undefined} tabIndex={juste ? -1 : undefined}>
                <Retour ton={juste ? 'juste' : 'indice'} titre={juste ? 'Tu peux avancer' : 'Essaie encore'}>
                  <p>{juste ? etape.retour : etape.aide}</p>
                  <ReadAloudButton text={juste ? etape.retour : etape.aide} about="le retour" />
                </Retour>
              </div>
            )}
            </>}
            {avecMiseAJour && !miseAJour && (
              <Button variant="secondary" size="lg" onClick={() => sauver({ miseAJour: {} })}>
                Demander à l’école
              </Button>
            )}
            {avecMiseAJour && miseAJour && (
              <section className="space-y-4 rounded-card border border-line bg-bg p-4">
                <h3 ref={reponseEcole} tabIndex={-1} className="text-[1.05rem] text-ink">La réponse de l’école</h3>
                <p className="text-sm text-ink-soft">Message inventé pour le jeu.</p>
                <p className="reading text-ink">{MISE_A_JOUR_ECOLE.provenance}</p>
                <p className="reading font-semibold text-ink">{MISE_A_JOUR_ECOLE.message}</p>
                <ReadAloudButton text={lectureReponseEcole()} about="la réponse de l’école" />
                <QuestionEcole
                  etape={fermeture}
                  reponse={miseAJour.fermeture}
                  demander={fermeture => sauver({ miseAJour: { fermeture } })}
                />
                {fermetureConfirmee && (
                  <QuestionEcole
                    etape={audio}
                    reponse={miseAJour.audio}
                    demander={audio => sauver({ miseAJour: { ...miseAJour, audio } })}
                    focus
                  />
                )}
              </section>
            )}
            {signalExamine && (!miseAJour || verdictAudioJuste) && (
              <div className="space-y-2">
                {avecMiseAJour && !miseAJour && <p className="text-sm text-ink-soft">Tu peux aussi attendre sans partager.</p>}
                <Button variant="primary" size="lg" iconRight={<ArrowRight />} onClick={suite} sound="step">
                  {courant < SIGNAUX.length - 1 ? 'Signal suivant' : index + 1 < total ? 'Autre message' : 'Poser le tampon'}
                </Button>
              </div>
            )}
            {avecMiseAJour && miseAJour && !verdictAudioJuste && (
              <Button variant="ghost" onClick={suite}>Attendre sans partager et terminer</Button>
            )}
          </Card>
        </div>
      </div>
    </DossierShell>
  );
}


function QuestionEcole({ etape, reponse, demander, focus = false }: {
  etape: EtapeMedia;
  reponse: 0 | 1 | undefined;
  demander: (reponse: 0 | 1) => void;
  focus?: boolean;
}) {
  const id = useId();
  const juste = reponse === etape.juste;
  const retour = reponse === undefined ? null : juste ? etape.retour : etape.aide;
  const titre = useFocusOnMount<HTMLHeadingElement>(focus && !juste);
  const resultat = useFocusOnMount<HTMLDivElement>(retour !== null && (!juste || focus));
  const idRetour = `${id}-retour`;
  return (
    <div className="space-y-2" role="group" aria-labelledby={id}>
      <h4 id={id} ref={titre} tabIndex={-1} className="font-medium text-ink">{etape.question}</h4>
      <ReadAloudButton text={lectureChoixMedia(etape)} about={etape.question} />
      {retour && (
        <div ref={resultat} tabIndex={-1} role="group" aria-label={juste ? 'Résultat' : 'Indice'} aria-describedby={idRetour}>
          <Retour ton={juste ? 'juste' : 'indice'}>
            <p id={idRetour}>{retour}</p>
            <ReadAloudButton text={retour} about={etape.question} label={juste ? 'Lire le résultat' : 'Lire l’indice'} />
          </Retour>
        </div>
      )}
      {!juste && ([0, 1] as const).map((choix) => (
        <Choix key={choix} etat={reponse === choix ? 'indice' : 'libre'} pressed={reponse === choix}
          onClick={() => demander(choix)}>
          {etape.choix[choix]}
        </Choix>
      ))}
    </div>
  );
}
