'use client';

import { Link2, Link2Off, Save, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useChildProfiles } from '@/stores/profiles';
import {
  DEFAULT_SYNC_CHILD_KEY,
  receivingKeys,
  resolveSyncChildKey,
  sameKeys,
  setProfileSyncRecipient,
  syncLinkOf,
} from '@/stores/syncRecipients';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { Button, Chip } from '@/ui/kit';
import { useRestoreFocus } from '@/ui/lib/focusSafety';
import { NO_PASSWORD_MANAGER } from '@/ui/lib/codeField';
import { formatClock } from '@/ui/lib/heure';
import {
  addSyncFamilyMember,
  clearSyncFamily,
  fetchSyncDevices,
  pairDevice,
  revokeSyncDevice,
  setDeviceChildKeys,
  SYNC_CODE_MIN_LENGTH,
  unpairDevice,
  useSyncFamily,
  useSyncStatus,
  type SyncDeviceSummary,
  type SyncFamilyMember,
  type SyncStatus,
} from '@/ui/sync/client';
import { ParentRightsGate } from '@/ui/sync/ParentRightsGate';
import {
  ADD_ERRORS,
  associationUnconfirmedText,
  CODE_ERRORS,
  guardedErrorText,
  LOST_ASSOCIATION_TEXT,
  pairErrorText,
  revokeErrorText,
} from '@/ui/sync/messages';
import {
  currentRecipientValue,
  recipientOptions,
  RECIPIENT_NEW,
  RECIPIENT_NONE,
  RECIPIENT_TO_CHOOSE,
  suggestedRecipientValue,
} from '@/ui/sync/recipients';
import { BusyButton, Callout, Disclosure, LiveNote, Section, Subhead, useLiveMessage, type NoteTone } from '../blocks';
import { RetryButton } from '../RetryButton';
import { SelectField, TextField } from '../fields';
import { plural } from '../format';
import { withFirstOrdinal } from '@/ui/text';
import { SharedStateNotice } from '@/ui/sync/SharedStateNotice';
import { UnreadableHomeworkNotice } from '@/ui/sync/UnreadableHomeworkNotice';
import { FamilyCodeRecovery } from './FamilyCodeRecovery';

/** « 1 devoir et 2 prénoms » : les accords se font, jamais « devoir(s) ». */
export function removedSummary(removed: { removedHomework: number; removedMembers: number; removedAgentDrafts?: number }): string {
  const homework = `${removed.removedHomework} ${plural(removed.removedHomework, 'devoir', 'devoirs')}`;
  const names = `${removed.removedMembers} ${plural(removed.removedMembers, 'prénom', 'prénoms')}`;
  // Le serveur qui héberge l'assistant dit aussi combien de ses contenus il a effacés, et il révoque ses connexions.
  const agent = typeof removed.removedAgentDrafts === 'number' ? removed.removedAgentDrafts : null;
  const counts =
    agent === null
      ? `${homework} et ${names}`
      : `${homework}, ${agent} ${plural(agent, 'contenu', 'contenus')} de Claude et ${names}`;
  const assistant = agent === null ? '' : ' Claude n’est plus relié à Précepteur : reliez-le de nouveau si besoin.';
  return `Effacés du serveur : ${counts}. Le travail partagé de vos enfants n’y est plus non plus. Ce qui est déjà sur un appareil y reste.${assistant} Les parents invités auront besoin d’une nouvelle invitation. Sur chaque appareil, il faudra choisir de nouveau de qui il reçoit les devoirs.`;
}

function shortDate(iso: string, withTime = false): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  if (withTime) return `${withFirstOrdinal(date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }), date)}, ${formatClock(date)}`;
  return withFirstOrdinal(date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }), date);
}

/** « Léa, Noah », d'après la liste famille ; `default` sans prénom reste « sans prénom ». */
function recipientNames(keys: readonly string[], members: SyncFamilyMember[] | null | 'offline'): string {
  // Liste famille pas encore lue (ou illisible) : on ne sait pas si le prénom existe, on ne le dit pas « effacé ».
  if (!Array.isArray(members)) return 'un ou plusieurs enfants (leurs prénoms n’ont pas pu être lus)';
  const list = members;
  return keys
    .map((key) => list.find((m) => m.key === key)?.name ?? (key === DEFAULT_SYNC_CHILD_KEY ? 'sans prénom' : 'un enfant retiré de la liste'))
    .join(', ');
}

