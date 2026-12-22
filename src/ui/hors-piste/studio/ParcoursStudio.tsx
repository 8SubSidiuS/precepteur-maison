'use client';

/**
 * Parcours d’un atelier du Studio, en 6 étapes avec une carte dépliable :
 * étincelle → projet → esquisses → direction → test du réel → carte postale.
 * Le brouillon est gardé à chaque pas : l’enfant peut quitter et reprendre sans rien perdre.
 */

import { ArrowRight, ChevronLeft } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { STUDIO_WORKSHOPS_CATALOG, type StudioCreationPostcard } from '@/engines/daily-life/studio-director';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { Button, ButtonLink, CompanionSays, Eyebrow, RouteMap, type RouteStep } from '@/ui/kit';
import { isSheetOpen } from '@/ui/bienvenue/keys';
import { useFocusRescue } from '@/ui/kit/Controls';
import type { CompanionMood } from '@/ui/kit';
import type { AtelierMeta } from '../donnees-studio';
import { useHorsPiste, type BrouillonStudio } from '../progression';
import { EtapeBrief } from './EtapeBrief';
import { EtapeCrashTest } from './EtapeCrashTest';
import { EtapeDirection } from './EtapeDirection';
import { EtapeEsquisses } from './EtapeEsquisses';
import { EtapeEtincelle } from './EtapeEtincelle';
import { EtapePostale } from './EtapePostale';
import { brouillonSain, brouillonVide, dessinSeul, ETAPES_STUDIO, etapeValide, ideePersonnelle, etincelleDe } from './etat';

const TITRES = [
  'Mélange deux idées',
  'Dis ce que tu veux',
  'Compare deux esquisses',
  'Améliore ton idée',
  'Essaie ton idée',
  'Ta carte postale',
];

const BOUTONS = ['Décrire ou dessiner mon idée', 'Voir les deux propositions', 'Travailler sur mon choix', 'Faire un essai', 'Préparer ma carte', ''];

const LIGNES: Array<{ mood: CompanionMood; explorateur: string; aventurier: string; pilote: string }> = [
  {
    mood: 'curieux',
    explorateur: 'Choisis deux idées. On les mélange !',
    aventurier: 'Deux idées mélangées, ça donne souvent une idée que personne n’a eue. Choisis les deux.',
    pilote: 'Choisis deux idées à mélanger.',
  },
  {
    mood: 'soutien',
    explorateur: 'Dessine, écris ou dicte ton idée. Tu peux aussi choisir trois idées dans la liste.',
    aventurier: 'Dessine, écris ou dicte ton idée. Tu peux aussi choisir trois idées dans la liste.',
    pilote: 'Dessine, écris ou dicte ton idée. Tu peux aussi choisir trois idées dans la liste.',
  },
  {
    mood: 'curieux',
    explorateur: 'Deux idées différentes. Laquelle te plaît ?',
    aventurier: 'Voici deux esquisses opposées. Laquelle part dans la bonne direction ?',
    pilote: 'Deux esquisses contrastées. Choisis celle que tu veux travailler.',
  },
  {
    mood: 'joie',
    explorateur: 'Regarde ce que le Studio a compris. Puis choisis ce que tu gardes.',
    aventurier: 'Relis la proposition avant de garder, jeter ou pousser une idée de ton esquisse.',
    pilote: 'Vérifie la proposition, puis choisis au moins un outil pour la retoucher.',
  },
  {
    mood: 'curieux',
    explorateur: 'Fais un essai. Puis choisis ce que tu veux changer.',
    aventurier: 'Observe le résultat d’un essai. Puis adapte ta création.',
    pilote: 'Explore une contrainte avec un essai guidé, puis décide comment adapter ta création.',
  },
  {
    mood: 'fier',
    explorateur: 'Ta création est prête !',
    aventurier: 'Ta création est prête. Il ne reste qu’à la poster.',
    pilote: 'Création terminée. Poste-la dans ton carnet.',
  },
];

export function ParcoursStudio({ meta }: { meta: AtelierMeta }) {
  const profileId = useFamilyStore((s) => s.activeProfileId);
  if (profileId === null) return null;
  return <AtelierStudio key={JSON.stringify([profileId, meta.id])} meta={meta} profileId={profileId} />;
}

