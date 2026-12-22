'use client';

/**
 * Cadre commun des dossiers : retour à la carte, titre, chemin de manches (le temps se voit
 * comme un chemin qui avance, jamais comme un sablier) et fin de dossier avec le tampon « Résolu ».
 */

import { ArrowRight, ChevronLeft, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAgeUi, useByAge } from '@/ui/age';
import { useFocusOnMount, useFocusRescue } from '@/ui/bienvenue/keys';
import { Button, ButtonLink, CompanionSays, PageHeader, RouteMap, Stamp, type RouteStep } from '@/ui/kit';
import { emitMascot, MascotSceneProvider } from '@/ui/mascotte/contract';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { dossierParId, dossierSuivant, dossiersPourAge, type DossierMeta } from './donnees';
import { mancheDepart, useHorsPiste, type DossierId } from './progression';

/** Gère les manches d’un dossier : reprise là où on s’était arrêté, tampon à la dernière. */
export function useManches(id: DossierId, suivreProgression = false) {
  const meta = dossierParId(id) as DossierMeta;
  const total = meta.manches;
  const valider = useHorsPiste((s) => s.validerManche);
  const recommencer = useHorsPiste((s) => s.recommencer);
  const resolu = useHorsPiste((s) => Boolean(s.resolus[id]));
  const profil = useFamilyStore((s) => s.activeProfileId);
  const depart = useHorsPiste((s) => mancheDepart(s.manches, id, total));
  const complet = useHorsPiste((s) => s.manches[id] === total);
  const [mancheLocale, setMancheLocale] = useState(depart);
  // Une relecture peut commencer sur un dossier déjà terminé à l’ouverture. Un onglet ouvert avant
  // sa résolution n’a pas le droit de se transformer en rejeu quand il reçoit ce nouveau tampon.
  const [relectureDepuisLaFin, setRelectureDepuisLaFin] = useState(complet);
  const termine = complet && !relectureDepuisLaFin;
  // Les dossiers qui réinitialisent les interactions à chaque manche peuvent suivre les validations des autres onglets.
  const index = termine ? total - 1 : suivreProgression ? depart : mancheLocale;

  const avancer = useCallback(() => {
    if (!profil || useFamilyStore.getState().activeProfileId !== profil || termine) return;
    const actuelle = mancheDepart(useHorsPiste.getState().manches, id, total);
    if (actuelle !== index) {
      setMancheLocale(actuelle);
      return;
    }
    valider(id, total, index, relectureDepuisLaFin);
    setRelectureDepuisLaFin(false);
    if (index + 1 < total) setMancheLocale(index + 1);
  }, [profil, termine, valider, id, total, index, relectureDepuisLaFin]);

  const rejouer = useCallback(() => {
    if (!profil || useFamilyStore.getState().activeProfileId !== profil) return;
    recommencer(id);
    setMancheLocale(0);
    setRelectureDepuisLaFin(false);
  }, [recommencer, id, profil]);

  return { index, total, termine, resolu, avancer, rejouer };
}

