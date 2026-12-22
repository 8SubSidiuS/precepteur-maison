'use client';

import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { BookOpenCheck } from 'lucide-react';
import { isSheetOpen } from '@/ui/bienvenue/keys';
import { PrideMoment } from '@/ui/mission-end/PrideMoment';
import { MemoryBook } from '@/ui/memory/MemoryPanel';
import { missionItems } from '@/ui/memory/items';

import { Invitation } from '@/ui/piko/PikoInvitation';
import { useEveningPlan } from '@/ui/piko/plan';

import type { WorkReturn } from '@/ui/famille/homework-navigation';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { guillemets } from '@/ui/text';
import { useByAge } from '@/ui/age';
import { Celebrate, Button, ButtonLink, CompanionSays, Stamp } from '@/ui/kit';
import { emitMascot } from '@/ui/mascotte/contract';
import { useUnivers } from '@/ui/univers';
import { heroTitle, missionArrivalLines } from './title';
import { revealReview } from './revealReview';

export function Arrival({
  mission,
  improved,
  landing,
  returnTo, onDraw, onReview, reopened = false,
}: {
  mission: SlicedHomeworkMission;
  improved?: boolean;
  landing: boolean;
  returnTo?: WorkReturn;
  onDraw?: () => void;
  onReview?: () => void;
  reopened?: boolean;
}) {
  const univers = useUnivers();
  const byAge = useByAge();
  const router = useRouter();
  const plan = useEveningPlan(undefined, mission.missionId);
  const [celebrate, setCelebrate] = useState(!reopened);
  const hideCelebration = useCallback(() => setCelebrate(false), []);

  // Devoir terminé : la mascotte fête l'arrivée, une seule fois par affichage de l'écran.
  const cheered = useRef(reopened);
  useEffect(() => {
    if (cheered.current) return;
    cheered.current = true;
    emitMascot('fete');
  }, []);

  const next = landing ? undefined : plan.next;
  const title = heroTitle(mission);
  const reminders = landing ? [] : missionItems(mission);
  const home = returnTo?.href ?? '/';
  const nextQuery = returnTo?.nextMissionQuery;
  const primaryHref = next ? `/missions/${encodeURIComponent(next.mission.missionId)}${nextQuery ? '?' + nextQuery : ''}` : home;

  // Entrée = le bouton principal (« Devoir suivant », sinon « Retour à l’accueil »), comme partout ailleurs.
  // On ignore la frappe qui vient de terminer l'écran d'avant, et un lien ou bouton qui a le focus reste maître d'Entrée.
  const mountedAt = useRef(0);
  const hrefRef = useRef(primaryHref);
  useEffect(() => {
    mountedAt.current = Date.now();
  }, []);
  useEffect(() => {
    hrefRef.current = primaryHref;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isSheetOpen()) return;
      const target = event.target as HTMLElement | null;
      if (target && target !== document.body) return;
      if (Date.now() - mountedAt.current < 400) return;
      event.preventDefault();
      router.push(hrefRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router]);
  const drawing = plan.drawings.find(d=>d.id===mission.missionId);
  const deferred = usePrecepteurStore(s => Object.values(s.answerReviews[mission.missionId] ?? {}).some(r => r.deferred));
  const line = drawing ? 'Défi réussi. Pense à joindre ton dessin avant de rendre ce devoir.'
    : deferred ? 'Ton devoir est terminé. J’ai gardé ce qui reste à vérifier. Tu peux faire une pause.'
    : landing
    ? 'Tu peux t’arrêter pour ce soir. Tu reprendras demain.'
    : plan.task || plan.stale || !plan.loaded ? `Tu as terminé ${guillemets(title)}. Tu peux faire une pause.`
    : byAge(missionArrivalLines(title));

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <Celebrate
        position="haut"
        show={celebrate}
        message={byAge({ explorateur: 'Tu as réussi !', aventurier: 'Devoir terminé !', pilote: 'Devoir terminé' })}
        onDone={hideCelebration}
      />

      <div className="flex flex-col items-center gap-3 sm:gap-5 sm:pt-2">
        <Stamp label={univers.arrivalCheer} sublabel={mission.exerciseReference} tone="kelp"
          className="max-w-full px-6 py-3 [overflow-wrap:anywhere] max-[24rem]:hidden" />
        <h2 className="text-center font-display text-xl text-kelp min-[24rem]:hidden">Bravo, tu as fini !</h2>
        {improved && <p className="font-semibold text-ink">Tu as repris une réponse et tu as réussi à la corriger.</p>}
      </div>

      {/* Sur un petit téléphone, les sorties tiennent au-dessus de la bulle même avec le texte agrandi. */}
      <CompanionSays mood="fier" text={line} scene="moment" className="max-[24rem]:order-1">
        {line}
      </CompanionSays>

      {!next && !landing && !plan.task && <Invitation plan={plan} />}
      {drawing && onDraw && <Button onClick={onDraw} variant="secondary">{drawing.label}</Button>}
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
        {!drawing && onReview && <Button onClick={onReview} variant="ghost" icon={<BookOpenCheck />} className="sm:mr-auto">
          Revoir ma correction
        </Button>}
        {next ? (
          <>
            <ButtonLink href={home} variant="secondary" size="lg">
              {returnTo ? `Retour · ${returnTo.label}` : 'Retour à l’accueil'}
            </ButtonLink>
            <ButtonLink href={primaryHref} variant="primary" size="xl" sound="whoosh" hint="Entrée" className="max-sm:px-5">
              Devoir suivant
            </ButtonLink>
          </>
        ) : (
          <ButtonLink href={home} variant="primary" size="xl" hint="Entrée" className="max-sm:px-5">
            {returnTo ? `Retour · ${returnTo.label}` : 'Retour à l’accueil'}
          </ButtonLink>
        )}
      </div>
      {next ? (
        <p className="text-right text-[0.88rem] text-ink-soft [overflow-wrap:anywhere]">Ensuite : {heroTitle(next.mission)}</p>
      ) : null}

      {!landing && (
        <div key={mission.missionId} className="order-last space-y-6">
          {!next && plan.task && <Invitation plan={plan} />}
          {reminders.length > 0 && <details className="child-options">
            <summary onClick={revealReview}>Un rappel si tu veux</summary>
            <MemoryBook items={reminders} />
          </details>}
          <PrideMoment mission={mission} />
        </div>
      )}
    </div>
  );
}
