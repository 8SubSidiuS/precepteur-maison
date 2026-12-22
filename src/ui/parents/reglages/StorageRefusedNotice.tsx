'use client';

/**
 * « Les données ne s'enregistrent plus » : le navigateur refuse d'écrire sur l'appareil (stockage plein, ou bloqué en
 * navigation privée ou par le blocage des données de sites). Les stores gardent alors la progression en mémoire pour
 * la visite, sans erreur : sans cet avis, elle disparaissait au rechargement sans que personne ne le sache. Le signal
 * vient de `useStorageHealth()` (zone des données) ; il est montré aux PARENTS seulement, jamais à l'enfant :
 *  - `banner` : en tête de toutes les pages de l'Espace Parents (voir `app/(parents)/parents/layout.tsx`) ;
 *  - `details` : dans « Réglages › Sauvegarde › Les données de cet appareil », avec quoi faire.
 * Un refus d'une visite PRÉCÉDENTE, resté sans suite (la page a été fermée avant que l'écriture réussisse), est dit une fois en tête de
 * page (`earlier`, voir `storageHealth.ts`) tant que le parent ne l'a pas lu.
 */

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { retryStorageWrites } from '@/stores/childStorage';
import { dismissEarlierStorageRefusal, getStorageHealth, unwrittenValue, type EarlierStorageRefusal } from '@/stores/storageHealth';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useChildProfiles } from '@/stores/profiles';
import { FAMILY_STORAGE_KEY } from '@/stores/storageKeys';
import { useStorageHealth } from '@/stores/useStorageHealth';
import { Button } from '@/ui/kit';
import { de } from '@/ui/text';
import { Callout } from '../blocks';
import { isoDayLabel } from '../format';

export interface RefusedStorageSummary {
  /** Enfants dont une écriture est refusée, dans l'ordre des clés, sans doublon. */
  names: string[];
  /** Le registre de la famille (liste des enfants, code parent) ne s'écrit plus. */
  registry: boolean;
}

/** Qui est touché, d'après les clés refusées (`precepteur-progression@enfant-…`, `precepteur-famille`). */
export function summarizeRefusedStorage(
  keys: readonly string[],
  profiles: ReadonlyArray<{ id: string; childName: string; demo: boolean }>
): RefusedStorageSummary {
  const names: string[] = [];
  let registry = false;
  for (const key of keys) {
    if (key === FAMILY_STORAGE_KEY) {
      registry = true;
      continue;
    }
    // Une clé d'un profil qui n'est plus dans le registre n'est à personne : elle ne nomme personne.
    const id = /^precepteur-[^@]+@(.+)$/u.exec(key)?.[1];
    const profile = id ? profiles.find((p) => p.id === id) : undefined;
    if (!profile) continue;
    const name = profile.childName.trim() || (profile.demo ? 'la démonstration' : 'un enfant sans prénom');
    if (!names.includes(name)) names.push(name);
  }
  return { names, registry };
}

