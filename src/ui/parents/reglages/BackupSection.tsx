'use client';

/**
 * Réglages › Sauvegarde. Trois protections complémentaires :
 * 1. demander au navigateur de ne pas effacer les données de cet appareil (stockage persistant) ;
 * 2. un fichier de sauvegarde par enfant, téléchargé puis rangé où l'on veut (aucun réseau) ;
 * 3. le coffre de la famille, option éteinte par défaut : une copie envoyée au serveur de la famille, et
 *    à lui seul, tant que la synchronisation est activée et l'appareil associé.
 * Restaurer un profil (fichier ou coffre) passe toujours par une carte de confirmation ; remplacer un
 * profil existant demande un second clic explicite, et met d'abord son état actuel de côté (on peut y revenir).
 * Quand deux appareils se sont écartés sur un même profil, le parent choisit quelle version garder.
 */

import { Download, HardDriveUpload, ShieldCheck, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  getPendingCartableDeletionCount,
  getPendingCartableReactivationCount,
  resumeCartableDeletions,
  subscribeCartableDeletions,
} from '@/stores/cartable';
import { CreationCounts } from './CreationCounts';
import { BackupCapacity } from '@/ui/backup/BackupCapacity';
import { snapshotProfileResult } from '@/stores/backup';
import { readArchiveSafetyCopy, snapshotProfileArchive } from '@/stores/profileArchive';
import { profileFromBackup, type RestorableBackup } from '@/stores/profileArchiveFormat';
import { readPersistence, requestPersistentStorage, type PersistenceState } from '@/stores/persistence';
import { forgetSessionChoice, useChildProfiles, type ChildProfileSummary } from '@/stores/profiles';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { BackupFileInput } from '@/ui/backup/BackupFileInput';
import { downloadBackup, longDateTime, sizeLabel } from '@/ui/backup/files';
import { RestoreCard } from '@/ui/backup/RestoreCard';
import { useBackupOperationGuard } from '@/ui/backup/useBackupOperationGuard';
import { Button, Card, Chip, Toggle } from '@/ui/kit';
import { useRestoreFocus } from '@/ui/lib/focusSafety';
import { SITE_SIGN_IN_TEXT } from '@/ui/lib/siteGate';
import { ProjectDeletionStatus } from '@/ui/programming/ProjectDeletionStatus';
import { de } from '@/ui/text';
import { deleteVaultBackup, fetchVaultBackup, useVaultList, type VaultEntry } from '@/ui/sync/backupClient';
import { useSyncStatus, type SyncStatus } from '@/ui/sync/client';
import { ParentRightsGate } from '@/ui/sync/ParentRightsGate';
import { waitText } from '@/ui/sync/messages';
import { sendProfileToVaultWithDelay, type ProfileSendOutcome } from '@/ui/sync/useAutoBackup';
import { VaultBlockedNotice } from '@/ui/sync/VaultBlockedNotice';
import { clearVaultConflict, forgetVaultRecord, readVaultRecord, type VaultBlockReason } from '@/ui/sync/vaultRecord';
import { BusyButton, Callout, Disclosure, EmptyState, LiveNote, Section, Subhead, useLiveMessage, type NoteTone } from '../blocks';
import { RetryButton } from '../RetryButton';
import { CheckRow } from '../fields';
import { listWithDe, StorageRefusedNotice } from './StorageRefusedNotice';
import { errorMessage } from '@/shared/errorMessage';

type ArchiveSafetyCopy = Awaited<ReturnType<typeof readArchiveSafetyCopy>>;

const displayName = (profile: Pick<ChildProfileSummary, 'childName'>) => profile.childName || 'Nouveau profil';

/**
 * Le message de réussite d'une restauration qui change l'enfant suivi. Restaurer un autre enfant (ou un enfant absent de l'appareil)
 * le rend actif, donc `ParentShell` remonte toute la page (clé = enfant suivi) : le message écrit par l'ancienne instance était perdu,
 * et la carte de restauration se fermait sans rien dire. La restauration (PDF du cartable compris) attend le navigateur : la page peut
 * être remontée avant ou après la fin. Si la nouvelle instance est déjà là, elle reçoit le message (`mountedSections`) ; sinon elle le
 * reprend à son montage. Il n'est gardé que le temps de ce remontage (2 s), jamais pour une visite ultérieure.
 */
let noteAfterRemount: { profileId: string; text: string } | null = null;
const REMOUNT_NOTE_MS = 2000;
const mountedSections = new Set<(profileId: string, text: string) => void>();

/** Remet le message d'une restauration à la page montée, ou le garde pour celle qui va l'être. */
function carryRestoredNote(profileId: string, text: string): void {
  if (mountedSections.size > 0) {
    for (const deliver of mountedSections) deliver(profileId, text);
    return;
  }
  noteAfterRemount = { profileId, text };
  window.setTimeout(() => {
    if (noteAfterRemount?.text === text) noteAfterRemount = null;
  }, REMOUNT_NOTE_MS);
}

/** Une suppression (ou une réouverture) du cartable attend encore le navigateur : on le dit, avec de quoi réessayer. */
function CartableStorageStatus() {
  const pending = useSyncExternalStore(subscribeCartableDeletions, getPendingCartableDeletionCount, () => 0);
  const restoring = useSyncExternalStore(subscribeCartableDeletions, getPendingCartableReactivationCount, () => 0);
  if (!pending && !restoring) return null;
  return <div role="status" className="space-y-2 rounded-xl border-2 border-buoy p-3">
    {pending > 0 && <p>Les PDF du cartable de {pending} profil{pending > 1 ? 's' : ''} à supprimer ne sont pas encore effacés de cet appareil. Ils ne s’ouvrent plus, mais le navigateur n’a pas confirmé leur suppression.</p>}
    {restoring > 0 && <p>Le cartable du profil restauré n’est pas encore rouvert : le navigateur n’a pas répondu. Les PDF déjà effacés ne reviendront pas.</p>}
    <Button size="sm" onClick={() => void resumeCartableDeletions()}>Réessayer pour le cartable</Button>
  </div>;
}

/** Ce que la carte de restauration doit savoir : d'où vient la sauvegarde, et de quelle version du coffre. */
interface PendingRestore {
  backup: RestorableBackup;
  source: 'file' | 'vault' | 'safety';
  vault?: { savedAtUtc: string; current: boolean };
}

/* ---------- 1. Stockage de cet appareil ---------- */