/**
 * « Cet appareil reçoit les devoirs de : <prénom> », pour chaque profil d’enfant de l’appareil.
 * Le choix est un prénom de la liste famille du serveur (la même clé sur tous les appareils de
 * l’enfant), ou un nouveau prénom ajouté à cette liste. La proposition d’office est le prénom du
 * profil ; rien n’est enregistré sans le bouton.
 *
 * Le serveur ne laisse passer vers un appareil que les devoirs des prénoms confirmés ici. Confirmer
 * demande le code famille (celui de l’association, s’il vient d’être saisi), ou la confirmation
 * parent de ce navigateur : un enfant ne peut pas s’abonner seul aux devoirs d’un frère ou d’une
 * sœur, même sur un appareil dont les parents se servent aussi.
 */
function DeviceRecipients({
  members,
  status,
  code,
  onCodeUsed,
  justPaired,
  onRetry,
  onSaved,
}: {
  members: SyncFamilyMember[] | null | 'offline';
  status: SyncStatus;
  /** Code famille saisi pendant cette visite (jamais enregistré), ou `null`. */
  code: string | null;
  onCodeUsed: (code: string) => void;
  justPaired: boolean;
  onRetry: () => Promise<unknown>;
  onSaved: (note: string, tone?: NoteTone) => void;
}) {
  const profiles = useChildProfiles().filter((p) => !p.demo);
  const entries = useFamilyStore((s) => s.profiles);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [typedCode, setTypedCode] = useState('');
  const [busy, setBusy] = useState(false);
  const error = useLiveMessage();

  if (members === null) return <p className="text-[0.9rem] text-ink-soft">Chargement de la liste de la famille…</p>;
  if (members === 'offline') {
    return (
      <Callout tone="care" title="La liste de la famille n’a pas pu être lue">
        <p>Rien ne change pour l’instant : cet appareil reçoit toujours les devoirs des mêmes enfants.</p>
        <p className="pt-1">
          <RetryButton variant="secondary" label="Réessayer : lire la liste de la famille" onRetry={onRetry} />
        </p>
      </Callout>
    );
  }
  if (status.awaitingFirstKey) {
    // Le serveur ne laisse pas confirmer les destinataires d'un appareil dont l'ancienne association n'est pas encore échangée, même avec le
    // code : le formulaire ne pouvait que répondre « Saisissez le code famille » sans champ où le saisir.
    return (
      <Callout tone="care" title="À relier de nouveau pour recevoir des devoirs">
        <p>
          Cet appareil a été relié avant une mise à jour de sécurité. Ouvrez une fois l’Espace enfant ici : cela suffit souvent.
          Sinon, touchez « Ne plus relier cet appareil », puis saisissez le code famille.
        </p>
      </Callout>
    );
  }
  if (profiles.length === 0) {
    return (
      <p className="text-[0.9rem] text-ink-soft">
        Aucun profil d’enfant sur cet appareil : il n’a donc aucun devoir à recevoir. Avec votre accès parent confirmé, il peut en envoyer.
      </p>
    );
  }

  const rows = profiles.map((profile) => {
    const link = syncLinkOf(entries, profile.id);
    const receiving = link ? resolveSyncChildKey(link, profile.childName, members) : null;
    const current = currentRecipientValue(link?.chosen, receiving);
    const suggested = suggestedRecipientValue({ childName: profile.childName, current, members });
    return {
      id: profile.id,
      name: profile.childName,
      chosen: link?.chosen,
      current,
      value: drafts[profile.id] ?? suggested,
      options: recipientOptions({ childName: profile.childName, current, members }),
    };
  });
  const changed = rows.filter((row) => row.value !== row.current && row.value !== RECIPIENT_TO_CHOOSE);
  // Ce que le serveur laisse recevoir à l'appareil doit suivre ses profils. Sans droits parent (confirmation de ce navigateur), le code
  // famille est demandé pour le changer.
  const needsCode = !status.parentRights;
  const wanted = receivingKeys(rows.map((row) => row.current));
  const missing = wanted.some((key) => !status.childKeys.includes(key));
  // Un appareil associé autrefois comme appareil d'un parent reçoit encore tous les enfants : enregistrer le ramène à ses profils.
  const extra = status.childKeys.some((key) => !wanted.includes(key));
  const bindingStale = !sameKeys(wanted, status.childKeys);
  const askCode = needsCode && code === null;

  const save = async () => {
    error.clear();
    const confirmCode = needsCode ? (code ?? typedCode.trim()) : undefined;
    if (needsCode && !confirmCode) {
      error.say(CODE_ERRORS['code-required'], 'trouble');
      return;
    }
    setBusy(true);
    // Valeur finale de chaque profil : une clé, « aucun », ou rien à décider.
    const finals = new Map<string, string>();
    for (const row of rows) {
      const value = row.value === RECIPIENT_TO_CHOOSE ? row.current : row.value;
      if (value !== RECIPIENT_NEW) {
        finals.set(row.id, value);
        continue;
      }
      // Le profil recevait seul les devoirs « default » : son prénom reprend cette clé si elle est libre.
      const result = await addSyncFamilyMember(row.name, row.current === DEFAULT_SYNC_CHILD_KEY, confirmCode);
      if (!result.ok) {
        error.say(guardedErrorText(ADD_ERRORS, result), 'trouble');
        setBusy(false);
        await onRetry();
        return;
      }
      finals.set(row.id, result.member.key);
    }
    const bound = await setDeviceChildKeys(receivingKeys([...finals.values()]), confirmCode);
    if (!bound.ok) {
      // Une confirmation parent expirée entre-temps : la relecture de l'état fait réapparaître le champ du code famille.
      error.say(guardedErrorText(CODE_ERRORS, bound), 'trouble');
      setBusy(false);
      await onRetry();
      return;
    }
    if (confirmCode) onCodeUsed(confirmCode);
    // Le serveur a confirmé : chaque profil retient son destinataire (il ne dépend plus de la liste).
    for (const row of rows) {
      const value = finals.get(row.id);
      if (value === undefined || value === RECIPIENT_TO_CHOOSE) continue;
      const key = value === RECIPIENT_NONE ? null : value;
      if (row.chosen !== key) setProfileSyncRecipient(row.id, key);
    }
    setDrafts({});
    setTypedCode('');
    await onRetry();
    setBusy(false);
    onSaved(
      changed.length === 0
        ? 'Le serveur sait maintenant quels devoirs cet appareil reçoit.'
        : changed.length === 1
          ? 'Destinataire enregistré pour cet appareil.'
          : 'Destinataires enregistrés pour cet appareil.'
    );
  };

  return (
    <div className="space-y-3">
      <Subhead>Cet appareil reçoit les devoirs de :</Subhead>
      <p className="text-[0.88rem] text-ink-soft">
        Un même enfant peut recevoir ses devoirs sur plusieurs appareils : choisissez le même prénom sur chacun. Un profil
        sans prénom choisi ne reçoit rien, pas même les devoirs d’un frère ou d’une sœur.
      </p>
      {justPaired && (changed.length > 0 || bindingStale) ? (
        <Callout title="Dernière étape">
          <p>Vérifiez qui reçoit les devoirs sur cet appareil, puis enregistrez.</p>
        </Callout>
      ) : bindingStale && changed.length === 0 ? (
        <Callout tone="care" title="À confirmer">
          {missing ? <p>Ces devoirs n’arrivent pas encore sur cet appareil. Enregistrez pour confirmer.</p> : null}
          {extra ? (
            <p>
              Cet appareil reçoit encore les devoirs d’enfants qui n’y ont pas de profil. Enregistrez pour qu’il ne reçoive plus que
              ceux des enfants ci-dessous.
            </p>
          ) : null}
        </Callout>
      ) : null}
      <ul className="space-y-2.5">
        {rows.map((row) => {
          const name = row.name || 'Nouveau profil';
          const isChanged = row.value !== row.current && row.value !== RECIPIENT_TO_CHOOSE;
          const hint = isChanged
            ? row.value === RECIPIENT_NEW
              ? `À enregistrer : « ${row.name.trim()} » sera ajouté à la liste de la famille.`
              : 'À enregistrer.'
            : row.current === RECIPIENT_TO_CHOOSE
              ? 'Ne reçoit aucun devoir tant que vous n’avez pas choisi un prénom.'
              : row.current === DEFAULT_SYNC_CHILD_KEY && !members.some((m) => m.key === row.current)
                ? 'Reçoit les devoirs envoyés sans prénom.'
                : undefined;
          return (
            <li key={row.id}>
              <SelectField
                label={`${name} reçoit les devoirs de`}
                hint={hint}
                value={row.value}
                disabled={busy}
                onChange={(event) => setDrafts((d) => ({ ...d, [row.id]: event.target.value }))}
                className="max-w-md"
              >
                {row.options.map((option) => (
                  <option key={option.value} value={option.value} disabled={option.disabled}>
                    {option.label}
                  </option>
                ))}
              </SelectField>
            </li>
          );
        })}
      </ul>
      {askCode && (changed.length > 0 || bindingStale) ? (
        <TextField
          label="Code famille"
          hint="Il prouve que ce changement vient de la famille. Il n’est pas enregistré sur l’appareil."
          type="password"
          {...NO_PASSWORD_MANAGER}
          value={typedCode}
          disabled={busy}
          onChange={(e) => {
            setTypedCode(e.target.value);
            error.clear();
          }}
          className="max-w-sm"
        />
      ) : null}
      {/* Un second refus au même texte (« Saisissez le code famille ») est recréé : il est ré-annoncé. */}
      {error.message ? (
        <p key={error.message.n} role="alert" className="text-[0.85rem] font-medium text-hint">
          {error.message.text}
        </p>
      ) : null}
      <BusyButton variant="primary" icon={<Save />} disabled={changed.length === 0 && !bindingStale} busy={busy} onClick={save}>
        {busy ? 'Enregistrement…' : 'Enregistrer les destinataires'}
      </BusyButton>
    </div>
  );
}