/** « de Léa », « de Léa et d’Inès », « de Léa, d’Inès et de Noah ». */
export function listWithDe(names: readonly string[]): string {
  const items = names.map(de);
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`;
}

/** Ce qui n'est plus enregistré, en une ou deux phrases pour le parent. */
export function refusedStorageSentence(summary: RefusedStorageSummary): string {
  const parts: string[] = [];
  if (summary.names.length > 0) parts.push(`La progression ${listWithDe(summary.names)} n’est plus enregistrée.`);
  if (summary.registry) parts.push('La liste des enfants et le code parent de cet appareil ne sont plus enregistrés.');
  return parts.length > 0 ? parts.join(' ') : 'Une partie des données de cet appareil n’est plus enregistrée.';
}

/** Ce qui n'a pas été enregistré lors d'une visite précédente, en groupe nominal (« la progression de Léa et la liste des enfants… »). */
function earlierRefusalSubject(summary: RefusedStorageSummary): string {
  const parts: string[] = [];
  if (summary.names.length > 0) parts.push(`la progression ${listWithDe(summary.names)}`);
  if (summary.registry) parts.push('la liste des enfants et le code parent de cet appareil');
  return parts.length > 0 ? parts.join(' et ') : 'une partie des données de cet appareil';
}

/**
 * Un refus d'une visite PRÉCÉDENTE, resté sans suite : l'écriture n'a pas réussi avant que la page soit fermée, donc ce qui a été fait
 * ensuite a pu être perdu. Montré aux parents seulement (comme l'avis du moment), tant qu'ils ne l'ont pas lu.
 */
function EarlierRefusalNotice({
  earlier,
  profiles,
}: {
  earlier: EarlierStorageRefusal;
  profiles: ReadonlyArray<{ id: string; childName: string; demo: boolean }>;
}) {
  const what = earlierRefusalSubject(summarizeRefusedStorage(earlier.keys, profiles));
  const since = new Date(earlier.sinceUtc);
  const when = Number.isNaN(since.getTime()) ? '' : ` depuis le ${isoDayLabel(localIsoDay(since))},`;
  return (
    <div className="mb-5">
      <Callout tone="care" title="Des données n’ont peut-être pas été enregistrées">
        <p>
          Lors d’une visite précédente,{when} l’appareil a refusé d’enregistrer {what}. Ce qui a été fait ensuite est peut-être perdu.
        </p>
        <p>
          Vérifiez que les derniers devoirs et les dernières séances sont bien là. Puis téléchargez une sauvegarde dans{' '}
          <Link href="/parents/reglages#sauvegarde" className="font-medium text-ink underline underline-offset-2">
            Réglages › Sauvegarde
          </Link>
          . Aujourd’hui, tout s’enregistre normalement.
        </p>
        <p>
          <Button size="sm" variant="secondary" onClick={dismissEarlierStorageRefusal}>
            J’ai compris
          </Button>
        </p>
      </Callout>
    </div>
  );
}

/** Le résultat du dernier essai : il n'est montré que pour l'état qui l'a produit (sinon « Tout est enregistré » traînait après un nouveau refus). */
interface RetryOutcome {
  text: string;
  /** Tout est réécrit : le message vaut tant que rien n'est refusé. */
  ok: boolean;
  /** Début du refus pour lequel l'essai a eu lieu (`sinceUtc`) ; un nouveau refus a un autre début. */
  since: string | null;
}

export function StorageRefusedNotice({ variant }: { variant: 'banner' | 'details' }) {
  const health = useStorageHealth();
  const profiles = useChildProfiles();
  // « Réessayer l'enregistrement » : après avoir libéré de la place, ce qui n'était que dans la mémoire de la page est réécrit. Sans ce geste,
  // l'avis ne partait qu'au prochain changement de CE profil, et fermer la page à ce moment perdait ce qu'il promettait de garder.
  const [outcome, setOutcome] = useState<RetryOutcome | null>(null);
  const retry = () => {
    const since = health.sinceUtc;
    const result = retryStorageWrites();
    if (result.stillRefused === 0) {
      setOutcome({ ok: true, since: null, text: 'Tout est enregistré sur cet appareil.' });
      return;
    }
    // Ce qui reste refusé n'est pas toujours réécrivable : un enfant qu'on ne suit plus n'est réécrit que si sa valeur refusée a été gardée
    // (`unwrittenValue`, `retryStorageWrites`).
    const active = useFamilyStore.getState().activeProfileId;
    const rewritable = getStorageHealth().keys.filter(
      (key) => key === FAMILY_STORAGE_KEY || (active !== null && key.endsWith(`@${active}`)) || unwrittenValue(key) !== null
    ).length;
    setOutcome({
      ok: false,
      since,
      text:
        rewritable > 0
          ? 'Ce n’est pas encore enregistré. Gardez cette page ouverte. Vous pouvez aussi télécharger une sauvegarde de l’enfant suivi dans Réglages › Sauvegarde.'
          : 'Pour un autre enfant, les derniers changements n’ont pas pu être enregistrés et sont perdus : l’appareil garde la version d’avant. Pour l’enfant suivi, tout est enregistré.',
    });
  };
  const shown = outcome && (outcome.ok ? !health.refused : health.refused && outcome.since === health.sinceUtc) ? outcome.text : '';
  // La zone d'état est toujours à la même place, avant son texte : le résultat d'un essai réussi, qui fait disparaître l'avis, est annoncé
  // aussi (une zone créée avec son texte n'est pas annoncée de façon fiable).
  // Elle n'existe que tant qu'il y a un avis, ou qu'un essai a eu lieu : une page sans refus n'a pas de zone d'état de plus.
  const status =
    health.refused || outcome ? (
      <p role="status" aria-live="polite" className={shown && health.refused ? 'mb-5 text-[0.85rem] font-medium text-ink' : 'sr-only'}>
        {shown}
      </p>
    ) : null;
  // Toujours `<>{avis}{zone d'état}</>` : la zone d'état garde sa place (et son identité) quand l'avis apparaît ou disparaît.
  let notice: ReactNode = null;
  if (health.refused) {
    const sentence = refusedStorageSentence(summarizeRefusedStorage(health.keys, profiles));
    const retryButton = (
      <Button size="sm" variant="secondary" onClick={retry}>
        Réessayer l’enregistrement
      </Button>
    );
    notice =
      variant === 'banner' ? (
        <div role="alert" className="mb-5">
          <Callout tone="care" title="Les données ne s’enregistrent plus sur cet appareil">
            <p>
              {sentence} Ce qui est fait maintenant sera perdu si vous fermez ou rechargez cette page : gardez-la ouverte tant que
              cet avis est là.
            </p>
            <p className="flex flex-wrap items-center gap-3">
              <Link href="/parents/reglages#sauvegarde" className="font-medium text-ink underline underline-offset-2">
                Voir quoi faire
              </Link>
              {retryButton}
            </p>
          </Callout>
        </div>
      ) : (
        <Callout tone="care" title="Les données ne s’enregistrent plus">
          <p>
            {sentence} Il n’y a peut-être plus de place sur cet appareil, ou le navigateur bloque l’enregistrement. Un autre onglet ouvert
            sur le même travail peut aussi gêner.
          </p>
          <p>Ce qui a été fait depuis sera perdu si vous fermez ou rechargez cette page. Réglez d’abord le problème :</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Libérez de la place : supprimez des photos ou des applications de l’appareil. Vous pouvez aussi retirer la démonstration,
              dans « Profil de démonstration », ou effacer les données d’autres sites dans les réglages du navigateur.
            </li>
            <li>En navigation privée, ou avec les données des sites bloquées, rouvrez Précepteur dans une fenêtre normale.</li>
            <li>
              Avant de fermer la page, téléchargez une sauvegarde ci-dessous. Pour l’enfant suivi, elle contient aussi ce qui n’est pas
              encore enregistré. Pour les autres, elle contient seulement ce qui l’est déjà.
            </li>
          </ul>
          <p>Cet avis disparaît tout seul dès qu’un enregistrement réussit.</p>
          <p>{retryButton}</p>
        </Callout>
      );
  }

  // Tout s'écrit de nouveau cette fois-ci, mais un refus d'avant est resté sans suite : les parents le lisent une fois, en tête de page
  // (le détail des Réglages n'en dit rien de plus : ce n'est plus un problème à régler).
  const earlierNotice =
    variant === 'banner' && health.earlier && !health.refused ? (
      <EarlierRefusalNotice earlier={health.earlier} profiles={profiles} />
    ) : null;

  return (
    <>
      {notice}
      {earlierNotice}
      {status}
    </>
  );
}