function StorageProtection({ onNote }: { onNote: (note: string, tone?: NoteTone) => void }) {
  const [state, setState] = useState<PersistenceState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void readPersistence().then((next) => {
      if (alive) setState(next);
    });
    return () => {
      alive = false;
    };
  }, []);

  const protect = async () => {
    setBusy(true);
    const next = await requestPersistentStorage();
    setBusy(false);
    setState(next);
    if (next === 'persistent') onNote('Les données de cet appareil sont maintenant protégées.');
    else onNote('Le navigateur n’a pas accepté pour le moment. Une sauvegarde reste la meilleure protection.', 'trouble');
  };

  return (
    <div className="space-y-2.5">
      <Subhead>Les données de cet appareil</Subhead>
      <StorageRefusedNotice variant="details" />
      <p className="flex flex-wrap items-center gap-2 text-[0.9rem] text-ink">
        {state === null ? (
          'Vérification…'
        ) : state === 'persistent' ? (
          <>
            <Chip tone="kelp">Protégées</Chip>
            Le navigateur garde les données de Précepteur, même quand la place manque.
          </>
        ) : state === 'best-effort' ? (
          <>
            <Chip tone="wax">Non protégées</Chip>
            Le navigateur peut effacer les données de Précepteur s’il manque de place, ou après plusieurs jours sans visite
            (Safari).
          </>
        ) : (
          'Ce navigateur ne dit pas si les données sont protégées. Une sauvegarde reste la meilleure protection.'
        )}
      </p>
      {state === 'persistent' ? null : (
        <BusyButton variant="secondary" size="sm" icon={<ShieldCheck />} busy={busy} onClick={() => void protect()}>
          Protéger les données de cet appareil
        </BusyButton>
      )}
      {state === 'best-effort' ? (
        <p className="text-[0.85rem] text-ink-soft">
          Ce bouton demande au navigateur de ne pas les effacer tout seul. Il ne protège pas contre la perte ou la panne de l’appareil :
          faites aussi une sauvegarde.
        </p>
      ) : null}
      <Callout tone="care" title="Sur iPad et iPhone">
        <p>
          Précepteur installé sur l’écran d’accueil et Précepteur ouvert dans Safari gardent des données séparées. Utilisez
          toujours le même, et faites une sauvegarde avant d’en changer.
        </p>
      </Callout>
    </div>
  );
}

/* ---------- 2. Un fichier par enfant ---------- */

/**
 * Deux appareils ont sauvegardé le même profil chacun de leur côté : le serveur a refusé l'envoi de celui-ci
 * plutôt que d'écraser l'autre, et l'envoi automatique est en pause. Le parent choisit la version à garder.
 */
