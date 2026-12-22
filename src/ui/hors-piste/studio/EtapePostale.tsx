'use client';

/**
 * Étape 6 — La carte postale. L’enfant choisit de la poster (rien ne se crée tout seul) : la carte est
 * assemblée par le moteur, rangée dans le Carnet de créations, et s’affiche avec son timbre.
 */

import { BookOpen, ImagePlus, Send } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  assembleStudioCreationPostcard,
  type StudioCreationPostcard,
} from '@/engines/daily-life/studio-director';
import { Button, ButtonLink, Card, CompanionSays, ReadAloudButton } from '@/ui/kit';
import { EtudeEsquisse } from '../EtudeEsquisse';
import { CartePostale } from '../CartePostale';
import { CroquisPad, CroquisVue } from '../Croquis';
import { libelleChoix, nomLoiSimple, trouverEsquisse, type AtelierMeta } from '../donnees-studio';
import { assemblerBrief } from '../texte';
import { Retour, useFete, useTexte } from '../ui';
import { contentKey } from '@/ui/carnet/contentKey';
import { lectureCarte } from '../contenu-carte';
import { useUnivers } from '@/ui/univers';
import { nettoyerTitreEsquisse } from './EtapeEsquisses';
import { adaptationReelDe, briefEffectif, choixDeLaProposition, type PropsEtape } from './etat';