/**
 * Appareils associés (avec les droits parent) : enfants reçus, dernière visite, et révocation. Un
 * appareil révoqué ne reçoit plus rien et doit être réassocié avec le code famille.
 */
/** Un appareil de la liste : « Révoquer » ouvre une question dont « Annuler » (ou un refus du serveur) rend le focus au bouton. */
function DeviceRow({
  device,
  name,
  members,
  confirming,
  busy,
  onAsk,
  onCancel,
  onRevoke,
}: {
  device: SyncDeviceSummary;
  /** Le nom des boutons : le libellé de l'appareil, complété de sa date d'association quand deux appareils portent le même. */
  name: string;
  members: SyncFamilyMember[] | null | 'offline';
  confirming: boolean;
  busy: boolean;
  onAsk: () => void;
  onCancel: () => void;
  onRevoke: () => void;
}) {
  const askRevoke = useRef<HTMLButtonElement>(null);
  useRestoreFocus(confirming, askRevoke);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-line/70 bg-raised px-3.5 py-2.5">
      <span className="min-w-0 flex-1 basis-48">
        <span className="flex flex-wrap items-center gap-2 text-[0.92rem] font-semibold text-ink">
          {device.label}
          {device.account ? <Chip tone="lilac">Compte d’un parent</Chip> : null}
          {device.current ? <Chip tone="kelp">Cet appareil</Chip> : null}
        </span>
        <span className="block text-[0.8rem] text-ink-soft">
          {device.formerParent
            ? 'Ancien appareil d’un parent : il reçoit les devoirs de tous les enfants, tant que vous n’avez pas choisi lesquels dans ses Réglages.'
            : device.childKeys.length > 0
              ? `Reçoit les devoirs de : ${recipientNames(device.childKeys, members)}.`
              : 'Ne reçoit encore aucun devoir.'}
          {device.legacy ? ' Relié avant la mise à jour de sécurité.' : ''}
        </span>
        <span className="block text-[0.78rem] text-ink-faint">
          Relié le {shortDate(device.pairedAtUtc)} · vu le {shortDate(device.lastSeenAtUtc, true)}
        </span>
      </span>
      {device.current ? null : confirming ? (
        <span className="flex flex-wrap items-center gap-2">
          <BusyButton
            size="sm"
            variant="quiet-danger"
            icon={<ShieldOff />}
            busy={busy}
            aria-label={`Oui, révoquer ${name}`}
            onClick={onRevoke}
          >
            Oui, révoquer
          </BusyButton>
          {/* La question remplace « Révoquer » : le focus va sur le choix sans risque, pas sur la page. */}
          <Button size="sm" variant="ghost" aria-label={`Annuler la révocation de ${name}`} onClick={onCancel} autoFocus>
            Annuler
          </Button>
        </span>
      ) : (
        // Une ligne par appareil : le nom dit lequel (le texte visible en est le début).
        <BusyButton
          ref={askRevoke}
          size="sm"
          variant="quiet-danger"
          icon={<ShieldOff />}
          busy={busy}
          aria-label={`Révoquer ${name}`}
          onClick={onAsk}
        >
          Révoquer
        </BusyButton>
      )}
    </li>
  );
}