function ConflictNotice({
  profile,
  vaultOn,
  entry,
  onKeepThisDevice,
  onTakeVault,
}: {
  profile: ChildProfileSummary;
  /** Le coffre est-il allumé ici ? Éteint, l'envoi automatique n'est pas « en pause » : il est éteint. */
  vaultOn: boolean;
  entry: VaultEntry | undefined;
  onKeepThisDevice: () => Promise<void>;
  onTakeVault: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const askKeep = useRef<HTMLButtonElement>(null);
  useRestoreFocus(confirming, askKeep);
  const keepQuestionId = useId();
  return (
    <div className="space-y-3">
      <Callout tone="care" title={`Un autre appareil a sauvegardé une version plus récente ${de(profile.childName)}`}>
        <p>
          {entry ? `La version du coffre date du ${longDateTime(entry.savedAtUtc)} (${entry.deviceLabel}). ` : ''}
          {vaultOn
            ? 'L’envoi automatique de cet appareil est en pause pour ce profil : rien n’est écrasé tant que vous n’avez pas choisi.'
            : 'Le coffre est éteint sur cet appareil : rien n’est envoyé, donc rien n’est écrasé. Vous pouvez choisir la version à garder dès maintenant.'}
        </p>
      </Callout>
      <div className="flex flex-wrap items-center gap-2">
        <BusyButton
          ref={askKeep}
          size="sm"
          variant="secondary"
          busy={busy}
          aria-label={`Garder la version de cet appareil pour ${profile.childName}`}
          onClick={() => setConfirming(true)}
        >
          Garder la version de cet appareil
        </BusyButton>
        <BusyButton
          size="sm"
          variant="secondary"
          busy={busy}
          aria-label={`Reprendre la version du coffre pour ${profile.childName}`}
          onClick={async () => {
            setBusy(true);
            await onTakeVault();
            setBusy(false);
          }}
        >
          Reprendre la version du coffre
        </BusyButton>
      </div>
      {confirming ? (
        <Card tone="buoy" role="region" aria-label={`Garder la version de cet appareil pour ${profile.childName}`} className="space-y-3 p-4">
          <p id={keepQuestionId} className="text-[0.9rem] text-ink">
            Remplacer la version du coffre par celle de cet appareil ? Celle du coffre restera dans « Versions
            précédentes », visibles après votre confirmation parent. Ce qu’elle contient de plus récent n’est pas repris ici.
          </p>
          <div className="flex flex-wrap gap-2">
            <BusyButton variant="secondary" size="sm" onClick={() => setConfirming(false)} busy={busy} aria-describedby={keepQuestionId} autoFocus>
              Annuler
            </BusyButton>
            <BusyButton
              variant="quiet-danger"
              size="sm"
              busy={busy}
              onClick={async () => {
                setBusy(true);
                await onKeepThisDevice();
                setBusy(false);
                setConfirming(false);
              }}
            >
              Oui, garder celle de cet appareil
            </BusyButton>
          </div>
        </Card>
      ) : null}
    </div>
  );
}

function ProfileFiles({
  profiles,
  vault,
  vaultAvailable,
  serverState,
  vaultOn,
  safetyCopies,
  conflicts,
  blocked,
  scoped,
  note,
  onRevert,
  onKeepThisDevice,
  onTakeVault,
}: {
  profiles: ChildProfileSummary[];
  vault: VaultEntry[] | null | 'offline';
  /** Le coffre peut être lu (synchronisation activée, appareil associé) : `vault` vaut alors « pas encore lu » ou « illisible » au besoin. */
  vaultAvailable: boolean;
  /**
   * L'état de la synchronisation : tant qu'il n'est pas lu (`loading`) ou si le serveur ne répond pas (`unreachable`), on ne sait pas
   * si l'appareil est associé ni s'il y a une copie. « Pas de copie dans le coffre » affirmait le contraire de ce qu'on ignore.
   */
  serverState: 'loading' | 'unreachable' | 'ready';
  vaultOn: boolean;
  safetyCopies: Record<string, ArchiveSafetyCopy>;
  conflicts: ReadonlySet<string>;
  /** Profils dont l'envoi automatique est arrêté parce que le serveur refuse leur copie (coffre plein, refusé…). */
  blocked: ReadonlyMap<string, VaultBlockReason>;
  /** Sans droits parent : le coffre ne montre à cet appareil que les copies des enfants auxquels il est rattaché. */
  scoped: boolean;
  note: ReturnType<typeof useLiveMessage>;
  onRevert: (profile: ChildProfileSummary) => void;
  onKeepThisDevice: (profile: ChildProfileSummary) => Promise<void>;
  onTakeVault: (profile: ChildProfileSummary) => Promise<void>;
}) {
  const [downloading, setDownloading] = useState<string | null>(null);
  const downloadLock = useRef(false);
  const { capture, captureCompletion } = useBackupOperationGuard();
  if (profiles.length === 0) {
    return <p className="text-[0.9rem] text-ink-soft">Aucun profil d’enfant à sauvegarder sur cet appareil.</p>;
  }
  const download = async (profile: ChildProfileSummary) => {
    if (downloadLock.current) return;
    const onNote = (text: string, tone?: NoteTone) => note.say(text, tone, profile.id);
    const initial = snapshotProfileResult(profile.id, 'file');
    if ('failure' in initial) {
      onNote(
        initial.failure === 'too-big'
          ? `La progression ${de(profile.childName)} est trop grosse : un fichier de sauvegarde en accepte 6 Mo au plus. Rien n’a été téléchargé.`
          : `Rien n’a pu être sauvegardé pour ${profile.childName}.`,
        'trouble'
      );
      return;
    }
    const isCurrent = capture();
    const canComplete = captureCompletion();
    downloadLock.current = true;
    setDownloading(profile.id);
    onNote('Préparation de la sauvegarde et vérification des PDF du cartable…', 'neutral');
    try {
      const backup = await snapshotProfileArchive(profile.id, 'file');
      if (!isCurrent()) return;
      const count = backup.cartable.documents.length;
      onNote(`Fichier « ${downloadBackup(backup)} » téléchargé. Il contient la progression ${de(profile.childName)} et ${count} PDF du cartable. Rangez-le hors de cet appareil.`);
    } catch (failure) {
      // Un cartable illisible ou au-delà de ses limites : le message de l'archive le dit, et aucun fichier incomplet n'est téléchargé.
      if (isCurrent()) {
        onNote(
          errorMessage(failure, `Rien n’a pu être sauvegardé pour ${profile.childName}. Aucun fichier incomplet n’a été téléchargé.`),
          'trouble'
        );
      }
    } finally {
      downloadLock.current = false;
      if (canComplete()) setDownloading(null);
    }
  };
  return (
    <ul className="space-y-2">
      {profiles.map((profile) => {
        const name = displayName(profile);
        const inVault = Array.isArray(vault) ? vault.find((entry) => entry.profileId === profile.id) : undefined;
        const safety = safetyCopies[profile.id];
        return (
          <li key={profile.id} className="space-y-3 rounded-card border border-line/70 bg-raised px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="min-w-0 flex-1 basis-48">
                <span className="block text-[0.95rem] font-semibold text-ink">{name}</span>
                <span className="block text-[0.8rem] text-ink-soft">
                  {inVault && !inVault.damaged
                    ? `Dans le coffre : sauvegardé le ${longDateTime(inVault.savedAtUtc)}.`
                    : inVault?.damaged
                      ? 'La copie du coffre est illisible.'
                      : vaultAvailable && vault === null
                        ? 'Lecture du coffre…'
                        : vaultAvailable && vault === 'offline'
                          ? 'Le coffre n’a pas pu être lu : on ne sait pas s’il y a une copie.'
                          : serverState === 'loading'
                            ? 'Lecture du coffre…'
                            : serverState === 'unreachable'
                              ? 'Le serveur ne répond pas : on ne sait pas s’il y a une copie dans le coffre.'
                              : vaultOn
                            ? 'Pas encore dans le coffre.'
                            : scoped
                              ? 'Pas de copie visible par cet appareil dans le coffre.'
                              : 'Pas de copie dans le coffre.'}
                </span>
              </span>
              <Button
                size="sm"
                variant="secondary"
                icon={<Download />}
                disabled={!profile.childName || downloading !== null}
                aria-label={`Télécharger une sauvegarde ${profile.childName ? de(profile.childName) : ''}`.trim()}
                onClick={() => void download(profile)}
              >
                {downloading === profile.id ? 'Préparation du fichier…' : 'Télécharger une sauvegarde'}
              </Button>
            </div>
            {note.message?.target === profile.id && <LiveNote message={note.message} />}
            <CreationCounts id={profile.id}/>
            <BackupCapacity key={profile.id} id={profile.id} />
            {safety ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/50 pt-2.5">
                <span className="text-[0.82rem] text-ink-soft">
                  L’état d’avant la restauration est gardé (copie du {longDateTime(safety.savedAt)}).
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Undo2 />}
                  aria-label={`Revenir en arrière, à l’état d’avant la restauration ${de(profile.childName)}`}
                  onClick={() => onRevert(profile)}
                >
                  Revenir en arrière
                </Button>
              </div>
            ) : null}
            {vaultOn && blocked.has(profile.id) ? <VaultBlockedNotice name={name} reason={blocked.get(profile.id) as VaultBlockReason} /> : null}
            {conflicts.has(profile.id) && vaultAvailable ? (
              <ConflictNotice
                profile={profile}
                vaultOn={vaultOn}
                entry={inVault}
                onKeepThisDevice={() => onKeepThisDevice(profile)}
                onTakeVault={() => onTakeVault(profile)}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- 3. Le coffre de la famille ---------- */

/** Pourquoi le coffre ne peut pas être allumé ici (ou `null` : tout est prêt). */
function vaultBlocker(status: SyncStatus): string | null {
  if (!status.reachable) return 'Le serveur ne répond pas : impossible de savoir si le coffre est disponible.';
  if (!status.enabled) {
    return status.codeTooShort
      ? 'Le partage entre appareils est éteint sur ce serveur, car le code famille est trop court. Sans ce partage, le coffre ne marche pas. Demandez à la personne qui a installé Précepteur.'
      : 'Le partage entre appareils n’est pas activé sur ce serveur, et le coffre en a besoin. Rien n’est envoyé au coffre. Demandez à la personne qui a installé Précepteur.';
  }
  if (!status.paired) {
    return status.lost
      ? 'Cet appareil n’est plus relié à la famille. Un parent l’a peut-être révoqué, le code famille a peut-être changé, ou le navigateur a effacé ce lien. Reliez-le à nouveau.'
      : 'Cet appareil n’est pas encore relié à la famille.';
  }
  if (status.awaitingFirstKey) {
    return 'Cet appareil a été relié avant une mise à jour de sécurité. Ouvrez une fois l’Espace enfant ici : cela suffit souvent. Sinon, dans la section « Appareils de la famille », touchez « Ne plus relier cet appareil », puis saisissez le code famille.';
  }
  return null;
}

/** Le bilan d'un envoi vers le coffre : le message, et son ton (tout ce qui n'est pas parti est dit comme un échec, avec douceur). */
export function sendSummary(
  outcomes: Array<{ name: string; outcome: ProfileSendOutcome; retryAfterS?: number | null }>
): { text: string; tone: NoteTone } {
  const sent = outcomes.filter((o) => o.outcome === 'sent' || o.outcome === 'unchanged').map((o) => o.name);
  const stale = outcomes.filter((o) => o.outcome === 'stale').map((o) => o.name);
  if (stale.length > 0) {
    return {
      text: `Un autre appareil a sauvegardé une version plus récente ${listWithDe(stale)} : l’envoi est en pause ${stale.length > 1 ? 'pour ces profils' : 'pour ce profil'}. Choisissez la version à garder dans la liste des enfants, plus haut.`,
      tone: 'trouble',
    };
  }
  const trouble = (text: string) => ({ text, tone: 'trouble' as const });
  if (outcomes.some((o) => o.outcome === 'full')) return trouble('Le coffre compte déjà 12 profils : supprimez-en un dans « Sauvegardes dans le coffre », après la confirmation parent.');
  if (outcomes.some((o) => o.outcome === 'archive-unavailable')) {
    return trouble(
      'Rien n’a été envoyé pour ce profil. Un PDF du cartable est peut-être illisible, ou la sauvegarde est trop grosse : 25 Mo de PDF et 36 Mo en tout, au plus.'
    );
  }
  if (outcomes.some((o) => o.outcome === 'archive-required')) {
    return trouble(
      'Rien n’a été envoyé : Précepteur n’est pas à jour sur cet appareil. Rechargez la page pour le mettre à jour, puis recommencez. La copie déjà dans le coffre n’a pas changé.'
    );
  }
  if (outcomes.some((o) => o.outcome === 'too-big')) {
    return trouble(
      'Une sauvegarde est trop grosse pour le coffre. Il accepte 1 Mo de progression, 25 Mo de PDF et 36 Mo en tout. Téléchargez plutôt un fichier de sauvegarde, qui accepte 6 Mo de progression.'
    );
  }
  if (outcomes.some((o) => o.outcome === 'not-this-child')) {
    return trouble(
      'Cet appareil n’est pas relié à cet enfant. Dans la section « Appareils de la famille », choisissez de qui il reçoit les devoirs (le code famille est demandé), puis recommencez.'
    );
  }
  if (outcomes.some((o) => o.outcome === 'signed-out')) {
    return trouble('Le site demande de vous reconnecter : rien n’est parti. Rechargez la page, connectez-vous ; l’envoi reprendra ensuite.');
  }
  if (outcomes.some((o) => o.outcome === 'unpaired')) {
    return trouble('Cet appareil n’est plus relié à la famille : reliez-le à nouveau dans la section « Appareils de la famille ».');
  }
  if (outcomes.some((o) => o.outcome === 'rate-limited')) {
    const limited = outcomes.find((o) => o.outcome === 'rate-limited');
    return trouble(`Trop de demandes en peu de temps : rien n’est parti. ${waitText(limited?.retryAfterS)}`);
  }
  if (outcomes.some((o) => o.outcome === 'cancelled')) {
    return trouble('L’envoi s’est arrêté, car quelque chose a changé sur cet appareil. Vous pouvez recommencer.');
  }
  if (outcomes.some((o) => o.outcome === 'refused')) return trouble('Le serveur a refusé l’envoi. Vérifiez que cet appareil est relié à la famille (section « Appareils de la famille »).');
  if (outcomes.some((o) => o.outcome === 'offline')) return trouble('Le serveur ne répond pas : l’envoi sera repris plus tard.');
  return {
    text: sent.length > 0 ? `Copie à jour dans le coffre : ${sent.join(', ')}.` : 'Rien à envoyer pour le moment.',
    tone: sent.length > 0 ? 'ok' : 'neutral',
  };
}

function VaultSwitch({
  status,
  profiles,
  onSent,
  onNote,
}: {
  status: SyncStatus | null;
  profiles: ChildProfileSummary[];
  onSent: () => Promise<unknown>;
  onNote: (note: string, tone?: NoteTone) => void;
}) {
  const serverBackup = useFamilyStore((s) => s.serverBackup);
  const setServerBackup = useFamilyStore((s) => s.setServerBackup);
  const [busy, setBusy] = useState(false);
  const { capture, captureCompletion } = useBackupOperationGuard();
  const sending = useRef<AbortController | null>(null);
  useEffect(() => () => { sending.current?.abort(); }, []);

  if (status === null) return <p className="text-[0.9rem] text-ink-soft">Vérification du coffre…</p>;
  const blocker = vaultBlocker(status);
  const named = profiles.filter((p) => p.childName);

  const sendAll = async () => {
    if (sending.current) return;
    const isCurrent = capture();
    const canComplete = captureCompletion();
    const controller = new AbortController();
    sending.current = controller;
    setBusy(true);
    const outcomes: Array<{ name: string; outcome: ProfileSendOutcome; retryAfterS?: number | null }> = [];
    try {
      for (const profile of named) {
        if (!isCurrent()) break;
        const { outcome, retryAfterS } = await sendProfileToVaultWithDelay(profile.id, { force: true, isCurrent, signal: controller.signal });
        outcomes.push({ name: profile.childName, outcome, retryAfterS });
        // Un serveur qui ne répond pas ne se questionne pas une fois par enfant (jusqu'à 60 s chacun) : le bilan le dit dès le premier.
        if (outcome === 'offline') break;
      }
    } finally {
      if (sending.current === controller) sending.current = null;
      if (canComplete()) setBusy(false);
    }
    if (!isCurrent()) return;
    const summary = sendSummary(outcomes);
    onNote(summary.text, summary.tone);
    await onSent();
  };

  const change = (on: boolean) => {
    // Pendant l'envoi, l'interrupteur garde le focus mais ne répond plus (désactivé, il le rendait à la page).
    if (busy || (on && blocker)) return;
    setServerBackup(on);
    if (on) void sendAll();
    else onNote('L’envoi automatique est arrêté. Les copies déjà dans le coffre y restent : supprimez-les plus bas si vous le souhaitez.');
  };

  return (
    <div className="space-y-3">
      <Toggle
        checked={serverBackup}
        disabled={blocker !== null && !serverBackup}
        onChange={change}
        label="Garder une copie dans le coffre familial"
        description="Le travail de chaque enfant de cet appareil, avec les PDF de son cartable, est copié sur le serveur de votre famille, jamais ailleurs. La copie part toute seule, peu après ce que fait votre enfant. Pour un changement fait ici, elle part à la prochaine ouverture de l’Espace enfant, ou tout de suite avec « Sauvegarder maintenant dans le coffre »."
      />
      {blocker ? (
        <Callout tone={serverBackup ? 'care' : 'info'} title={serverBackup ? 'Le coffre ne peut pas envoyer pour le moment' : 'Coffre indisponible'}>
          <p>
            {blocker}
            {status.reachable && status.enabled ? (
              <>
                {' '}
                Voir la section <a href="#appareils" className="font-medium text-ink underline">Appareils de la famille</a>.
              </>
            ) : null}
          </p>
        </Callout>
      ) : serverBackup ? (
        <BusyButton
          variant="secondary"
          size="sm"
          icon={<HardDriveUpload />}
          disabled={named.length === 0}
          busy={busy}
          onClick={() => void sendAll()}
        >
          Sauvegarder maintenant dans le coffre
        </BusyButton>
      ) : null}
    </div>
  );
}

export function VaultRow({
  entry,
  canDelete,
  canUsePrevious,
  vaultOn,
  onRestore,
  onDelete,
}: {
  entry: VaultEntry;
  canDelete: boolean;
  canUsePrevious: boolean;
  /** Le coffre est allumé sur cet appareil : la suppression propose de l'éteindre. */
  vaultOn: boolean;
  onRestore: (entry: VaultEntry, version?: 1 | 2) => void;
  onDelete: (entry: VaultEntry, options: { turnOff: boolean }) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [turnOff, setTurnOff] = useState(true);
  const [busy, setBusy] = useState(false);
  const askDelete = useRef<HTMLButtonElement>(null);
  useRestoreFocus(confirming, askDelete);
  const deleteQuestionId = useId();
  const onDevice = useFamilyStore((s) => s.profiles.some((p) => p.id === entry.profileId));
  return (
    <li className="space-y-3 rounded-card border border-line/70 bg-raised p-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-48">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-ink [overflow-wrap:anywhere]">
            {entry.damaged ? 'Sauvegarde abîmée' : entry.childName}
            {entry.damaged ? <Chip tone="wax">Illisible</Chip> : null}
            {onDevice && !entry.damaged ? <Chip tone="kelp">Sur cet appareil</Chip> : null}
          </p>
          <p className="text-[0.8rem] text-ink-soft">
            {entry.damaged
              ? 'Cette sauvegarde est illisible et ne peut plus servir. Regardez d’abord s’il y a des versions précédentes : supprimer la sauvegarde les efface aussi.'
              : `Sauvegardé le ${longDateTime(entry.savedAtUtc)} depuis ${entry.deviceLabel} · ${sizeLabel(entry.bytes)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {entry.damaged ? null : (
            <Button size="sm" variant="secondary" aria-label={`Restaurer sur cet appareil la sauvegarde ${de(entry.childName)}`} onClick={() => onRestore(entry)}>
              Restaurer sur cet appareil
            </Button>
          )}
          {canDelete ? (
            <Button
              ref={askDelete}
              size="sm"
              variant="ghost"
              icon={<Trash2 />}
              aria-label={`Supprimer du coffre la sauvegarde ${entry.damaged ? 'abîmée' : de(entry.childName)}`}
              onClick={() => setConfirming(true)}
            >
              Supprimer du coffre
            </Button>
          ) : null}
        </div>
      </div>
      {canUsePrevious && entry.previous.length > 0 ? (
        <Disclosure summary="Versions précédentes" summaryLabel={`Versions précédentes ${de(entry.damaged ? 'ce profil' : entry.childName)}`}>
          <ul className="space-y-2">
            {entry.previous.map((older) => (
              <li key={older.version} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-ink-soft">
                  Version du {longDateTime(older.savedAtUtc)} · {sizeLabel(older.bytes)}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Restaurer cette version du ${longDateTime(older.savedAtUtc)} ${de(entry.damaged ? 'ce profil' : entry.childName)}`}
                  onClick={() => onRestore(entry, older.version)}
                >
                  Restaurer cette version
                </Button>
              </li>
            ))}
          </ul>
        </Disclosure>
      ) : null}
      {confirming ? (
        <Card
          tone="buoy"
          role="region"
          aria-label={`Supprimer du coffre la sauvegarde ${entry.damaged ? 'abîmée' : de(entry.childName)}`}
          className="space-y-3 p-4"
        >
          <p id={deleteQuestionId} className="text-[0.9rem] text-ink">
            Supprimer du coffre la sauvegarde {entry.damaged ? 'abîmée' : de(entry.childName)}, avec ses versions précédentes ? Cette
            action est définitive. Les données sur les appareils ne sont pas touchées.
          </p>
          {entry.damaged ? null : (
            <p className="text-[0.88rem] text-ink-soft">
              Si le coffre reste allumé sur un appareil de cet enfant, une nouvelle copie y sera envoyée.
            </p>
          )}
          {vaultOn && !entry.damaged ? (
            <CheckRow
              checked={turnOff}
              onChange={setTurnOff}
              label="Éteindre aussi le coffre sur cet appareil"
              description="Cet appareil n’y enverra plus de copie. Sur les autres appareils de la famille, éteignez le coffre dans leurs Réglages."
            />
          ) : null}
          <div className="flex flex-wrap gap-2">
            <BusyButton variant="secondary" size="sm" onClick={() => setConfirming(false)} busy={busy} aria-describedby={deleteQuestionId} autoFocus>
              Annuler
            </BusyButton>
            <BusyButton
              variant="quiet-danger"
              size="sm"
              icon={<Trash2 />}
              busy={busy}
              onClick={async () => {
                setBusy(true);
                await onDelete(entry, { turnOff: vaultOn && !entry.damaged && turnOff });
                setBusy(false);
                setConfirming(false);
              }}
            >
              Oui, supprimer
            </BusyButton>
          </div>
        </Card>
      ) : null}
    </li>
  );
}

function VaultList({
  entries,
  parentRights,
  attached,
  vaultOn,
  onRetry,
  onRestore,
  onDelete,
}: {
  entries: VaultEntry[] | null | 'offline';
  /** Droits parent ouverts sur ce navigateur : tout le coffre, ses versions précédentes et la suppression. */
  parentRights: boolean;
  /** Nombre d'enfants auxquels cet appareil est rattaché (sans droits parent, le coffre ne lui montre que leurs copies). */
  attached: number;
  vaultOn: boolean;
  onRetry: () => unknown;
  onRestore: (entry: VaultEntry, version?: 1 | 2) => void;
  onDelete: (entry: VaultEntry, options: { turnOff: boolean }) => Promise<void>;
}) {
  if (entries === null) return <p className="text-[0.9rem] text-ink-soft">Lecture du coffre…</p>;
  if (entries === 'offline') {
    return (
      <p className="flex flex-wrap items-center gap-2 text-[0.9rem] text-ink-soft">
        Le contenu du coffre n’a pas pu être lu.
        <RetryButton label="Réessayer : lire le contenu du coffre" onRetry={onRetry} />
      </p>
    );
  }
  if (entries.length === 0 && !parentRights) {
    return (
      <EmptyState>
        {attached === 0
          ? 'Cet appareil n’est relié à aucun enfant : le coffre ne lui montre rien. Dans la section « Appareils de la famille », choisissez de qui il reçoit les devoirs.'
          : 'Le coffre ne montre aucune copie des enfants de cet appareil. Les plus anciennes copies ne se voient qu’après votre confirmation parent.'}
      </EmptyState>
    );
  }
  if (entries.length === 0) return <EmptyState>Le coffre est vide : aucune copie n’y a encore été envoyée.</EmptyState>;
  return (
    <ul className="space-y-2.5">
      {entries.map((entry) => (
        <VaultRow
          key={entry.profileId}
          entry={entry}
          canDelete={parentRights}
          canUsePrevious={parentRights}
          vaultOn={vaultOn}
          onRestore={onRestore}
          onDelete={onDelete}
        />
      ))}
    </ul>
  );
}

/** Une carte de restauration par sauvegarde choisie : sans clé, choisir un deuxième fichier gardait le message et l'erreur du premier. */
function restoreKey(pending: PendingRestore): string {
  return `${pending.source}:${profileFromBackup(pending.backup).profile.id}:${pending.backup.createdAt}`;
}

/* ---------- La section ---------- */

export function BackupSection() {
  const { status, refresh: refreshStatus } = useSyncStatus();
  // La confirmation parent ne se demande que si on l'ouvre ; une fois là, le coffre est relu (il montre alors tout).
  const [confirmingParent, setConfirmingParent] = useState(false);
  const parentRights = Boolean(status?.parentRights);
  const allProfiles = useChildProfiles();
  const profiles = useMemo(() => allProfiles.filter((p) => !p.demo), [allProfiles]);
  const serverBackup = useFamilyStore((s) => s.serverBackup);
  const setServerBackup = useFamilyStore((s) => s.setServerBackup);
  const vaultAvailable = Boolean(status?.enabled && status.paired && !status.awaitingFirstKey);
  const { entries, refresh } = useVaultList(vaultAvailable);
  // Droits parent ouverts (ou refermés) : le coffre ne montre plus la même chose, il est relu.
  const seenParentRights = useRef(parentRights);
  useEffect(() => {
    if (seenParentRights.current === parentRights) return;
    seenParentRights.current = parentRights;
    if (parentRights) setConfirmingParent(false);
    if (vaultAvailable) void refresh();
  }, [parentRights, vaultAvailable, refresh]);
  const note = useLiveMessage();
  const [pending, setPending] = useState<PendingRestore | null>(null);
  // « Annuler » ferme la carte de restauration : le focus revient au bouton qui l'a ouverte (« Restaurer… », « Revenir en arrière »,
  // « Reprendre la version du coffre »), pas au titre de la section, loin de là.
  const restoreOpener = useRef<HTMLElement | null>(null);
  useRestoreFocus(pending !== null, restoreOpener);
  const showPending = (next: PendingRestore) => {
    if (pending === null) {
      const active = document.activeElement;
      restoreOpener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    }
    setPending(next);
  };
  // Une lecture commencée ici ne sert plus si la page se ferme ou si l'enfant suivi change : les copies de sécurité sont alors relues.
  const { capture } = useBackupOperationGuard(() => { setVersion((n) => n + 1); });
  const overwriting = useRef<AbortController | null>(null);
  useEffect(() => () => { overwriting.current?.abort(); }, []);
  // Les copies de sécurité et les conflits vivent dans le stockage de l'appareil : on les relit après chaque action.
  const [version, setVersion] = useState(0);
  const refreshLocal = () => setVersion((n) => n + 1);

  const profileIds = profiles.map((p) => p.id).join(',');
  const [safetyCopies, setSafetyCopies] = useState<Record<string, ArchiveSafetyCopy>>({});
  const [safetyLoading, setSafetyLoading] = useState(false);
  const [safetyError, setSafetyError] = useState(false);
  useEffect(() => {
    let alive = true;
    const isCurrent = capture();
    setSafetyLoading(true);
    // L'erreur reste affichée pendant la relecture : son bouton « Relire » garde le focus (voir plus bas), le résultat la retire ou la redit.
    void Promise.allSettled(profiles.map(async (profile) => [profile.id, await readArchiveSafetyCopy(profile.id)] as const)).then((results) => {
      if (!alive || !isCurrent()) return;
      setSafetyCopies(Object.fromEntries(results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])));
      setSafetyError(results.some((result) => result.status === 'rejected'));
      setSafetyLoading(false);
    });
    return () => { alive = false; };
  }, [profileIds, version, capture]);
  const conflicts = new Set(profiles.filter((p) => readVaultRecord(p.id)?.conflict).map((p) => p.id));
  // Le serveur refuse la copie de ces profils et réessayer n'y changerait rien : l'envoi automatique s'est arrêté pour leur contenu actuel.
  const blocked = new Map<string, VaultBlockReason>();
  for (const profile of profiles) {
    const block = readVaultRecord(profile.id)?.blocked;
    if (block) blocked.set(profile.id, block.reason);
  }

  // Plus rien dans le coffre pour un profil : il n'y a plus de version plus récente avec laquelle être en conflit.
  useEffect(() => {
    if (!Array.isArray(entries)) return;
    let changed = false;
    for (const profile of profiles) {
      if (readVaultRecord(profile.id)?.conflict && !entries.some((e) => e.profileId === profile.id && !e.damaged)) {
        clearVaultConflict(profile.id);
        changed = true;
      }
    }
    if (changed) refreshLocal();
  }, [entries, profileIds]);

  const restoreFromVault = async (entry: VaultEntry, previousVersion?: 1 | 2) => {
    const isCurrent = capture();
    note.clear();
    const found = await fetchVaultBackup(entry.profileId, previousVersion);
    if (!isCurrent()) return;
    if (!found.ok) {
      note.say(
        found.reason === 'not-found'
          ? 'Cette sauvegarde n’est plus dans le coffre. Choisissez-en une autre, ou faites-en une nouvelle.'
          : found.reason === 'rate-limited'
            ? `Trop de demandes en peu de temps. ${waitText(found.retryAfterS)} Rien n’a été modifié.`
            : found.reason === 'signed-out'
              ? SITE_SIGN_IN_TEXT
            : 'La sauvegarde du coffre n’a pas pu être lue ou vérifiée. Rien n’a été modifié.',
        'trouble'
      );
      return;
    }
    // La version courante du coffre : celle que le serveur vient de donner ; pour une précédente, la date de la courante.
    const savedAtUtc = previousVersion ? entry.savedAtUtc : (found.entry?.savedAtUtc ?? entry.savedAtUtc);
    showPending({ backup: found.backup, source: 'vault', vault: { savedAtUtc, current: !previousVersion } });
  };

  const deleteFromVault = async (entry: VaultEntry, options: { turnOff: boolean }) => {
    const ok = await deleteVaultBackup(entry.profileId);
    if (ok) {
      // La copie n'existe plus : le mémo local ne doit pas faire croire qu'elle est à jour.
      forgetVaultRecord(entry.profileId);
      if (options.turnOff) setServerBackup(false);
    }
    if (ok) {
      note.say(
        `La sauvegarde ${entry.damaged ? 'abîmée' : de(entry.childName)} a été supprimée du coffre.${options.turnOff ? ' Le coffre est éteint sur cet appareil.' : ''}`
      );
    } else {
      note.say('Rien n’a été supprimé : le serveur ne répond pas, ou votre confirmation parent a expiré. Réessayez.', 'trouble');
      void refreshStatus();
    }
    refreshLocal();
    await refresh();
  };

  const keepThisDevice = async (profile: ChildProfileSummary) => {
    if (overwriting.current) return;
    const isCurrent = capture();
    const controller = new AbortController();
    overwriting.current = controller;
    let sent: { outcome: ProfileSendOutcome; retryAfterS: number | null };
    try {
      sent = await sendProfileToVaultWithDelay(profile.id, { force: true, overwrite: true, isCurrent, signal: controller.signal });
    } finally {
      if (overwriting.current === controller) overwriting.current = null;
    }
    if (!isCurrent()) return;
    const { outcome, retryAfterS } = sent;
    refreshLocal();
    if (outcome === 'sent' || outcome === 'unchanged') {
      note.say(
        `La version de cet appareil est maintenant celle du coffre pour ${profile.childName}. ${
          serverBackup ? 'L’envoi automatique reprend.' : 'L’envoi automatique reprendra quand le coffre sera allumé.'
        }`
      );
    } else {
      // Les mêmes mots que le bilan d'un envoi, sauf deux : un conflit en attente n'est PAS repris tout seul (« sera repris plus tard »
      // était faux), et « rien à envoyer » ne dit rien d'un profil qui ne peut pas être mis dans une sauvegarde.
      const text =
        outcome === 'offline'
          ? 'Le serveur ne répond pas : réessayez dans un moment.'
          : outcome === 'nothing'
            ? `Les données ${de(profile.childName)} ne peuvent pas être mises dans une sauvegarde.`
            : sendSummary([{ name: profile.childName, outcome, retryAfterS }]).text;
      note.say(`${text} Rien n’a été remplacé.`, 'trouble');
    }
    await refresh();
  };

  const takeVaultVersion = async (profile: ChildProfileSummary) => {
    const isCurrent = capture();
    const entry = Array.isArray(entries) ? entries.find((e) => e.profileId === profile.id && !e.damaged) : undefined;
    if (entry) {
      await restoreFromVault(entry);
      return;
    }
    // Liste du coffre pas encore lue : on demande directement la version courante.
    const found = await fetchVaultBackup(profile.id);
    if (!isCurrent()) return;
    if (!found.ok) {
      note.say(found.reason === 'signed-out' ? SITE_SIGN_IN_TEXT : 'Le coffre ne répond pas, ou n’a plus cette sauvegarde. Rien n’a été modifié.', 'trouble');
      return;
    }
    showPending({ backup: found.backup, source: 'vault', vault: { savedAtUtc: found.entry?.savedAtUtc ?? new Date().toISOString(), current: true } });
  };

  const revert = async (profile: ChildProfileSummary) => {
    const isCurrent = capture();
    try {
      const copy = await readArchiveSafetyCopy(profile.id);
      if (!isCurrent()) return;
      if (!copy) {
        note.say('Cette copie de sécurité n’est plus là.', 'trouble');
        refreshLocal();
        return;
      }
      note.clear();
      showPending({ backup: copy.backup, source: 'safety' });
    } catch (failure) {
      if (isCurrent()) {
        note.say(errorMessage(failure, 'La copie de sécurité n’a pas pu être lue. Réessayez dans un instant.'), 'trouble');
      }
    }
  };

  const restored = (profileId: string) => {
    // Restaurer (ou revenir en arrière) suit l'enfant concerné, comme « Suivre ce profil » : ce n'est pas choisir qui travaille.
    // Sans cela, l'enfant qui reprend l'appareil arrivait directement dans le profil restauré, celui d'un autre.
    forgetSessionChoice();
    const name = pending ? profileFromBackup(pending.backup).childName : undefined;
    const reverted = pending?.source === 'safety';
    setPending(null);
    const text = reverted
      ? name
        ? `Le profil ${de(name)} est revenu à l’état d’avant la restauration.`
        : 'Le profil est revenu en arrière.'
      : name
        ? `Le profil ${de(name)} est restauré sur cet appareil et suivi en ce moment.`
        : 'Le profil est restauré sur cet appareil.';
    if (sectionMounted.current) {
      note.say(text);
      // Si la page est remontée juste après (l'enfant suivi vient de changer), la nouvelle instance redit le message à son montage.
      noteAfterRemount = { profileId, text };
      window.setTimeout(() => {
        if (noteAfterRemount?.text === text) noteAfterRemount = null;
      }, REMOUNT_NOTE_MS);
      refreshLocal();
      void refresh();
    } else {
      // Cette instance a déjà été remplacée : c'est la nouvelle page qui le dit.
      carryRestoredNote(profileId, text);
    }
  };

  // Montage : le message d'une restauration qui vient de changer l'enfant suivi (voir `noteAfterRemount`).
  const sectionMounted = useRef(false);
  useEffect(() => {
    sectionMounted.current = true;
    const deliver = (profileId: string, text: string) => {
      if (profileId === useFamilyStore.getState().activeProfileId) note.say(text);
    };
    const carried = noteAfterRemount;
    noteAfterRemount = null;
    if (carried) deliver(carried.profileId, carried.text);
    mountedSections.add(deliver);
    return () => {
      sectionMounted.current = false;
      mountedSections.delete(deliver);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `note.say` est stable.
  }, []);

  return (
    <Section
      id="sauvegarde"
      title="Sauvegarde"
      lead="Le travail de chaque enfant est gardé par le navigateur de cet appareil. Il peut être perdu si on vide ce navigateur, ou si l’appareil est perdu ou cassé. Le plus simple : une fois par mois, touchez « Télécharger une sauvegarde », puis rangez le fichier ailleurs que sur cet appareil."
    >
      <div className="space-y-6">
        <StorageProtection onNote={note.say} />
        <ProjectDeletionStatus />
        <CartableStorageStatus />
        <p className="rounded-xl border-2 border-cap bg-cap-soft p-3 text-sm">
          Les anciennes sauvegardes n’ont pas les PDF du cartable : refaites-en une depuis l’appareil où ces PDF sont encore.
        </p>
        <p className="rounded-xl border-2 border-cap bg-cap-soft p-3 text-sm">
          <strong className="mb-1 block">À copier à part : les projets du Studio et de l’Atelier Codex</strong>
          Ces projets restent sur cet appareil et ne sont pas dans la sauvegarde. Pour les garder, ouvrez « Mes projets » dans l’Espace enfant,
          puis choisissez « Télécharger mes créations ». Rangez ce fichier ailleurs que sur cet appareil, sans le partager.
          {' '}Pour reprendre un programme de l’Atelier Codex sur un autre appareil, ouvrez-le et choisissez « Garder une copie .txt ». Là-bas, touchez « Ouvrir un fichier dans un nouveau projet ».
          L’île de Piko et les anciennes cartes postales sont déjà dans la sauvegarde.
        </p>

        <div className="space-y-2.5">
          <Subhead>Un fichier de sauvegarde par enfant</Subhead>
          <p className="text-[0.88rem] text-ink-soft">
            Le fichier s’enregistre sur cet appareil : rien n’est envoyé en ligne. Rangez-le ensuite ailleurs : sur une clé USB ou un
            autre ordinateur, par exemple. Il contient la progression, le journal, les réglages et les PDF du cartable, mais jamais le
            code parent. Si le cartable contient trop de PDF (plus de 25 Mo), la sauvegarde ne se fait pas : retirez-en quelques-uns.
          </p>
          {safetyLoading ? <p className="text-sm text-ink-soft">Lecture des copies de sécurité…</p> : null}
          {safetyError ? (
            <div role="alert" className="space-y-2 text-sm">
              <p>Une copie de sécurité n’a pas pu être lue. Elle est peut-être toujours là : essayez de la relire.</p>
              {/* Pendant la relecture, le bouton reste là (grisé, `aria-disabled`) : le focus ne retombe pas sur la section. */}
              <BusyButton size="sm" variant="secondary" busy={safetyLoading} onClick={refreshLocal}>
                Relire les copies de sécurité
              </BusyButton>
            </div>
          ) : null}
          <ProfileFiles
            profiles={profiles}
            vault={entries}
            vaultAvailable={vaultAvailable}
            serverState={status === null ? 'loading' : status.reachable ? 'ready' : 'unreachable'}
            vaultOn={serverBackup}
            safetyCopies={safetyCopies}
            conflicts={conflicts}
            blocked={blocked}
            scoped={Boolean(status?.paired && !status.parentRights)}
            note={note}
            onRevert={(profile) => { void revert(profile); }}
            onKeepThisDevice={keepThisDevice}
            onTakeVault={takeVaultVersion}
          />
          {pending?.source === 'safety' ? (
            <RestoreCard key={restoreKey(pending)} backup={pending.backup} source="safety" onRestored={restored} onCancel={() => setPending(null)} />
          ) : null}
        </div>

        <div className="space-y-2.5">
          <Subhead>Restaurer une sauvegarde</Subhead>
          <BackupFileInput
            label="Fichier de sauvegarde"
            hint="Un fichier « Sauvegarde … .json » téléchargé plus tôt. Si cet enfant est déjà sur cet appareil, son travail actuel sera remplacé par celui du fichier. Précepteur vous demande d’abord de confirmer, et garde l’état d’avant pour revenir en arrière."
            onBackup={(backup) => {
              note.clear();
              showPending({ backup, source: 'file' });
            }}
          />
          {pending?.source === 'file' ? (
            <RestoreCard key={restoreKey(pending)} backup={pending.backup} source="file" onRestored={restored} onCancel={() => setPending(null)} />
          ) : null}
        </div>

        <p>Une sauvegarde peut contenir des réponses et des documents personnels. Gardez-la dans un endroit privé.</p>
      </div>
      {!note.message?.target && <LiveNote message={note.message} />}
    </Section>
  );
}