function AtelierStudio({ meta, profileId }: { meta: AtelierMeta; profileId: string }) {
  const atelier = STUDIO_WORKSHOPS_CATALOG.find((w) => w.id === meta.id) ?? STUDIO_WORKSHOPS_CATALOG[0];
  const { band } = useAgeUi();
  const byAge = useByAge();
  const explorateur = band === 'explorateur';
  const passions = usePrecepteurStore((s) => s.passions);
  const brouillon = useHorsPiste((s) => s.brouillons[meta.id]);
  const [publication, setPublication] = useState<{ carte: StudioCreationPostcard; brouillon: BrouillonStudio } | null>(null);
  const carte = publication?.carte ?? null;
  const b = useMemo(() => publication?.brouillon ?? brouillonSain(brouillon), [brouillon, publication]);
  // Quand l'étape change et que le bouton qui avait le focus disparaît (un monde choisi, « Changer la première idée »), le focus revient
  // au cadre du parcours et non en haut de la page.
  const cadre = useRef<HTMLDivElement>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  const recentrer = useRef(false);
  useFocusRescue(cadre);

  const ouvert = useRef(false);
  const poste = useRef(false);
  useLayoutEffect(() => {
    ouvert.current = true;
    return () => { ouvert.current = false; };
  }, []);

  // Une édition est rangée pendant son geste : aucun rappel tardif ne peut écrire après un changement de profil.
  const maj = useCallback((patch: Partial<BrouillonStudio>) => {
    if (!ouvert.current || poste.current || useFamilyStore.getState().activeProfileId !== profileId) return;
    const store = useHorsPiste.getState();
    const precedent = brouillonSain(store.brouillons[meta.id]);
    const consigneChangee =
      (precedent.relecture === 'croquis-garde' && patch.croquis !== undefined && patch.croquis !== precedent.croquis) ||
      (patch.decisions !== undefined && patch.decisions !== precedent.decisions) ||
      (patch.detailPersonnel !== undefined && patch.detailPersonnel !== precedent.detailPersonnel) ||
      (patch.esquisse !== undefined && patch.esquisse !== precedent.esquisse) ||
      (patch.brief !== undefined && patch.brief !== precedent.brief) ||
      (patch.mondeA !== undefined && patch.mondeA !== precedent.mondeA) ||
      (patch.mondeB !== undefined && patch.mondeB !== precedent.mondeB);
    const suivant: BrouillonStudio = {
      ...precedent,
      ...(precedent.relecture && consigneChangee && { relecture: 'a-relire', versionRelecture: 2 }),
      ...patch,
    };

    if (!brouillonVide(suivant)) store.sauverBrouillon(meta.id, suivant);
    else if (store.brouillons[meta.id]) store.effacerBrouillon(meta.id);
  }, [meta.id, profileId]);

  const etincelle = useMemo(() => etincelleDe(b, atelier, passions), [b, atelier, passions]);
  const projetDessine = dessinSeul(b, etincelle);
  const valide = etapeValide(b.etape, b, atelier, etincelle);

  /* Un monde disparu (passion retirée) ramène à l’étincelle plutôt que de casser le parcours. */
  useEffect(() => {
    if (b.etape > 0 && !etincelle) maj({ etape: 0 });
  }, [b.etape, etincelle, maj]);

  const etape = Math.min(b.etape, ETAPES_STUDIO.length - 1);
  const aller = (n: number) => {
    recentrer.current = true;
    const prochaine = Math.max(0, Math.min(ETAPES_STUDIO.length - 1, n));
    if (etape === 2 && prochaine === 3 && !b.relecture) {
      maj({ etape: prochaine, relecture: 'a-relire', versionRelecture: 2 });
    } else {
      maj({ etape: prochaine });
    }
  };
  useEffect(() => {
    if (!recentrer.current) return;
    recentrer.current = false;
    titre.current?.focus({ preventScroll: true });
    titre.current?.scrollIntoView({ block: 'start' });
  }, [etape, carte]);

  const apresPose = useCallback(
    (postale: StudioCreationPostcard) => {
      if (!ouvert.current || poste.current || useFamilyStore.getState().activeProfileId !== profileId) return false;
      poste.current = true;
      usePrecepteurStore.getState().saveStudioCreationPostcard(postale);
      if (b.croquis.length) useHorsPiste.getState().rangerCroquis(postale.postcardId, b.croquis);
      recentrer.current = true;
      setPublication({ carte: postale, brouillon: b });
      useHorsPiste.getState().effacerBrouillon(meta.id);
      return true;
    },
    [b, meta.id, profileId]
  );

  /* Entrée = continuer, sauf dans un champ ou sur un bouton (qui réagit déjà à Entrée). */
  useEffect(() => {
    if (carte || etape >= ETAPES_STUDIO.length - 1) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || !valide || isSheetOpen()) return;
      const cible = event.target as HTMLElement | null;
      if (cible?.closest('button, a, textarea, input, select, summary, dialog, [role="dialog"]')) return;
      aller(etape + 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carte, etape, valide, b.relecture]);

  const etapes: RouteStep[] = ETAPES_STUDIO.map((label, i) => ({
    label,
    status: carte || i < etape ? 'done' : i === etape ? 'current' : 'todo',
  }));

  const ligne = carte
    ? byAge({ explorateur: 'Bravo ! Ta carte est postée !', aventurier: 'Carte postée ! Elle t’attend dans ton carnet.', pilote: 'Carte postée dans le carnet.' })
    : byAge({ explorateur: LIGNES[etape].explorateur, aventurier: LIGNES[etape].aventurier, pilote: LIGNES[etape].pilote });

  const props = { atelier, b, maj, explorateur, etincelle };

  return (
    <div ref={cadre} tabIndex={-1} className="space-y-6 outline-none">
      <div>
        <ButtonLink href={`/hors-piste/studio#studio-atelier-${meta.slug}`} variant="ghost" size="sm" icon={<ChevronLeft />} className="-ml-2">
          Les ateliers
        </ButtonLink>
      </div>
      <header className="space-y-1.5">
        <Eyebrow>{meta.titre}{!carte && ` · Étape ${etape + 1} sur ${etapes.length}`}</Eyebrow>
        {!carte && <div className="flex max-w-sm gap-1" aria-hidden="true">
          {etapes.map((step, index) => <span key={step.label} className={`h-1.5 flex-1 rounded-full ${index <= etape ? 'bg-accent' : 'bg-line'}`} />)}
        </div>}
        <h1 ref={titre} tabIndex={-1} className="scroll-mt-2 text-[1.9rem] text-ink sm:text-[2.2rem]">
          {carte ? 'Bravo, c’est posté !' : TITRES[etape]}
        </h1>
      </header>

      {etape !== 3 || !projetDessine ? (
        <CompanionSays
          mood={carte ? 'fier' : LIGNES[etape].mood}
          text={ligne}
          // Les étapes sont un travail (calme) ; la carte prête, puis postée, est un moment.
          scene={carte || etape === LIGNES.length - 1 ? 'moment' : 'focus'}
        >
          {ligne}
        </CompanionSays>
      ) : null}

      {etape === 0 ? <EtapeEtincelle {...props} /> : null}
      {etape === 1 ? <EtapeBrief {...props} /> : null}
      {etape === 2 ? <EtapeEsquisses {...props} /> : null}
      {etape === 3 ? <EtapeDirection {...props} /> : null}
      {etape === 4 ? <EtapeCrashTest {...props} /> : null}
      {etape === 5 ? <EtapePostale {...props} meta={meta} carte={carte} onPoste={apresPose} /> : null}

      {!carte && etape < ETAPES_STUDIO.length - 1 ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-line/60 pt-5">
          {etape > 0 ? (
            <Button variant="ghost" size="lg" icon={<ChevronLeft />} onClick={() => aller(etape - 1)}>
              Retour
            </Button>
          ) : null}
          {/* « Entrée » n'est affiché que si le bouton répond : jamais sur un bouton grisé. */}
          <Button
            variant="primary"
            size="lg"
            iconRight={<ArrowRight />}
            disabled={!valide}
            hint={valide ? 'Entrée' : undefined}
            onClick={() => aller(etape + 1)}
            sound="step"
          >
            {etape === 1 && projetDessine ? 'Utiliser mon dessin'
              : etape === 1 && explorateur && ideePersonnelle(b) && b.decisions.length < 3 ? 'Utiliser mon idée'
                : BOUTONS[etape]}
          </Button>
        </div>
      ) : null}
      {!carte && etape === ETAPES_STUDIO.length - 1 ? (
        <div>
          <Button variant="ghost" size="lg" icon={<ChevronLeft />} onClick={() => aller(etape - 1)}>
            Retour
          </Button>
        </div>
      ) : null}
      {!carte && <details className="child-options">
        <summary>Voir toutes les étapes</summary>
        <div className="pb-7"><RouteMap steps={etapes} /></div>
      </details>}
    </div>
  );
}
