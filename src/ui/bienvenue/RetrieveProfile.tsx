'use client';

/**
 * « Vous avez déjà utilisé Précepteur ? Retrouver un profil » : sur un appareil sans autre profil, avant
 * d'en commencer un vierge, le parent peut retrouver un enfant déjà connu, depuis le coffre de la famille
 * (si la synchronisation est activée sur le serveur) ou depuis un fichier de sauvegarde. Rien n'est
 * demandé au réseau tant que le parent n'a pas ouvert ce panneau.
 *
 * Le coffre est cloisonné par enfant, comme les devoirs. L'appareil n'a pas de rôle (parents et enfants s'en servent) :
 * - avec la confirmation parent de ce navigateur (clé d'accès ou code de connexion parent, vérifiés par le serveur), on liste et
 *   restaure toutes les sauvegardes ;
 * - sans elle, on ne voit que celles des enfants auxquels l'appareil est rattaché. Fraîchement associé, il n'est rattaché à
 *   personne : l'étape « de quel enfant est cet appareil ? » vient avant la liste, et demande le code famille (celui qui vient
 *   d'être saisi est gardé en mémoire le temps de cette étape, jamais écrit nulle part). Une sauvegarde faite avant le
 *   cloisonnement n'a pas de clé d'enfant : seul un parent qui a confirmé son accès la voit, et l'écran le dit.
 *
 * L'option « coffre » ne disparaît pas sans le dire : serveur muet, synchronisation éteinte et association perdue ont chacun leur
 * phrase. Chaque étape est annoncée, et le focus suit (le titre du coffre à chaque changement d'étape, le bouton d'origine quand la
 * carte de restauration se referme).
 */

