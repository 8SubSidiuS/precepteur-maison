'use client';

import { Check, Lightbulb, Pencil } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAgeUi } from '@/ui/age';
import { Button, Card, ReadAloudButton } from '@/ui/kit';
import { amorceBrief, libelleChoix, MODELES_PROJET, QUESTIONS_ARCHITECTE } from '../donnees-studio';
import { CroquisPad } from '../Croquis';
import { Choix, Pagination, usePagine, useTexte, BoutonDicter } from '../ui';
import { aUnDessin, consigneEcrite, ideePersonnelle, type PropsEtape } from './etat';

export function EtapeBrief({ atelier, b, maj, explorateur, etincelle }: PropsEtape) {
  const { maxChoices } = useAgeUi();
  const t = useTexte();
  // Ce qui s'enregistre est le texte du moteur ; ce que l'enfant lit est reformulé avec ses mots.
  const decisionsPossibles = atelier.suggestedConstraints.map((brut) => ({ valeur: t(brut), libelle: libelleChoix(t(brut)) }));
  const pages = usePagine(decisionsPossibles, maxChoices);
  const modele = MODELES_PROJET[atelier.id];
  // Un détail déjà saisi reste visible à la reprise. Effacer son texte ne referme pas le champ.
  const [detailInitial] = useState(() => Boolean(b.detailPersonnel?.trim()));
  const [dessinOuvert, ouvrirDessin] = useState(() => aUnDessin(b));

  /* Jamais de page blanche : le brief démarre avec l’étincelle de l’enfant. */
  const amorce = useRef(false);
  useEffect(() => {
    if (amorce.current) return;
    amorce.current = true;
    if (!explorateur && b.brief === '' && etincelle) maj({ brief: amorceBrief(etincelle) });
  }, [explorateur, b.brief, etincelle, maj]);

  const basculer = (decision: string) =>
    maj({ decisions: b.decisions.includes(decision) ? b.decisions.filter((d) => d !== decision) : [...b.decisions, decision] });

  const ajouterDictee = useCallback(
    (texte: string) => maj({ brief: `${b.brief.trimEnd()} ${texte}`.trimStart() }),
    [b.brief, maj]
  );

  const dicterDetail = useCallback(
    (texte: string) => maj({ detailPersonnel: `${b.detailPersonnel?.trim() ?? ''} ${texte}`.trim() }),
    [b.detailPersonnel, maj]
  );

  const ideeLibre = Boolean(consigneEcrite(b, etincelle) || ideePersonnelle(b) || aUnDessin(b));
  const afficherCroquis = explorateur || dessinOuvert || aUnDessin(b);

  return (
    <div className="space-y-4">
      <section aria-labelledby="studio-etape-idee" className="space-y-3 rounded-card border-2 border-line bg-raised p-4">
        <p id="studio-etape-idee" className="text-xs font-semibold uppercase tracking-[0.12em] text-accent-deep dark:text-accent">
          Ton idée
        </p>

        {!explorateur ? (
          <div className="space-y-3">
            <label htmlFor="brief-studio" className="block font-display text-[1.15rem] text-ink">
              Ton projet : dis-moi ce que tu veux
            </label>
            <textarea
              id="brief-studio"
              rows={3}
              value={b.brief}
              onChange={(e) => maj({ brief: e.target.value })}
              className="w-full rounded-card border-2 border-line bg-surface p-3 text-[1.02rem] leading-relaxed text-ink focus:border-accent"
              placeholder="Je veux… parce que… avec…"
            />
            <div className="flex flex-wrap items-center gap-2">
              <BoutonDicter onTexte={ajouterDictee} />
              {!afficherCroquis ? (
                <Button size="sm" variant="secondary" icon={<Pencil />} onClick={() => ouvrirDessin(true)}>
                  Dessiner mon idée
                </Button>
              ) : null}
            </div>
            <details className="child-options">
              <summary><Lightbulb className="size-4 text-wax" aria-hidden="true" /> Un exemple de projet précis</summary>
              <p className="reading">« {modele.precis} »</p>
              <p>
                « {modele.flou} » peut être un point de départ. Quel détail veux-tu retrouver dans ton esquisse ?
              </p>
            </details>
            {afficherCroquis ? (
              <Card tone="plain" className="space-y-2.5 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[1.12rem] text-ink">Dessine ton idée</h2>
                  {!aUnDessin(b) ? (
                    <Button size="sm" variant="ghost" onClick={() => ouvrirDessin(false)}>
                      Replier le croquis
                    </Button>
                  ) : null}
                </div>
                <div className="max-w-lg">
                  <CroquisPad
                    traits={b.croquis}
                    onChange={(croquis) => {
                      ouvrirDessin(true);
                      maj({ croquis });
                    }}
                  />
                </div>
              </Card>
            ) : null}
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <Card tone="plain" className="space-y-2 p-3.5">
              <label htmlFor="studio-detail-personnel" className="block font-display text-[1.08rem] text-ink">
                Ton idée
              </label>
              <p className="text-sm text-ink-soft">Écris ou dicte ce que tu veux pour ton projet.</p>
              <textarea
                id="studio-detail-personnel"
                rows={3}
                value={b.detailPersonnel ?? ''}
                onChange={(event) => maj({ detailPersonnel: event.target.value })}
                className="w-full rounded-card border-2 border-line bg-surface p-3 text-ink focus:border-accent"
              />
              <BoutonDicter onTexte={dicterDetail} />
            </Card>
            <Card tone="plain" className="space-y-2 p-3.5">
              <h2 className="text-[1.12rem] text-ink">Dessine ton idée</h2>
              <CroquisPad
                traits={b.croquis}
                onChange={(croquis) => {
                  ouvrirDessin(true);
                  maj({ croquis });
                }}
              />
            </Card>
          </div>
        )}
      </section>

      <section aria-labelledby="studio-etape-contrainte" className="space-y-3 rounded-card border border-line bg-surface p-4">
        <p id="studio-etape-contrainte" className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">
          {ideeLibre ? 'Si tu veux' : 'Tu préfères choisir ?'}
        </p>
        <h2 className="text-[1.15rem] text-ink">
          {ideeLibre ? 'Ajoute des détails à ton idée' : 'Choisis trois détails pour créer ton projet'}
          {!ideeLibre && <> <span className="text-ink-soft">({Math.min(3, b.decisions.length)} sur 3)</span></>}
        </h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="group" aria-label="Les choix possibles">
          {pages.visibles.map(({ valeur, libelle }) => {
            const choisie = b.decisions.includes(valeur);
            return (
              <Choix key={valeur} etat={choisie ? 'choisi' : 'libre'} pressed={choisie} onClick={() => basculer(valeur)}>
                {choisie ? <Check className="mr-1 inline size-4" aria-hidden="true" /> : null}
                {libelle}
              </Choix>
            );
          })}
        </div>
        <Pagination
          page={pages.page}
          pages={pages.pages}
          onPrecedente={pages.precedente}
          onSuivante={pages.suivante}
          libelle="Autres choix"
        />
        {b.decisions.filter((d) => !pages.visibles.some((v) => v.valeur === d)).length > 0 ? (
          <p className="text-center text-[0.85rem] text-ink-soft">
            Déjà choisis sur les autres pages : {b.decisions.filter((d) => !pages.visibles.some((v) => v.valeur === d)).length}
          </p>
        ) : null}

        {!explorateur ? (
          <div className="grid grid-cols-1 items-start gap-3 border-t border-line/70 pt-3 lg:grid-cols-2">
            <details className="child-options" open={detailInitial}>
              <summary>Ajouter un détail avec mes mots</summary>
              <label htmlFor="studio-detail-personnel" className="block font-display text-[1rem] text-ink">
                Ajoute une idée à toi (si tu veux)
              </label>
              <textarea
                id="studio-detail-personnel"
                rows={2}
                value={b.detailPersonnel ?? ''}
                onChange={(event) => maj({ detailPersonnel: event.target.value })}
                className="w-full rounded-card border-2 border-line bg-surface p-2.5 text-ink focus:border-accent"
              />
              <BoutonDicter onTexte={dicterDetail} />
            </details>
            <details className="rounded-card border border-line bg-raised px-3.5 py-2">
              <summary className="tap flex min-h-11 cursor-pointer items-center font-medium">Des questions pour préciser mon idée</summary>
              <ul className="mt-2 list-disc space-y-1 pb-2 pl-5 text-sm">
                {QUESTIONS_ARCHITECTE[atelier.id].map(question => <li key={question}>{question}</li>)}
              </ul>
              <ReadAloudButton text={QUESTIONS_ARCHITECTE[atelier.id].join(' ')} about="les questions pour préciser mon idée" />
            </details>
          </div>
        ) : null}
      </section>
    </div>
  );
}
