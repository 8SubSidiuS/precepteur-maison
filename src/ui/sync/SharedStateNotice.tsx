'use client';

/**
 * Réglages › Appareils de la famille : ce qui empêche de partager l'état de l'enfant suivi avec les autres appareils de la famille
 * (`SharedStateSync`, `sharedSyncReport.ts`), dit au parent en une phrase, avec le geste qui le lève. Jamais côté enfant : ce n'est
 * pas à lui d'y remédier. Rien tant que le partage fonctionne, que le profil ne suit aucun enfant de la famille, ou que la
 * synchronisation est éteinte sur le serveur (la section le dit déjà).
 *
 * « Réessayer maintenant » demande un échange tout de suite (sinon le suivant n'a lieu que 5 minutes après le blocage) ; ce qu'il
 * donne est annoncé. Une version plus récente de Précepteur ailleurs ne se lève qu'en rechargeant la page.
 */

import { RefreshCw, RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { sameChildName } from '@/stores/syncRecipients';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { Button } from '@/ui/kit';
import { BusyButton, Callout, LiveNote, useLiveMessage } from '@/ui/parents/blocks';
import { de } from '@/ui/text';
import { httpSharedStateTransport } from './sharedState';
import { askSharedSyncRetry, isUnsettledOutcome, useSharedSyncReport, type SharedSyncBlock } from './sharedSyncReport';

/** Sans résultat dans ce délai après « Réessayer maintenant », on le dit (l'échange suivant aura lieu de lui-même). */
const RETRY_ANSWER_MS = 20_000;

export interface SharedBlockContext {
  /** Prénom du profil suivi (jamais vide : « votre enfant » à défaut). */
  name: string;
  /** Le prénom que la liste de la famille donne à l'enfant que suit ce profil, s'il diffère et qu'on le connaît. */
  listedName: string | null;
  /** L'appareil est associé à la famille par le code famille (la section montre alors de qui il reçoit les devoirs). */
  paired: boolean;
}

/** Le titre et l'explication d'un blocage, pour un parent : ce qui se passe, ce qui est (ou n'est pas) partagé, quoi faire. */
export function sharedBlockText(block: SharedSyncBlock, { name, listedName, paired }: SharedBlockContext): { title: string; text: string } {
  switch (block) {
    case 'other-child':
      return {
        title: `Le travail ${de(name)} n’est pas partagé`,
        text:
          `Cet appareil suit ${name}, mais le serveur de votre famille connaît cet enfant sous ${listedName ? `le prénom ${listedName}` : 'un autre prénom'}. `
          + 'Pour ne jamais mélanger le travail de deux enfants, rien n’est partagé tant que les deux prénoms diffèrent. '
          + (listedName
            ? `S’il s’agit du même enfant, donnez-lui le prénom ${listedName} dans la section « Profil », puis réessayez.`
            : 'S’il s’agit du même enfant, donnez-lui dans la section « Profil » le prénom de la liste de la famille, puis réessayez.')
          + (paired ? ` Sinon, choisissez ci-dessous de qui ${name} reçoit les devoirs.` : ''),
      };
    case 'storage':
      return {
        title: 'Il n’y a plus de place sur cet appareil',
        text:
          `Ce que ${name} a fait sur les autres appareils n’a pas pu être enregistré sur celui-ci. `
          + 'Libérez de la place (un profil inutile, les données d’autres sites dans les réglages du navigateur), puis réessayez.',
      };
    case 'no-safety-copy':
      return {
        title: 'Le partage n’a pas pu commencer',
        text:
          `Avant de réunir le travail ${de(name)} sur cet appareil avec celui des autres appareils, Précepteur en garde une copie de sécurité ici. `
          + 'Elle n’a pas pu être enregistrée, sans doute faute de place : rien n’a été modifié. Libérez de la place, puis réessayez.',
      };
    case 'unavailable':
      return {
        title: `Le travail ${de(name)} n’est pas partagé`,
        text:
          'Il n’a pas pu être préparé pour les autres appareils : il est trop volumineux, ou cet appareil n’a plus de place pour tout '
          + 'enregistrer. Rien n’a été effacé ici. Libérez de la place dans le navigateur, puis réessayez. Si rien ne change, demandez '
          + 'de l’aide à la personne qui a installé Précepteur.',
      };
    case 'refused':
      return {
        title: 'Cet appareil n’a pas accès au partage',
        text: paired
          ? `Le serveur de votre famille ne partage pas le travail ${de(name)} avec cet appareil : il ne reçoit pas cet enfant. `
            + `Vérifiez ci-dessous de qui ${name} reçoit les devoirs, enregistrez, puis réessayez.`
          : `Le serveur de votre famille ne partage pas le travail ${de(name)} avec cet appareil : il n’est pas relié à la famille, `
            + 'et aucun parent n’y est connecté. Reliez-le avec le code famille, ou connectez-vous avec le compte Précepteur d’un parent.',
      };
    case 'outdated':
      return {
        title: 'Une version plus récente de Précepteur est utilisée ailleurs',
        text:
          'Un autre appareil de la famille a déjà la nouvelle version. Rechargez la page pour mettre celle-ci à jour : '
          + `d’ici là, le travail ${de(name)} n’est plus partagé depuis cet appareil.`,
      };
  }
}

/** Recharge la page (à part pour les tests : jsdom ne recharge pas). */
export const pageReload = { run: () => window.location.reload() };

export function SharedStateNotice({ paired }: { paired: boolean }) {
  const profileId = useFamilyStore((s) => s.activeProfileId);
  const followed = useFamilyStore((s) => s.profiles.find((p) => p.id === s.activeProfileId)?.syncChildKey);
  const name = useProfileStore((s) => s.childName.trim()) || 'votre enfant';
  const report = useSharedSyncReport(profileId);
  const block = report?.block ?? null;
  const { message, say, clear } = useLiveMessage();
  // « Réessayer maintenant » : pour quel profil on attend la réponse, et le rang du dernier résultat noté avant la demande.
  const [waiting, setWaiting] = useState<{ profileId: string; after: number } | null>(null);
  const [listed, setListed] = useState<{ key: string; name: string } | null>(null);

  // Un autre enfant choisi : ce qui a été dit ne vaut plus. Un blocage qui change (ou se lève) sans nouvel essai en cours : la réponse
  // d'un essai d'avant non plus (« toujours bloqué » ne doit pas rester une fois le partage rétabli de lui-même).
  const [seen, setSeen] = useState({ profileId, block });
  if (seen.profileId !== profileId || seen.block !== block) {
    const otherChild = seen.profileId !== profileId;
    setSeen({ profileId, block });
    if (otherChild) setWaiting(null);
    if (otherChild || !waiting) clear();
  }

  // Autre prénom : celui que la liste de la famille donne à l'enfant suivi, pour que le parent voie les deux.
  const key = typeof followed === 'string' ? followed : null;
  useEffect(() => {
    if (block !== 'other-child' || !key) return;
    const controller = new AbortController();
    void httpSharedStateTransport.children(controller.signal).then((list) => {
      if (controller.signal.aborted || typeof list === 'string') return;
      const entry = list.children.find((child) => child.key === key);
      if (entry && !entry.placeholder) setListed({ key, name: entry.name });
    });
    return () => controller.abort();
  }, [block, key]);
  const listedName = listed && listed.key === key && !sameChildName(listed.name, name) ? listed.name : null;

  // La réponse au nouvel essai : le premier résultat établi qui suit la demande.
  useEffect(() => {
    if (!waiting || !report || waiting.profileId !== profileId || report.seq <= waiting.after || isUnsettledOutcome(report.last)) return;
    setWaiting(null);
    if (report.block) say('Nouvel essai : toujours bloqué.', 'trouble');
    else if (report.last === 'synced') say(`C’est réglé : le travail ${de(name)} est de nouveau partagé.`);
    else if (report.last === 'no-child') say(`Ce profil n’est relié à aucun enfant de la famille : le travail ${de(name)} reste sur cet appareil.`, 'neutral');
    else say('Le partage n’est plus bloqué.', 'neutral');
  }, [waiting, report, profileId, name, say]);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => {
      setWaiting(null);
      say('Pas de réponse du serveur pour l’instant : Précepteur réessaiera tout seul.', 'trouble');
    }, RETRY_ANSWER_MS);
    return () => window.clearTimeout(timer);
  }, [waiting, say]);

  const success = report?.syncedAt && report.last !== 'no-child' && report.last !== 'disabled' ?
    <p className="text-sm text-ink-soft">Dernier partage réussi sur cet appareil le {new Date(report.syncedAt).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})}.</p> : null;
  if (!profileId || (!block && !message && !waiting)) return profileId ? success : null;
  const texts = block ? sharedBlockText(block, { name, listedName, paired }) : null;
  const retry = () => {
    setWaiting({ profileId, after: report?.seq ?? 0 });
    say('Nouvel essai…', 'neutral');
    askSharedSyncRetry(profileId);
  };

  return (
    <div className="space-y-2">
      {success}
      {texts ? (
        <Callout tone="care" title={texts.title}>
          <p>{texts.text}</p>
          <p className="pt-1">
            {block === 'outdated' ? (
              <Button size="sm" variant="secondary" icon={<RotateCw />} onClick={() => pageReload.run()}>
                Recharger la page
              </Button>
            ) : (
              <BusyButton size="sm" variant="secondary" icon={<RefreshCw />} busy={waiting !== null} onClick={retry}>
                Réessayer maintenant
              </BusyButton>
            )}
          </p>
        </Callout>
      ) : null}
      <LiveNote message={message} />
    </div>
  );
}