import { FolderOpen, Link2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { RestorableBackup } from '@/stores/profileArchiveFormat';
import { DEFAULT_SYNC_CHILD_KEY, receivingKeys, setProfileSyncRecipient } from '@/stores/syncRecipients';
import { useBackupOperationGuard } from '@/ui/backup/useBackupOperationGuard';
import { BackupFileInput } from '@/ui/backup/BackupFileInput';
import { longDateTime } from '@/ui/backup/files';
import { RestoreCard } from '@/ui/backup/RestoreCard';
import { Button, Card } from '@/ui/kit';
import { NO_PASSWORD_MANAGER } from '@/ui/lib/codeField';
import { useRestoreFocus } from '@/ui/lib/focusSafety';
import { SITE_SIGN_IN_TEXT } from '@/ui/lib/siteGate';
import { BusyButton, Callout, LiveNote, useLiveMessage } from '@/ui/parents/blocks';
import { SelectField, TextField } from '@/ui/parents/fields';
import { de } from '@/ui/text';
import { fetchVaultBackup, useVaultList, type VaultEntry } from '@/ui/sync/backupClient';
import {
  fetchSyncStatus,
  pairDevice,
  setDeviceChildKeys,
  SYNC_CODE_MIN_LENGTH,
  useSyncFamily,
  type SyncFamilyMember,
  type SyncStatus,
} from '@/ui/sync/client';
import { ParentRightsGate } from '@/ui/sync/ParentRightsGate';
import { associationUnconfirmedText, CODE_ERRORS, guardedErrorText, LOST_ASSOCIATION_TEXT, pairErrorText, waitText } from '@/ui/sync/messages';

/** Version du coffre dont vient la sauvegarde choisie : l'appareil s'y base ensuite (voir `noteRestoredFromVault`). */
interface VaultOrigin {
  savedAtUtc: string;
  current: boolean;
  /** Enfant dont c'est la copie (clé des devoirs) : le profil retrouvé reçoit désormais ses devoirs. */
  childKey?: string | null;
}

/** Prénoms des enfants auxquels cet appareil est rattaché (la liste famille les nomme ; sans elle, on ne les devine pas). */
function attachedNames(keys: readonly string[], members: SyncFamilyMember[] | null | 'offline'): string {
  if (!Array.isArray(members)) return keys.length > 1 ? 'des enfants de la famille' : 'un enfant de la famille';
  return keys
    .map((key) => members.find((m) => m.key === key)?.name ?? (key === DEFAULT_SYNC_CHILD_KEY ? 'un enfant sans prénom' : 'un enfant retiré de la famille'))
    .join(', ');
}

function VaultSource({
  status,
  onStatus,
  onPick,
}: {
  status: SyncStatus;
  onStatus: (status: SyncStatus) => void;
  onPick: (backup: RestorableBackup, vault: VaultOrigin) => void;
}) {
  const ready = status.paired && !status.awaitingFirstKey;
  // Sans droits parent, le coffre ne montre que les enfants auxquels l'appareil est rattaché.
  const scoped = !status.parentRights;
  // Fraîchement associé, l'appareil n'est rattaché à aucun enfant : le serveur ne lui montrerait rien. On choisit d'abord, ou un
  // parent confirme son accès.
  const [choosing, setChoosing] = useState(false);
  const [confirmingParent, setConfirmingParent] = useState(false);
  const needsChild = ready && scoped && (status.childKeys.length === 0 || choosing);
  const stage = !ready ? 'pair' : needsChild ? 'attach' : 'list';
  // Une lecture du coffre commencée ici ne sert plus si l'écran se ferme ou si le profil change entre-temps.
  const { capture } = useBackupOperationGuard();
  const { entries, refresh } = useVaultList(stage === 'list');
  const { members, refresh: refreshMembers } = useSyncFamily(ready && scoped);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Le code saisi pour associer l'appareil sert encore à le rattacher à un enfant (le serveur le redemande) ; en mémoire seulement.
  const [rememberedCode, setRememberedCode] = useState<string | null>(null);
  const [typedCode, setTypedCode] = useState('');
  const [chosenKey, setChosenKey] = useState('');
  const live = useLiveMessage();
  const minLength = status.codeMinLength || SYNC_CODE_MIN_LENGTH;

  // Le focus suit l'étape : l'association fait place au choix de l'enfant, puis à la liste, et le bouton qu'on vient d'activer disparaît.
  const heading = useRef<HTMLHeadingElement>(null);
  const lastStage = useRef(stage);
  useEffect(() => {
    if (lastStage.current !== stage) heading.current?.focus();
    lastStage.current = stage;
  }, [stage]);

  // Le résultat de la lecture du coffre est annoncé : la liste apparaît sans que rien ne dise qu'elle est là.
  const announcedList = useRef<unknown>(null);
  useEffect(() => {
    if (stage !== 'list' || entries === null || entries === announcedList.current) return;
    announcedList.current = entries;
    if (entries === 'offline') live.say('Le coffre n’a pas pu être lu.', 'trouble');
    else if (entries.length === 0) live.say('Le coffre ne contient aucune sauvegarde pour cet appareil.', 'neutral');
    else live.say(`${entries.length} ${entries.length > 1 ? 'sauvegardes trouvées' : 'sauvegarde trouvée'} dans le coffre.`, 'neutral');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `live.say` est stable.
  }, [stage, entries]);

  const pair = async (event: FormEvent) => {
    event.preventDefault();
    const typed = code.trim();
    if (!typed || busy) return;
    if (typed.length < minLength) {
      setError(`Le code famille compte ${minLength} caractères au moins : vérifiez qu’il est complet.`);
      return;
    }
    setBusy(true);
    setError(null);
    // Même appel que Réglages › Appareils : pas de rôle à choisir.
    const outcome = await pairDevice(typed);
    if (outcome.result !== 'ok') {
      setBusy(false);
      setError(pairErrorText(outcome));
      return;
    }
    // L'association n'est annoncée qu'une fois relue sur le serveur : un « oui » dont le cookie n'a pas été gardé ne crée rien.
    const next = await fetchSyncStatus();
    setBusy(false);
    onStatus(next);
    if (!next.reachable || !next.enabled || !next.paired) {
      setError(associationUnconfirmedText(next.reachable));
      return;
    }
    setCode('');
    setRememberedCode(next.parentRights ? null : typed);
    live.say(
      next.parentRights
        ? 'Appareil relié. Votre accès parent est confirmé sur ce navigateur : lecture du coffre…'
        : 'Appareil relié à la famille. Choisissez maintenant de quel enfant il s’agit, ou confirmez votre accès parent.',
      'ok'
    );
  };

  const attach = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const confirmCode = rememberedCode ?? typedCode.trim();
    if (!chosenKey) {
      setError('Choisissez l’enfant à qui est cet appareil.');
      return;
    }
    if (!confirmCode) {
      setError(CODE_ERRORS['code-required']);
      return;
    }
    setBusy(true);
    setError(null);
    // Le serveur redemande le code famille : un enfant ne peut pas se rattacher seul aux sauvegardes d'un frère ou d'une sœur.
    const keys = receivingKeys([...status.childKeys, chosenKey]);
    const result = await setDeviceChildKeys(keys, confirmCode);
    if (!result.ok) {
      setBusy(false);
      setError(guardedErrorText(CODE_ERRORS, result));
      return;
    }
    const next = await fetchSyncStatus();
    setBusy(false);
    onStatus(next);
    if (!next.paired || !next.childKeys.includes(chosenKey)) {
      setError('Le choix de l’enfant n’a pas été enregistré. Réessayez dans un instant.');
      return;
    }
    setRememberedCode(null);
    setTypedCode('');
    setChoosing(false);
    live.say(`Cet appareil est relié à : ${attachedNames([chosenKey], members)}. Lecture du coffre…`, 'ok');
    if (entries !== null) void refresh();
  };

  // Une copie d'avant le cloisonnement n'a pas d'enfant indiqué : seul un parent qui a confirmé son accès la voit. La confirmation
  // relit l'état ; le coffre est relu dès que les droits parent sont là.
  const recheck = async () => {
    const next = await fetchSyncStatus();
    onStatus(next);
    return next;
  };
  const granted = status.parentRights;
  useEffect(() => {
    if (!granted) return;
    setConfirmingParent(false);
    setChoosing(false);
    setRememberedCode(null);
    if (stage === 'list') void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seulement quand les droits parent s'ouvrent.
  }, [granted]);

  const pick = async (entry: VaultEntry) => {
    const isCurrent = capture();
    setBusy(true);
    setError(null);
    const found = await fetchVaultBackup(entry.profileId);
    if (!isCurrent()) return;
    setBusy(false);
    if (found.ok) {
      onPick(found.backup, { savedAtUtc: found.entry?.savedAtUtc ?? entry.savedAtUtc, current: true, childKey: found.entry?.childKey ?? entry.childKey });
      return;
    }
    if (found.reason === 'not-found') setError('Cette sauvegarde n’est plus dans le coffre. Choisissez-en une autre, ou un fichier de sauvegarde.');
    else if (found.reason === 'rate-limited') setError(`Trop de demandes en peu de temps. ${waitText(found.retryAfterS)}`);
    else if (found.reason === 'signed-out') setError(SITE_SIGN_IN_TEXT);
    else if (found.reason === 'refused') setError('Le coffre a refusé : cet appareil n’est plus relié à la famille, ou n’est pas relié à cet enfant. Rechargez la page pour recommencer.');
    // Serveur muet, ou sauvegarde qui ne passe pas la vérification (contenu ou PDF altéré).
    else setError('La sauvegarde du coffre n’a pas pu être lue ou vérifiée. Réessayez dans un instant.');
  };

  const choices: Array<{ key: string; label: string }> = Array.isArray(members)
    ? members.length > 0
      ? members.map((m) => ({ key: m.key, label: m.name }))
      : [{ key: DEFAULT_SYNC_CHILD_KEY, label: 'Mon enfant (aucun prénom enregistré dans la famille)' }]
    : [];
  const alreadyAttached = new Set(status.childKeys);
  const open = choices.filter((choice) => !alreadyAttached.has(choice.key));

  return (
    <div className="space-y-3">
      <h3 ref={heading} tabIndex={-1} className="text-[1rem] text-ink outline-none">
        Depuis le coffre familial
      </h3>
      {stage === 'pair' ? (
        <form onSubmit={pair} className="space-y-3">
          {status.lost ? (
            <Callout tone="care" title="Cet appareil n’est plus relié">
              <p>{LOST_ASSOCIATION_TEXT}</p>
            </Callout>
          ) : null}
          <p className="text-[0.88rem] text-ink-soft">
            {status.awaitingFirstKey
              ? 'Cet appareil a été relié avant la mise à jour de sécurité : saisissez à nouveau le code famille.'
              : 'Le coffre familial est une copie en ligne du travail de vos enfants, sur le serveur de votre famille. Pour l’ouvrir, saisissez le code famille : le code long qui relie vos appareils. Cet appareil sera alors relié à la famille.'}
          </p>
          <TextField
            label="Code famille"
            hint="Si vous ne l’avez pas, demandez-le à la personne qui a installé Précepteur."
            type="password"
            {...NO_PASSWORD_MANAGER}
            value={code}
            disabled={busy}
            onChange={(e) => {
              setCode(e.target.value);
              setError(null);
            }}
            error={error ?? undefined}
            className="max-w-sm"
          />
          <p className="text-[0.82rem] text-ink-soft">
            Ensuite, vous direz quel enfant utilise cet appareil, pour voir ses sauvegardes. Un parent peut voir toutes les
            sauvegardes de la famille, même les plus anciennes, en confirmant son accès.
          </p>
          <BusyButton type="submit" variant="secondary" icon={<Link2 />} disabled={!code.trim()} busy={busy}>
            Voir les sauvegardes du coffre
          </BusyButton>
        </form>
      ) : stage === 'attach' ? (
        <form onSubmit={attach} className="space-y-3">
          <p className="text-[0.88rem] text-ink-soft">
            Cet appareil est relié à la famille. Dites maintenant quel enfant l’utilise : le coffre montrera ses sauvegardes.
          </p>
          {members === null ? (
            <p className="text-[0.9rem] text-ink-soft">Recherche des prénoms de la famille…</p>
          ) : members === 'offline' ? (
            <p className="flex flex-wrap items-center gap-2 text-[0.9rem] text-ink-soft">
              Les prénoms de la famille n’ont pas pu être lus.
              <Button size="sm" variant="ghost" onClick={() => void refreshMembers()}>
                Réessayer
              </Button>
            </p>
          ) : open.length === 0 ? (
            <p className="text-[0.9rem] text-ink-soft">Cet appareil est déjà relié à tous les enfants de la famille.</p>
          ) : (
            <>
              <SelectField
                label="Cet appareil est celui de"
                value={chosenKey}
                disabled={busy}
                onChange={(event) => setChosenKey(event.target.value)}
                className="max-w-md"
              >
                <option value="" disabled>
                  Choisir un enfant
                </option>
                {open.map((choice) => (
                  <option key={choice.key} value={choice.key}>
                    {choice.label}
                  </option>
                ))}
              </SelectField>
              {rememberedCode === null ? (
                <TextField
                  label="Code famille"
                  hint="Il est demandé pour confirmer votre choix. Il n’est pas enregistré sur cet appareil."
                  type="password"
                  autoComplete="off"
                  value={typedCode}
                  disabled={busy}
                  onChange={(e) => setTypedCode(e.target.value)}
                  className="max-w-sm"
                />
              ) : null}
            </>
          )}
          {error ? (
            <p role="alert" className="text-[0.85rem] font-medium text-hint">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <BusyButton type="submit" variant="secondary" icon={<Link2 />} busy={busy} disabled={open.length === 0}>
              Relier cet appareil à cet enfant
            </BusyButton>
            {status.childKeys.length > 0 ? (
              <Button variant="ghost" onClick={() => setChoosing(false)}>
                Annuler
              </Button>
            ) : null}
            {confirmingParent ? null : (
              <Button variant="ghost" onClick={() => setConfirmingParent(true)}>
                Je suis parent : voir toutes les sauvegardes
              </Button>
            )}
          </div>
        </form>
      ) : entries === null ? (
        <p className="text-[0.9rem] text-ink-soft">Lecture du coffre…</p>
      ) : entries === 'offline' ? (
        <p className="flex flex-wrap items-center gap-2 text-[0.9rem] text-ink-soft">
          Le coffre n’a pas pu être lu.
          <Button size="sm" variant="ghost" onClick={() => void refresh()}>
            Réessayer
          </Button>
        </p>
      ) : (
        <>
          {scoped ? (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.85rem] text-ink-soft">
              Cet appareil est relié à : {attachedNames(status.childKeys, members)}. Il ne voit que les sauvegardes de{' '}
              {status.childKeys.length > 1 ? 'ces enfants' : 'cet enfant'}.
              <Button size="sm" variant="ghost" onClick={() => setChoosing(true)}>
                Relier à un autre enfant
              </Button>
            </p>
          ) : null}
          {entries.length === 0 ? (
            scoped ? (
              <Callout title="Aucune sauvegarde pour cet appareil">
                <p>
                  Le coffre n’a pas de sauvegarde pour : {attachedNames(status.childKeys, members)}. Une ancienne sauvegarde est peut-être
                  rangée sans prénom : seul un parent peut la voir. Confirmez votre accès avec votre clé d’accès (empreinte, visage ou code
                  de votre appareil) ou avec un code de connexion parent. Vous pouvez aussi choisir un fichier de sauvegarde ci-dessous.
                </p>
                {confirmingParent ? null : (
                  <p className="pt-1">
                    <Button size="sm" variant="secondary" onClick={() => setConfirmingParent(true)}>
                      Confirmer mon accès parent
                    </Button>
                  </p>
                )}
              </Callout>
            ) : (
              <p className="text-[0.9rem] text-ink-soft">Le coffre familial est vide : aucun profil n’y a été sauvegardé.</p>
            )
          ) : (
            <ul className="space-y-2">
              {entries.map((entry) => (
                <li key={entry.profileId} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-line/70 bg-raised px-3.5 py-2.5">
                  <span className="min-w-0 flex-1 basis-44">
                    <span className="block font-semibold text-ink">{entry.childName}</span>
                    <span className="block text-[0.8rem] text-ink-soft">
                      Sauvegardé le {longDateTime(entry.savedAtUtc)} depuis {entry.deviceLabel}
                    </span>
                  </span>
                  {/* Le nom accessible commence par le texte visible (« Retrouver ce profil »), puis dit de qui il s'agit. */}
                  <BusyButton
                    size="sm"
                    variant="secondary"
                    busy={busy}
                    aria-label={`Retrouver ce profil ${de(entry.childName)}`}
                    onClick={() => void pick(entry)}
                  >
                    Retrouver ce profil
                  </BusyButton>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {ready && confirmingParent && scoped ? (
        <ParentRightsGate
          status={status}
          onRecheck={recheck}
          intro={<p className="text-[0.88rem] text-ink-soft">Seul un parent peut voir toutes les sauvegardes du coffre.</p>}
        >
          {null}
        </ParentRightsGate>
      ) : null}
      {stage === 'list' && error ? (
        <p role="alert" className="text-[0.85rem] font-medium text-hint">
          {error}
        </p>
      ) : null}
      <LiveNote message={live.message} />
    </div>
  );
}

/** Ce que l'écran qui suit doit savoir de la restauration. */
export interface RetrievedInfo {
  /** Cet appareil est-il associé à la famille (il dira alors ce qu'il reçoit) ? */
  paired: boolean;
}

export function RetrieveProfile({ onRestored, onRestoringChange }: { onRestored: (profileId: string, info: RetrievedInfo) => void; onRestoringChange?: (restoring: boolean) => void }) {
  const panelId = useId();
  const [open, setOpen] = useState(false);

  const [pending, setPending] = useState<{ backup: RestorableBackup; source: 'file' | 'vault'; vault?: VaultOrigin } | null>(null);
  // « Annuler » ferme la carte de restauration : le focus revient au bouton qui l'a ouverte, pas à la page.
  const opener = useRef<HTMLElement | null>(null);
  useRestoreFocus(pending !== null, opener);
  const choose = (next: { backup: RestorableBackup; source: 'file' | 'vault'; vault?: VaultOrigin }) => {
    if (pending === null) {
      const active = document.activeElement;
      opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    }
    setPending(next);
  };


  return (
    <Card tone="plain" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-medium text-ink">Vous avez déjà utilisé Précepteur ?</p>
        <Button variant="secondary" icon={<FolderOpen />} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((on) => !on)}>
          Retrouver un profil
        </Button>
      </div>
      {open ? (
        <div id={panelId} className="space-y-5">
          <p className="text-[0.88rem] text-ink-soft">
            Retrouvez le profil de votre enfant, avec sa progression, ses réglages et son compagnon, sans tout recommencer. Les PDF de son
            cartable reviennent aussi, sauf si la sauvegarde est ancienne.
          </p>
          <div className="space-y-2">
            <h3 className="text-[1rem] text-ink">Depuis un fichier</h3>
            <BackupFileInput
              label="Fichier de sauvegarde"
              hint="Le fichier « Sauvegarde … .json » téléchargé depuis l’Espace Parents, Réglages › Sauvegarde."
              onBackup={(backup) => choose({ backup, source: 'file' })}
            />
          </div>
          {pending ? (
            <RestoreCard
              backup={pending.backup}
              source={pending.source}
              vault={pending.vault}
              onRestored={(profileId) => {
                onRestored(profileId, { paired: false });
              }}
              onCancel={() => setPending(null)}
              onRestoringChange={onRestoringChange}
            />
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
