'use client';

import { useId, useState } from 'react';
import { Button, Card, ReadAloudButton } from '@/ui/kit';
import { spokenJoin } from '@/ui/lib/spokenText';
import { CroquisVue } from '../Croquis';
import { EtudeEsquisse } from '../EtudeEsquisse';
import { Choix } from '../ui';
import { aUnDessin, choixAPresenter, choixDeLaProposition, dessinSeul, detailOmis, type PropsEtape } from './etat';

import { DESSIN_GARDE, DESSIN_INTRO, INTRO, PROPOSITION_VIDE, QUESTION, RETOURS } from './relecture-textes';

export function RelectureStudio({ atelier, b, maj, etincelle }: Pick<PropsEtape, 'atelier' | 'b' | 'maj' | 'etincelle'>) {
  const comparaisonId = useId();
  const [montrerConsigne, setMontrerConsigne] = useState(false);
  const [reponse, setReponse] = useState<string | null>(null);
  const [aDitComplet, setADitComplet] = useState(false);
  const choix = choixAPresenter(b, etincelle);
  const proposition = choixDeLaProposition(b, etincelle);
  const omis = detailOmis(b, choix);
  const oubliRepere = omis !== undefined && (reponse === omis || b.relecture === 'detail-ajoute' || b.relecture === 'version-courte');

  if (dessinSeul(b, etincelle)) {
    const garde = b.relecture === 'croquis-garde';
    return (
      <Card tone="plain" className="space-y-4">
        <h2 className="text-[1.2rem] text-ink">Ton dessin et le modèle</h2>
        <p className="reading text-ink-soft">{DESSIN_INTRO}</p>
        <ReadAloudButton text={DESSIN_INTRO} about="la comparaison avec le dessin" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <figure className="space-y-2">
            <figcaption className="font-medium">Ton dessin</figcaption>
            <CroquisVue traits={b.croquis} className="max-w-sm" />
          </figure>
          <figure className="space-y-2">
            <figcaption className="font-medium">Le modèle de départ du Studio</figcaption>
            <EtudeEsquisse atelier={atelier.id} variante={b.esquisse ?? 'A'} className="max-w-sm" />
          </figure>
        </div>
        <Button variant={garde ? 'primary' : 'secondary'} aria-pressed={garde}
          onClick={() => maj({ relecture: garde ? 'a-relire' : 'croquis-garde' })}>
          Garder mon dessin
        </Button>
        <p role="status" className="reading text-ink-soft">{garde ? DESSIN_GARDE : ''}</p>
        {garde && <ReadAloudButton text={DESSIN_GARDE} about="le choix du dessin" />}
      </Card>
    );
  }
  if (choix.length === 0) return null;

  let retour = RETOURS.comparer;
  if (b.relecture === 'proposition-fidele') retour = RETOURS.fidele;
  else if (b.relecture === 'detail-ajoute') retour = RETOURS.corrigee;
  else if (b.relecture === 'version-courte') retour = RETOURS.courte;
  else if (oubliRepere) retour = RETOURS.oubliRepere;
  else if (aDitComplet) retour = RETOURS.oubli;
  else if (reponse) retour = RETOURS.dejaPresent;

  const jugerProposition = () => {
    setReponse(null);
    setADitComplet(true);
    if (omis === undefined) maj({ relecture: 'proposition-fidele' });
  };

  return (
    <Card tone="plain" className="space-y-4">
      <div className="space-y-2">
        <h2 className="text-[1.2rem] text-ink">Relis la proposition du Studio</h2>
        <p className="reading text-ink-soft">{INTRO}</p>
        <ReadAloudButton text={INTRO} about="la consigne de relecture" />
      </div>
      <div className="space-y-2 rounded-card bg-raised px-4 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft" aria-hidden="true">1 · Ce que le Studio propose</p>
        <h3 className="text-ink">{b.relecture === 'detail-ajoute' ? 'Ma proposition corrigée' : 'La proposition du Studio'}</h3>
        <ReadAloudButton text={proposition.length ? spokenJoin(...proposition) : PROPOSITION_VIDE} about="la proposition du Studio" />
        {proposition.length ? (
          <ul className="reading list-disc space-y-2 pl-5 text-ink">
            {proposition.map((detail) => <li key={detail} className="whitespace-pre-wrap break-words">{detail}</li>)}
          </ul>
        ) : (
          <p className="reading text-ink">{PROPOSITION_VIDE}</p>
        )}
      </div>
      <Button
        variant="secondary"
        aria-expanded={montrerConsigne}
        aria-controls={comparaisonId}
        onClick={() => setMontrerConsigne(!montrerConsigne)}
      >
        {montrerConsigne ? 'Masquer mes choix de départ' : 'Comparer avec mes choix de départ'}
      </Button>
      <div id={comparaisonId} hidden={!montrerConsigne} className="space-y-2 rounded-card bg-bg px-4 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft" aria-hidden="true">2 · Ce que j’avais demandé</p>
        <h3 className="text-ink">Mes choix de départ</h3>
        {aUnDessin(b) && <CroquisVue traits={b.croquis} className="max-w-xs" />}
        <ReadAloudButton text={spokenJoin(...choix)} about="mes choix de départ" />
        {b.relecture === 'a-relire' || b.relecture === 'proposition-fidele' ? (
          <div className="space-y-2" role="group" aria-label="Est-ce qu’un détail manque ?">
            <p className="reading text-ink">{QUESTION}</p>
            <ReadAloudButton text={QUESTION} about="la question à vérifier" />
            {choix.map((detail) => (
              <Choix
                key={detail}
                className="whitespace-pre-wrap break-words"
                etat={reponse === detail ? (oubliRepere ? 'juste' : 'indice') : 'libre'}
                pressed={reponse === detail}
                onClick={() => {
                  setADitComplet(false);
                  setReponse(detail);
                  if (b.relecture === 'proposition-fidele') maj({ relecture: 'a-relire' });
                }}
              >
                {detail}
              </Choix>
            ))}
            <Choix
              etat={b.relecture === 'proposition-fidele' ? 'juste' : aDitComplet ? 'indice' : 'libre'}
              pressed={b.relecture === 'proposition-fidele' || aDitComplet}
              onClick={jugerProposition}
            >
              Tout est repris
            </Choix>
          </div>
        ) : (
          <ul className="reading list-disc space-y-2 pl-5 text-ink">
            {choix.map((detail) => <li key={detail} className="whitespace-pre-wrap break-words">{detail}</li>)}
          </ul>
        )}
      </div>
      {oubliRepere ? (
        <div className="space-y-3">
          <p className="reading text-ink">Le Studio avait laissé de côté ce détail. <strong className="whitespace-pre-wrap break-words">{omis}</strong></p>
          <div role="group" aria-label="Ce que je mets dans ma création" className="flex flex-wrap gap-2">
            <Button
              variant={b.relecture === 'detail-ajoute' ? 'primary' : 'secondary'}
              aria-pressed={b.relecture === 'detail-ajoute'}
              onClick={() => maj({ relecture: 'detail-ajoute' })}
            >
              Remettre ce détail
            </Button>
            <Button
              variant={b.relecture === 'version-courte' ? 'primary' : 'secondary'}
              aria-pressed={b.relecture === 'version-courte'}
              onClick={() => maj({ relecture: 'version-courte' })}
            >
              Garder la version courte
            </Button>
          </div>
        </div>
      ) : null}
      <div className="space-y-2">
        <p role="status" className="reading text-ink-soft">{retour}</p>
        {retour !== RETOURS.comparer ? <ReadAloudButton text={retour} about="le retour de relecture" /> : null}
      </div>
    </Card>
  );
}