function DevicesList({
  members,
  onNote,
}: {
  members: SyncFamilyMember[] | null | 'offline';
  onNote: (note: string, tone?: NoteTone) => void;
}) {
  const [devices, setDevices] = useState<SyncDeviceSummary[] | null | 'offline'>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const next = await fetchSyncDevices();
    setDevices(next ?? 'offline');
  }, []);

  useEffect(() => {
    let alive = true;
    void fetchSyncDevices().then((next) => {
      if (alive) setDevices(next ?? 'offline');
    });
    return () => {
      alive = false;
    };
  }, []);

  // Deux tablettes identiques (« iPad · Safari ») donnaient deux boutons « Révoquer iPad · Safari » : le nom ne dit alors plus lequel.
  // La date d'association les distingue ; un libellé unique reste tel quel.
  const nameOf = (device: SyncDeviceSummary) =>
    Array.isArray(devices) && devices.filter((other) => other.label === device.label).length > 1
      ? `${device.label} (relié le ${shortDate(device.pairedAtUtc, true)})`
      : device.label;

  const revoke = async (device: SyncDeviceSummary) => {
    const name = nameOf(device);
    setBusy(true);
    const revoked = await revokeSyncDevice(device.id);
    setBusy(false);
    setConfirming(null);
    onNote(
      !revoked.ok
        ? revokeErrorText(revoked)
        : device.account
          ? `${name} est révoqué. Il reviendra tout seul si ce parent y ouvre son espace. Pour l’écarter, retirez l’accès de ce parent dans « Adultes de la famille ».`
          : `${name} est révoqué : il ne reçoit plus rien et devra être relié à nouveau avec le code famille.`,
      revoked.ok ? 'ok' : 'trouble'
    );
    await load();
  };

  return (
    <div className="space-y-3">
      <Subhead>Appareils reliés</Subhead>
      <p className="text-[0.88rem] text-ink-soft">
        Révoquer un appareil le retire de la famille : il ne reçoit plus rien, mais garde ce qui est déjà dessus. Pour le remettre, il
        faudra le code famille. Un appareil marqué « Compte d’un parent » peut revenir tout seul : pour l’écarter, retirez l’accès de ce
        parent dans « Adultes de la famille ».
      </p>
      {devices === null ? (
        <p className="text-[0.9rem] text-ink-soft">Chargement des appareils…</p>
      ) : devices === 'offline' ? (
        <p className="flex flex-wrap items-center gap-2 text-[0.9rem] text-ink-soft">
          La liste des appareils n’a pas pu être lue.
          <RetryButton label="Réessayer : lire la liste des appareils" onRetry={load} />
        </p>
      ) : (
        <ul className="space-y-2">
          {devices.map((device) => (
            <DeviceRow
              key={device.id}
              device={device}
              name={nameOf(device)}
              members={members}
              confirming={confirming === device.id}
              busy={busy}
              onAsk={() => setConfirming(device.id)}
              onCancel={() => setConfirming(null)}
              onRevoke={() => void revoke(device)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Appareils de la famille : associer le téléphone du parent et l'ordinateur de l'enfant avec le
 * même code famille, pour qu'un devoir préparé sur l'un arrive dans la soute de l'autre ; puis dire,
 * pour chaque profil de l'appareil, de quel enfant de la famille il reçoit les devoirs.
 *
 * Chaque appareil reçoit son propre jeton (Tome 10 §4.5). Il n'a pas de rôle : parents et enfants
 * s'en servent. Il reçoit les devoirs des prénoms confirmés pour lui ; ce qui est réservé aux
 * parents (liste des appareils, révocation, effacement du serveur) s'ouvre avec la confirmation
 * parent de ce navigateur (`ParentRightsGate`), jamais avec le seul code à quatre chiffres.
 */
export function SyncSection() {
  const { status, refresh } = useSyncStatus();
  const paired = Boolean(status?.enabled && status.paired);
  const { members, refresh: refreshFamily } = useSyncFamily(paired);
  const [code, setCode] = useState('');
  // Code saisi pendant cette visite : l'étape suivante (destinataires) ne le redemande pas. Jamais enregistré.
  const [rememberedCode, setRememberedCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const error = useLiveMessage();
  const note = useLiveMessage();
  const [justPaired, setJustPaired] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  // La partie réservée aux parents ne demande la confirmation que si on l'ouvre.
  const [manage, setManage] = useState(false);
  // Le bouton « Gérer les appareils » disparaît à l'ouverture : le focus passe au bloc qui le remplace, pas à la page.
  const manageBlock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (manage) manageBlock.current?.focus();
  }, [manage]);
  const askClear = useRef<HTMLButtonElement>(null);
  useRestoreFocus(confirmClear, askClear);
  // « Dissocier cet appareil » coupe les devoirs et le coffre jusqu'à ce que le code famille soit saisi de nouveau : il demande une confirmation.
  const [confirmUnpair, setConfirmUnpair] = useState(false);
  const askUnpair = useRef<HTMLButtonElement>(null);
  useRestoreFocus(confirmUnpair, askUnpair);
  const minLength = status?.codeMinLength ?? SYNC_CODE_MIN_LENGTH;

  const pair = async (event: FormEvent) => {
    event.preventDefault();
    const typed = code.trim();
    if (!typed || busy) return;
    if (typed.length < minLength) {
      error.say(`Le code famille compte ${minLength} caractères au moins : vérifiez qu’il est complet.`, 'trouble');
      return;
    }
    setBusy(true);
    error.clear();
    const outcome = await pairDevice(typed);
    if (outcome.result !== 'ok') {
      setBusy(false);
      error.say(pairErrorText(outcome), 'trouble');
      return;
    }
    // Le succès n'est annoncé qu'après relecture de l'état sur le serveur : un « oui » dont le cookie n'a pas été gardé (cookies refusés)
    // ne crée aucune association.
    const next = await refresh();
    setBusy(false);
    if (!next.reachable || !next.enabled || !next.paired) {
      error.say(associationUnconfirmedText(next.reachable), 'trouble');
      return;
    }
    setCode('');
    setRememberedCode(typed);
    setJustPaired(true);
    note.say('Cet appareil est relié à la famille. Dernière étape : choisir qui reçoit les devoirs ici.');
  };

  const unpair = async () => {
    setBusy(true);
    const ok = await unpairDevice();
    setBusy(false);
    setConfirmUnpair(false);
    setJustPaired(false);
    setRememberedCode(null);
    // Une confirmation d'effacement ouverte ne vaut que pour le geste qui l'a ouverte, pas pour la prochaine association.
    setConfirmClear(false);
    setManage(false);
    if (ok) note.say('Cet appareil n’est plus relié. Il garde ses données ; le code famille sera demandé pour le relier à nouveau.');
    else note.say('Le serveur ne répond pas : rien n’a changé.', 'trouble');
    await refresh();
  };

  const clear = async () => {
    setBusy(true);
    const removed = await clearSyncFamily();
    setBusy(false);
    setConfirmClear(false);
    // Sans réponse, on ne sait pas si le serveur a effacé : on ne promet ni l'un ni l'autre.
    if (removed === null) note.say('L’effacement n’a pas pu être confirmé. Rechargez les réglages avant de réessayer.', 'trouble');
    else note.say(removedSummary(removed));
    // La remise à zéro ferme aussi les confirmations parent : l'état est relu avec la liste famille.
    await Promise.all([refreshFamily(), refresh()]);
  };

  const refreshAll = async () => {
    await Promise.all([refreshFamily(), refresh()]);
  };

  return (
    <Section
      id="appareils"
      title="Appareils de la famille"
      lead="Préparez un devoir sur votre téléphone : votre enfant le retrouve dans « Mes devoirs », sur son ordinateur. Reliez chaque appareil une seule fois, avec le code famille : un code long, le même pour tous vos appareils. Choisissez ensuite de quel enfant il reçoit les devoirs."
    >
      {/* Ce qui empêche de partager le travail de l'enfant suivi avec ses autres appareils (associé ou non : un compte de parent suffit).
          Partage éteint sur le serveur : l'encadré plus bas le dit déjà, un blocage « trop volumineux, réessayez » serait faux. */}
      {status?.reachable && !status.enabled ? null : <SharedStateNotice paired={paired} />}
      {status === null ? (
        <p className="text-[0.9rem] text-ink-soft">Vérification du partage entre appareils…</p>
      ) : !status.reachable ? (
        <Callout tone="care" title="Serveur injoignable">
          <p>Impossible de savoir si le partage entre appareils fonctionne. En attendant, les devoirs restent sur cet appareil.</p>
          <p className="pt-1">
            <BusyButton
              size="sm"
              variant="secondary"
              busy={busy}
              aria-label="Réessayer : vérifier le partage entre appareils"
              onClick={async () => {
                setBusy(true);
                const next = await refresh();
                setBusy(false);
                // Sans réponse du serveur, rien ne change à l'écran : on le dit, au lieu de laisser croire que le clic n'a rien fait.
                if (!next.reachable) note.say('Toujours pas de réponse du serveur. Vérifiez votre connexion à Internet, puis réessayez plus tard.', 'trouble');
              }}
            >
              Réessayer
            </BusyButton>
          </p>
        </Callout>
      ) : !status.enabled && status.codeTooShort ? (
        <Callout tone="care" title="Code famille trop court">
          <p>
            Le code famille a moins de {minLength} caractères : le partage entre appareils reste éteint, et chaque appareil garde ses
            propres devoirs. Demandez à la personne qui a installé Précepteur de choisir un code de {minLength} caractères au moins,
            puis de redémarrer le serveur. Vous pourrez ensuite relier chaque appareil avec ce nouveau code.
          </p>
        </Callout>
      ) : !status.enabled ? (
        <Callout title="Le partage entre appareils est éteint">
          <p>
            Chaque appareil garde ses propres devoirs. Pour allumer le partage, demandez à la personne qui a installé Précepteur de
            choisir un code famille sur le serveur (un code long, {minLength} caractères au moins, qui reliera vos appareils), puis de redémarrer
            ce serveur.
          </p>
        </Callout>
      ) : status.paired ? (
        <div className="space-y-5">
          <p className="flex items-start gap-2 text-[0.95rem] text-ink">
            <Link2 aria-hidden="true" className="mt-1 size-4 shrink-0 text-kelp" />
            Cet appareil est relié à la famille : parents et enfants peuvent s’en servir. Il reçoit les devoirs des enfants choisis
            ci-dessous. Pour envoyer un devoir à un autre enfant, gérer les appareils ou effacer ce que garde le serveur, il faudra
            confirmer votre accès parent.
          </p>
          {status.legacy && !status.awaitingFirstKey ? (
            <Callout title="Relié avant la mise à jour de sécurité">
              <p>
                Si vous avez un seul enfant, rien ne change. Avec plusieurs enfants, confirmez ci-dessous de qui cet appareil reçoit
                les devoirs (le code famille est demandé).
              </p>
            </Callout>
          ) : null}
          <UnreadableHomeworkNotice />
          <DeviceRecipients
            members={members}
            status={status}
            code={rememberedCode}
            onCodeUsed={setRememberedCode}
            justPaired={justPaired}
            onRetry={refreshAll}
            onSaved={note.say}
          />
          {manage || status.parentRights ? (
            <div ref={manageBlock} tabIndex={-1} aria-label="Gestion des appareils de la famille" className="space-y-3 outline-none">
              <ParentRightsGate
                status={status}
                onRecheck={refresh}
                intro={
                  <p className="text-[0.88rem] text-ink-soft">
                    Voir les appareils reliés, en révoquer un ou effacer ce que garde le serveur : c’est réservé aux parents.
                  </p>
                }
              >
                <DevicesList members={members} onNote={note.say} />
                <div className="flex flex-wrap items-center gap-2">
                  {confirmClear ? (
                    <>
                      <div id="sync-clear-question" className="w-full space-y-1.5 text-[0.9rem] text-ink">
                        <p>
                          Effacer du serveur les prénoms, les devoirs, les cours et tout ce que Claude a préparé ? Le travail de vos
                          enfants gardé sur le serveur (leçons, journal, réglages) sera effacé aussi. <strong>C’est définitif.</strong>
                        </p>
                        <p>
                          Ce qui est déjà sur un appareil y reste. Votre clé d’accès parent et les copies du coffre familial restent
                          aussi.
                        </p>
                        <p>
                          Il faudra ensuite tout relier de nouveau : Claude, les parents invités, les comptes des enfants, les rappels
                          et l’Atelier Codex. Sur chaque appareil, vous choisirez de nouveau de qui il reçoit les devoirs.
                        </p>
                      </div>
                      <BusyButton variant="quiet-danger" icon={<Trash2 />} busy={busy} aria-describedby="sync-clear-question" onClick={clear}>
                        Oui, effacer
                      </BusyButton>
                      {/* Le focus arrive ici quand la question remplace le bouton : elle est lue avec lui. */}
                      <Button variant="ghost" aria-describedby="sync-clear-question" onClick={() => setConfirmClear(false)} autoFocus>
                        Annuler
                      </Button>
                    </>
                  ) : (
                    <BusyButton ref={askClear} variant="quiet-danger" icon={<Trash2 />} busy={busy} onClick={() => setConfirmClear(true)}>
                      Effacer les devoirs et les prénoms du serveur
                    </BusyButton>
                  )}
                </div>
              </ParentRightsGate>
            </div>
          ) : (
            <Button variant="secondary" icon={<ShieldCheck />} onClick={() => setManage(true)}>
              Gérer les appareils de la famille
            </Button>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {confirmUnpair ? (
              <>
                <span id="sync-unpair-question" className="text-[0.9rem] text-ink">
                  Ne plus relier cet appareil ? Il ne recevra et n’enverra plus de devoirs, et le coffre familial s’arrête ici. Pour
                  le relier à nouveau, il faudra le code famille. Ses données restent sur l’appareil, et rien ne change sur les autres.
                </span>
                <BusyButton variant="quiet-danger" icon={<Link2Off />} busy={busy} aria-describedby="sync-unpair-question" onClick={unpair}>
                  Oui, ne plus le relier
                </BusyButton>
                {/* Le focus arrive ici quand la question remplace le bouton : elle est lue avec lui. */}
                <Button variant="ghost" aria-describedby="sync-unpair-question" onClick={() => setConfirmUnpair(false)} autoFocus>
                  Annuler
                </Button>
              </>
            ) : (
              <BusyButton ref={askUnpair} variant="secondary" icon={<Link2Off />} busy={busy} onClick={() => setConfirmUnpair(true)}>
                Ne plus relier cet appareil
              </BusyButton>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={pair} className="space-y-3">
          {status.lost ? (
            <Callout tone="care" title="Cet appareil n’est plus relié">
              <p>{LOST_ASSOCIATION_TEXT}</p>
            </Callout>
          ) : null}
          {status.legacyRefused ? (
            <Callout tone="care" title="Appareil à relier de nouveau">
              <p>
                Cet appareil avait été relié avant une mise à jour de sécurité, et cet ancien lien ne marche plus.
                Saisissez à nouveau le code famille.
              </p>
            </Callout>
          ) : null}
          <TextField
            label="Code famille"
            hint={`Le même code sur chaque appareil (téléphone du parent, ordinateur de l’enfant), ${minLength} caractères au moins.`}
            type="password"
            {...NO_PASSWORD_MANAGER}
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              error.clear();
            }}
            error={error.message?.text}
            errorKey={error.message?.n}
            className="max-w-sm"
          />
          <FamilyCodeRecovery disabled={busy} onBusyChange={setBusy} onRecovered={(recovered) => {
            setCode(recovered);
            error.clear();
            note.say('Code famille retrouvé : il est déjà écrit dans le champ, caché. Touchez « Relier cet appareil ».');
          }} />
          <p className="text-[0.82rem] text-ink-soft">
            Parents et enfants peuvent se servir du même appareil : il n’y a pas de rôle à choisir. Vous choisirez ensuite de
            quels enfants il reçoit les devoirs. Ce qui est réservé aux parents demandera votre confirmation.
          </p>
          <BusyButton type="submit" variant="secondary" icon={<Link2 />} disabled={!code.trim()} busy={busy}>
            Relier cet appareil
          </BusyButton>
        </form>
      )}
      {/* À côté du code famille, pas seulement au bout de « Sauvegarde » : changer ce code vide le coffre. */}
      {status?.reachable && status.enabled ? (
        <Callout tone="care">
          <p>
            Attention : si le code famille est changé, toutes les copies du coffre familial sont effacées. Téléchargez d’abord un fichier
            de sauvegarde par enfant (« Sauvegarde », plus bas).
          </p>
        </Callout>
      ) : null}
      {/* Le téléphone d'un second parent : la question revient (« comment mon conjoint envoie-t-il un devoir ? »), et la réponse n'était nulle part. */}
      {status?.reachable && status.enabled ? (
        <Disclosure summary="Relier l’appareil d’un autre parent">
          <ol className="list-decimal space-y-1 pl-5 text-ink">
            <li>Sur l’appareil de l’autre parent, ouvrez Précepteur, puis l’Espace Parents, Réglages, « Appareils de la famille ».</li>
            <li>Saisissez le même code famille que sur les autres appareils, puis « Relier cet appareil ».</li>
            <li>
              Pour envoyer des devoirs à tous les enfants ou gérer les appareils, confirmez l’accès parent sur cet appareil (clé d’accès ou
              code de connexion parent).
            </li>
          </ol>
          <p className="text-ink-soft">
            Cet autre appareil peut alors envoyer des devoirs et voir les envois. S’il a le profil d’un enfant et reçoit ses devoirs, le
            travail de cet enfant (devoirs, leçons, journal, réglages) est le même sur tous ses appareils. Les PDF du cartable et les
            projets restent sur l’appareil où ils ont été faits.
          </p>
        </Disclosure>
      ) : null}
      <p className="text-[0.8rem] text-ink-soft">
        Quand vos appareils sont reliés, le serveur de votre famille (l’ordinateur en ligne où Précepteur est installé) garde les
        prénoms, la liste des appareils (type, prénoms reçus, dernière visite) et le travail de chaque enfant : profil, devoirs, leçons,
        journal, réglages. Un devoir envoyé y attend 30 jours au plus que l’appareil de l’enfant le reçoive. Une fois reçu, il est gardé
        avec le reste de son travail. Le code parent, les PDF du cartable et les projets restent sur chaque appareil. Le coffre familial
        (« Sauvegarde »), si vous l’allumez, garde en plus une copie de secours, avec les PDF.
      </p>
      <LiveNote message={note.message} />
    </Section>
  );
}