export function DossierShell({
  id,
  index,
  total,
  termine,
  sansRoute = false,
  children,
}: {
  id: DossierId;
  index: number;
  total: number;
  termine: boolean;
  /** Pas de route des manches au-dessus du dossier (Les 3 phares : ses trois signaux sont le seul compteur visible, C-09). */
  sansRoute?: boolean;
  children: ReactNode;
}) {
  const band = useAgeUi().band;
  const byAge = useByAge();
  const meta = dossierParId(id) as DossierMeta;
  const liste = dossiersPourAge(band);
  const rang = Math.max(1, liste.findIndex((d) => d.id === id) + 1);
  const resolu = useHorsPiste((s) => Boolean(s.resolus[id]));

  const etapes: RouteStep[] = Array.from({ length: total }, (_, i) => ({
    label: `Manche ${i + 1}`,
    status: termine || i < index ? 'done' : i === index ? 'current' : 'todo',
  }));

  // Le focus ne se perd jamais sur la page : à l'arrivée il va au titre du dossier, puis, à chaque nouvelle manche
  // ou à la fin du dossier, au cadre du dossier (le bouton « Suivant » qui l'avait vient de disparaître). Quand un
  // bouton disparaît à l'intérieur d'une manche (« C'est parti » remplacé par le texte), le cadre le récupère.
  const titreRef = useFocusOnMount<HTMLSpanElement>();
  const cadreRef = useRef<HTMLDivElement>(null);
  useFocusRescue(cadreRef);
  const dernier = useRef({ index, termine });
  useEffect(() => {
    if (dernier.current.index === index && dernier.current.termine === termine) return;
    dernier.current = { index, termine };
    cadreRef.current?.focus({ preventScroll: true });
  }, [index, termine]);

  return (
    <div className="space-y-6">
      <div>
        <ButtonLink href={`/hors-piste/detective#dossier-${id}`} variant="ghost" size="sm" icon={<ChevronLeft />} className="-ml-2">
          {byAge({ explorateur: 'Les dossiers', aventurier: 'Tous les dossiers', pilote: 'Dossiers' })}
        </ButtonLink>
      </div>
      <PageHeader
        eyebrow={`Détective · dossier ${rang} sur ${liste.length}`}
        title={
          <span ref={titreRef} tabIndex={-1} className="outline-none">
            {meta.titre}
          </span>
        }
        lead={byAge({ explorateur: meta.accroche.explorateur, aventurier: meta.accroche.aventurier, pilote: meta.accroche.pilote })}
        action={resolu ? <Stamp label="Résolu" tone="kelp" animate={false} /> : undefined}
      />
      <div ref={cadreRef} tabIndex={-1} className="space-y-6 outline-none">
        {total > 1 && !sansRoute ? <RouteMap steps={etapes} compact /> : null}
        {/* Dossier en cours : la mascotte travaille à côté sans bouger ; la fin (`FinDossier`) est un moment. */}
        <MascotSceneProvider scene="focus">{children}</MascotSceneProvider>
      </div>
    </div>
  );
}

/** Fin de dossier : tampon, phrase du compagnon, un seul bouton principal. */
export function FinDossier({
  id,
  phrase,
  onRejouer,
}: {
  id: DossierId;
  phrase: string;
  onRejouer: () => void;
}) {
  const band = useAgeUi().band;
  const resolus = useHorsPiste((s) => s.resolus);
  const childName = useProfileStore((s) => s.childName);
  const suivant = dossierSuivant(id, band, resolus);
  const toutResolu = dossiersPourAge(band).every((d) => resolus[d.id]);
  const meta = dossierParId(id) as DossierMeta;

  // Dossier résolu : la mascotte fête, une seule fois par affichage de la fin.
  const fete = useRef(false);
  useEffect(() => {
    if (fete.current) return;
    fete.current = true;
    emitMascot('fete');
  }, []);

  return (
    <section aria-label="Dossier terminé" className="space-y-5">
      <div className="flex flex-wrap items-center gap-5 rounded-card border border-kelp/25 bg-kelp-soft p-6">
        <Stamp label="Résolu" sublabel={meta.titre} tone="kelp" className="bg-raised/70" />
        <div className="min-w-0 flex-[1_1_10rem] break-words">
          <p className="font-display text-[1.35rem] text-ink">Dossier résolu</p>
          <p className="reading text-ink-soft">
            {toutResolu
              ? `${childName}, tous les dossiers sont résolus. Le bureau du détective est à toi.`
              : 'Le tampon est posé : il reste dans ton bureau.'}
          </p>
        </div>
      </div>
      <CompanionSays mood="fier" text={phrase} scene="moment">
        {phrase}
      </CompanionSays>
      <div className="flex flex-wrap items-center gap-3">
        {suivant ? (
          <ButtonLink
            href={`/hors-piste/detective/${suivant.id}`}
            variant="primary"
            size="lg"
            sound="whoosh"
            iconRight={<ArrowRight />}
          >
            Dossier suivant
          </ButtonLink>
        ) : (
          <ButtonLink href="/hors-piste#activite-detective" variant="primary" size="lg" sound="whoosh">
            Retour aux loisirs
          </ButtonLink>
        )}
        <Button variant="secondary" size="lg" icon={<RotateCcw />} onClick={onRejouer}>
          Rejouer
        </Button>
        <ButtonLink href={`/hors-piste/detective#dossier-${id}`} variant="ghost" size="lg">
          Tous les dossiers
        </ButtonLink>
      </div>
    </section>
  );
}