export function EtapePostale({
  meta,
  atelier,
  b,
  maj,
  explorateur,
  etincelle,
  carte,
  onPoste,
}: PropsEtape & { meta: AtelierMeta; carte: StudioCreationPostcard | null; onPoste: (carte: StudioCreationPostcard) => boolean }) {
  const t = useTexte();
  const univers = useUnivers();
  const { fete, element } = useFete();
  const [dessin, setDessin] = useState(false);
  const posted = useRef(false);
  const esquisse = trouverEsquisse(atelier, b.esquisse ?? 'A');

  const projetDessine = b.relecture === 'croquis-garde';
  const actions = projetDessine ? [] : b.actions;
  const relectureFaite = projetDessine || b.relecture === 'detail-ajoute' || b.relecture === 'version-courte' || b.relecture === 'proposition-fidele';
  const choixRelus = relectureFaite ? choixDeLaProposition(b, etincelle) : undefined;

  const relitLaPhrase = b.versionRelecture === 2 || b.decisions.length < 3;
  const base = choixRelus && (explorateur || relitLaPhrase) ? etincelle ?? '' : briefEffectif(b, etincelle, explorateur);
  const titre = b.titreCreation?.trim() || t(nettoyerTitreEsquisse(esquisse.title));
  const adaptation = adaptationReelDe(b);
  const details = choixRelus ?? b.decisions.map(libelleChoix);

  const poster = () => {
    if (posted.current) return;
    posted.current = true;
    const cliche = actions.includes('REJECT_CLICHE') ? b.clichePrecise : '';
    const contraintes = choixRelus ? b.decisions.filter((decision) => choixRelus.includes(libelleChoix(decision))) : b.decisions;
    const briefFinal = assemblerBrief(base, cliche, contraintes);
    const brute = assembleStudioCreationPostcard({
      workshop: atelier,
      directorBriefFr: briefFinal,
      adaptationReelFr: adaptation,
      selectedSketchId: b.esquisse ?? 'A',
      appliedDirectionActions: actions,
      sketchIsReference: projetDessine,
      highSyntacticBaselineScorePct: null,
    });
    const concept = brute.finalAssembledConceptFr;
    const postale: StudioCreationPostcard = {
      ...brute,
      // le timbre garde l'univers du jour où la carte est postée (K7)
      universId: univers.id,
      workshopTitleFr: meta.titre,
      reviewedChoicesFr: choixRelus,
      projectTextFr: base,
      ...(b.croquis.length > 0 && { drawingKey: contentKey(JSON.stringify(b.croquis)) }),
      ...(b.titreCreation?.trim() && { creationTitleFr: titre }),
      ...(cliche && { rejectedDetailFr: cliche }),
      finalAssembledConceptFr: choixRelus ? `${concept}\nDétails retenus\n${choixRelus.join('\n')}` : concept,
    };
    if (onPoste(postale)) fete('Carte postée !');
  };

  if (carte) {
    return (
      <div className="space-y-5">
        <CartePostale carte={carte} croquis={b.croquis} anime />
        <Retour ton="juste" titre="Elle est dans ton carnet">
          <p>Ta création est rangée dans ton Carnet de créations. Tu pourras la retrouver et la montrer.</p>
        </Retour>
        <div className="flex flex-wrap items-center gap-3">
          <ButtonLink href="/hors-piste/carnet?depuis=studio" variant="primary" size="lg" icon={<BookOpen />} sound="whoosh">
            Voir mon carnet
          </ButtonLink>
          <ButtonLink href="/hors-piste/studio" variant="secondary" size="lg">
            Une autre idée
          </ButtonLink>
          <ButtonLink href="/hors-piste/studio/double-tamis" variant="ghost" size="lg">
            Tester une idée pour l’école
          </ButtonLink>
        </div>
        {element}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <label className="block space-y-1">
        <span className="font-medium text-ink">Nom de ma création (facultatif)</span>
        <input className="w-full rounded-control border border-line bg-raised px-3 py-2 text-ink" value={b.titreCreation ?? ''} placeholder={t(nettoyerTitreEsquisse(esquisse.title))} onChange={(e) => maj({ titreCreation: e.target.value })} />
      </label>
      <Card tone="wax" className="space-y-2">
        <p className="break-words font-display text-[1.2rem] text-ink">{titre}</p>
        <p className="reading whitespace-pre-wrap break-words text-ink">{base}</p>
        {b.croquis.length > 0 && <CroquisVue traits={b.croquis} className="max-w-xs" />}
        <figure className="max-w-sm">
          <figcaption className="text-sm text-ink-soft">Modèle de départ du Studio</figcaption>
          <EtudeEsquisse atelier={atelier.id} variante={esquisse.sketchId} poussee={actions.includes('PUSH_CURSOR_EXTREME')} />
        </figure>
        <p className="reading text-[1rem] text-ink">
          Ce que j’ai testé · <strong>{t(nomLoiSimple(atelier.realWorldCrashTest.physicalLawName))}</strong>
        </p>
        {adaptation && <p className="whitespace-pre-wrap break-words text-ink"><strong>Mon changement</strong> · {adaptation}</p>}
        <ReadAloudButton text={lectureCarte(titre, base, details, adaptation, relectureFaite)} about="ma création" />
        {details.length > 0 ? (
          <div className="space-y-2">
            <h2 className="text-[1.05rem] text-ink">Les détails de ta création</h2>
            <ul className="reading list-disc space-y-1 pl-5 text-ink">
              {details.map((choix) => <li key={choix} className="whitespace-pre-wrap break-words">{choix}</li>)}
            </ul>
          </div>
        ) : !choixRelus ? (
          <p className="text-[0.92rem] text-ink-soft">
            {b.decisions.length} choix · {b.actions.length} retouche{b.actions.length > 1 ? 's' : ''}
          </p>
        ) : null}
      </Card>

      {!explorateur ? (
        <div className="space-y-3">
          {!dessin ? (
            <Button variant="secondary" size="md" icon={<ImagePlus />} onClick={() => setDessin(true)}>
              {b.croquis.length > 0 ? 'Modifier mon croquis' : 'Ajouter un croquis (facultatif)'}
            </Button>
          ) : (
            <Card tone="plain" className="space-y-3">
              <h2 className="text-[1.15rem] text-ink">Ton croquis</h2>
              <CroquisPad traits={b.croquis} onChange={(croquis) => maj({ croquis })} />
            </Card>
          )}
        </div>
      ) : null}

      <CompanionSays mood="fier" text="Ta carte est prête. C’est toi qui décides de la poster." scene="moment">
        Ta carte est prête. C’est toi qui décides de la poster.
      </CompanionSays>
      <Button variant="primary" size="xl" icon={<Send />} onClick={poster} sound="unlock">
        Poster ma carte postale
      </Button>
      {element}
    </div>
  );
}
