'use client';

/** L’enfant compare sa formulation à un exemple, peut la préciser et décide de la garder. */

import { ChevronLeft, Gem, PenLine } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { evaluateWithDoubleSieve, type DoubleSieveEvaluationResult } from '@/engines/critical-ai/double-sieve-eval';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useByAge } from '@/ui/age';
import { Button, ButtonLink, Card, CompanionSays, Eyebrow, PageHeader, ReadAloudButton, Segmented } from '@/ui/kit';
import { AMORCE_TAMIS, CONSIGNE_COMPARAISON_TAMIS, nomMatiere, QUESTIONS_TAMIS } from '../donnees-studio';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { BoutonDicter, Retour, useFete, useTexte } from '../ui';

const estQuestion = (id: unknown): id is string => QUESTIONS_TAMIS.some(q => q.id === id);
const estTexte = (value: unknown): value is string => typeof value === 'string';

export function DoubleTamis() {
  const byAge = useByAge();
  const t = useTexte();
  const archiver = usePrecepteurStore((s) => s.archiveDivergentNugget);
  const profil = useFamilyStore(s => s.activeProfileId);
  const { fete, element } = useFete();

  const [questionId, setQuestionId] = useToolDraft('studio/tamis/question', QUESTIONS_TAMIS[0].id, estQuestion);
  const [texte, setTexte, effacerTexte] = useToolDraft('studio/tamis/' + questionId, '', estTexte);
  const [resultat, setResultat] = useState<DoubleSieveEvaluationResult | null>(null);
  const [rangee, setRangee] = useState(false);

  /* Intervalles de cette visite, jusqu’à la première saisie puis à la comparaison. */
  const debut = useRef(Date.now());
  const premiereFrappe = useRef<number | null>(null);
  const questionActive = useRef(questionId);

  const question = QUESTIONS_TAMIS.find((q) => q.id === questionId) ?? QUESTIONS_TAMIS[0];

  const changerTexte = useCallback((valeur: string) => {
    if (premiereFrappe.current === null && valeur.trim().length > 0) premiereFrappe.current = Date.now();
    setTexte(valeur);
  }, [setTexte]);

  const ajouterDictee = useCallback((dicte: string) => {
    if (useFamilyStore.getState().activeProfileId !== profil) return;
    if (questionActive.current === questionId && premiereFrappe.current === null) premiereFrappe.current = Date.now();
    setTexte(ancien => ancien ? `${ancien}${/\s$/u.test(ancien) ? '' : ' '}${dicte}` : dicte);
  }, [profil, questionId, setTexte]);

  const changerQuestion = (id: string) => {
    questionActive.current = id;
    setQuestionId(id);
    setResultat(null);
    setRangee(false);
    debut.current = Date.now();
    premiereFrappe.current = null;
  };

  const valoriser = () => {
    const maintenant = Date.now();
    const premiere = premiereFrappe.current ?? maintenant;
    setResultat(
      evaluateWithDoubleSieve({
        subject: question.matiere,
        exercisePromptSummary: question.enonce,
        childRawAnswer: texte,
        referenceFr: question.exemple,
        expectedCoreConceptKeywords: question.motsCoeur,
        expectedCollegeFormKeywords: question.motsProf,
        ideationLatencyMs: premiere - debut.current,
        writtenTranscriptionDurationMs: maintenant - premiere,
      })
    );
  };

  const garder = () => {
    if (!resultat) return;
    archiver(resultat.nuggetRecord);
    setRangee(true);
    fete('Pépite rangée !');
  };

  const comparaison = resultat?.nuggetRecord.exercisePromptSummary === question.enonce ? resultat : null;
  const ligne = comparaison ? CONSIGNE_COMPARAISON_TAMIS : byAge({
    explorateur: 'Dis ton idée comme tu veux.',
    aventurier: 'Si tu bloques, commence par « Je pense que… ».',
    pilote: 'Formule ton idée librement. Aucune note.',
  });

  return (
    <div className="space-y-6">
      <div>
        <ButtonLink href="/hors-piste/studio#studio-double-tamis" variant="ghost" size="sm" icon={<ChevronLeft />} className="-ml-2">
          Le Studio
        </ButtonLink>
      </div>
      <PageHeader
        eyebrow="Studio d’idées"
        title="Mon idée avec mes mots"
        lead="Explique avec tes mots, puis compare avec un exemple du cours."
      />
      <CompanionSays mood="curieux" text={ligne} scene="focus">
        {ligne}
      </CompanionSays>

      <Card tone="raised" className="space-y-4 p-6">
        <Segmented
          label="Choisis une question"
          value={questionId}
          onChange={changerQuestion}
          options={QUESTIONS_TAMIS.map((q) => ({ value: q.id, label: nomMatiere(q.matiere) }))}
        />
        <div className="space-y-1">
          <Eyebrow>La question</Eyebrow>
          <p className="reading text-[1.15rem] font-medium text-ink">{t(question.enonce)}</p>
          <ReadAloudButton text={question.enonce} about="la question" />
        </div>

        <figure className="hp-tamis" data-etape={rangee ? 'rangee' : comparaison ? 'traduit' : 'ecrire'} data-rempli={Boolean(texte.trim())}>
          <div className="hp-etabli-tamis" aria-hidden="true">
            <img src="/illustrations/gouache-v1/hp-pepites.webp" alt="" width={840} height={280} />
            <span className="hp-pepite" />
          </div>
          <figcaption className="grid grid-cols-3 items-center gap-1 text-center text-sm text-ink-soft">
            <span aria-current={!comparaison ? 'step' : undefined}>1. Mon idée →</span>
            <span aria-current={comparaison && !rangee ? 'step' : undefined}>2. Exemple du cours →</span>
            <span aria-current={rangee ? 'step' : undefined}>3. Mon coffre</span>
          </figcaption>
        </figure>

        {!comparaison ? (
          <div className="space-y-3">
            <label htmlFor="idee-tamis" className="block font-display text-[1.1rem] text-ink">
              Ton idée
            </label>
            <textarea
              id="idee-tamis"
              rows={4}
              value={texte}
              onChange={(e) => changerTexte(e.target.value)}
              placeholder={AMORCE_TAMIS}
              className="w-full rounded-card border-2 border-line bg-surface p-3 text-[1.05rem] leading-relaxed text-ink focus:border-accent"
            />
            <div className="flex flex-wrap items-center gap-3">
              <BoutonDicter onTexte={ajouterDictee} retenirDestinataire />
              <Button variant="primary" size="lg" icon={<Gem />} disabled={!texte.trim()} onClick={valoriser}>
                Comparer mon idée
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <h2 className="font-display text-lg">Mon idée</h2>
              <blockquote className="reading whitespace-pre-wrap break-words rounded-card border border-line bg-bg px-4 py-3 italic text-ink">{comparaison.nuggetRecord.childRawDivergentIdea}</blockquote>
              <ReadAloudButton text={comparaison.nuggetRecord.childRawDivergentIdea} privateText about="mon idée" />
            </div>
            <Retour ton="info" titre="Ce que l’atelier a repéré">
              <p>{comparaison.tamisAConfidenceBoostFr}</p>
              <ReadAloudButton text={comparaison.tamisAConfidenceBoostFr} about="ce que l’atelier a repéré" />
            </Retour>
            <div className="space-y-2 rounded-card border border-cap/25 bg-cap-soft p-4">
              <h2 className="font-display text-lg">Un exemple du cours</h2>
              <p className="reading">{question.exemple}</p>
              <ReadAloudButton text={question.exemple} about="l’exemple du cours" />
            </div>
          </div>
        )}
      </Card>
      {comparaison && <div className="flex flex-wrap items-center gap-3">
        {rangee ? <>
          <ButtonLink href="/hors-piste/coffre" variant="primary" icon={<Gem />}>Voir mon coffre à pépites</ButtonLink>
          <Button variant="secondary" onClick={() => { effacerTexte(); changerQuestion(questionId); }}>Essayer une autre idée</Button>
        </> : <>
          <Button variant="primary" icon={<PenLine />} onClick={() => setResultat(null)}>Préciser mon idée</Button>
          <Button variant="secondary" icon={<Gem />} onClick={garder}>Garder mon idée dans le coffre</Button>
        </>}
      </div>}
      {element}
    </div>
  );
}
