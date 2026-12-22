import { useEffect, useRef, useState } from 'react';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { Button, ButtonLink } from '@/ui/kit';
import { fetchSyncStatus, type SyncStatus } from '@/ui/sync/client';
import { useSharedSyncReport } from '@/ui/sync/sharedSyncReport';
import type { Installation } from './content';

// Le partage d’un profil, le droit de recevoir et la réception d’une fiche sont trois informations distinctes.
export function deviceAdvice(status: SyncStatus | null, recipient: string | null | undefined, blocked: boolean) {
  if (!status) return 'Vérification de cet appareil…';
  if (!status.reachable) return 'Le serveur ne répond pas. Vérifiez la connexion à Internet, puis réessayez.';
  if (!status.enabled) return 'Le partage entre appareils est désactivé sur ce site. Regardez sur l’appareil où vous avez préparé le devoir.';
  if (status.lost || status.legacyRefused) return 'Cet appareil a perdu sa liaison avec la famille. Rétablissez-la dans les réglages.';
  if (!status.paired) return 'Cet appareil n’est pas associé à la famille. Pour y recevoir des devoirs, reliez-le dans les réglages.';
  if (status.awaitingFirstKey) return 'Ouvrez une fois l’espace enfant sur cet appareil, puis revenez vérifier son association.';
  if (blocked) return 'Le partage du profil est interrompu. Consultez le message dans « Appareils de la famille ».';
  if (recipient === null) return 'Ce profil est réglé pour ne recevoir aucun devoir. Vérifiez le destinataire dans les réglages.';
  if (!recipient || status.formerParent) return 'Cet appareil est associé. Ouvrez les réglages pour vérifier à quel enfant ce profil correspond.';
  if (!status.childKeys.includes(recipient)) return 'L’enfant sélectionné ne fait pas partie des destinataires de cet appareil. Vérifiez la liste avant de la modifier.';
  return 'Cet appareil peut recevoir les fiches de ce profil. Cela ne confirme pas la réception d’une fiche précise. Ouvrez l’espace enfant pour la chercher.';
}

function OnChildDevice() {
  const profile = useFamilyStore(selectActiveProfile);
  const report = useSharedSyncReport(profile?.id ?? null);
  const [checked, setChecked] = useState<SyncStatus | 'pending' | null>(null);
  const revision = useRef(0);
  useEffect(() => {
    const reset = () => {
      revision.current += 1;
      setChecked(null);
    };
    document.addEventListener('visibilitychange', reset);
    window.addEventListener('pagehide', reset);
    return () => {
      revision.current += 1;
      document.removeEventListener('visibilitychange', reset);
      window.removeEventListener('pagehide', reset);
    };
  }, []);
  if (!profile) return <p>Pour vérifier la réception sur cet appareil, créez ou retrouvez d’abord un profil depuis l’accueil.</p>;
  if (profile.demo) return <p>Le profil de démonstration reste sur cet appareil. Choisissez le profil personnel de votre enfant.</p>;
  const check = async () => {
    if (checked === 'pending') return;
    const token = ++revision.current;
    setChecked('pending');
    // La requête est partagée avec les réglages. Ne pas annuler celle des autres écrans.
    const status = await fetchSyncStatus();
    if (token === revision.current) setChecked(status);
  };
  return <div className="space-y-3">
    <p>Faites cette vérification sur l’appareil que votre enfant utilise. Depuis le téléphone, vous vérifiez seulement le téléphone.</p>
    <Button size="sm" onClick={check} aria-disabled={checked === 'pending'}>Vérifier cet appareil</Button>
    <p role="status" className="rounded-btn bg-cap-soft empty:hidden p-3">
      {checked && deviceAdvice(checked === 'pending' ? null : checked, profile.syncChildKey, !!report?.block)}
    </p>
    {checked && checked !== 'pending' && <ButtonLink size="sm" variant="secondary" href="/parents/reglages#appareils">Appareils de la famille</ButtonLink>}
  </div>;
}

function OnThisBrowser() {
  return <div className="space-y-3">
    <p>Revenez sur l’appareil, dans le navigateur et avec le profil utilisés pour saisir l’énoncé. Regardez la liste sous le formulaire. Un texte resté dans le formulaire attend encore votre confirmation.</p>
    <ButtonLink size="sm" href="/parents/devoirs#liste">Voir la liste des devoirs</ButtonLink>
  </div>;
}

export function FindSheet({ installation }: { installation: Installation }) {
  const profile = useFamilyStore(selectActiveProfile);
  const [source, setSource] = useState('');
  const local = installation === 'local';
  return <div className="space-y-3">
    <p>Vérifiez d’abord le profil sélectionné. Dans « Mes leçons », cochez « Afficher les leçons terminées » et regardez aussi dans « Archivées ».</p>
    {local ? <>
      <OnThisBrowser />
      <p>Si vous changez d’appareil, transférez la sauvegarde de ce profil. Gardez une copie du travail récent avant de restaurer un ancien fichier.</p>
    </> : <>
      <label className="block font-semibold">Où en êtes-vous ?
        <select value={source} onChange={event => setSource(event.target.value)}
          className="mt-1 block min-h-12 w-full min-w-0 max-w-full rounded-btn border border-line bg-raised px-3 text-base font-normal text-ink">
          <option value="">Choisir ma situation</option>
          {installation === 'hosted' && <option value="draft">J’ai demandé une fiche à Claude</option>}
          <option value="sent">La fiche a été envoyée</option>
          <option value="typed">J’ai saisi un devoir ici</option>
        </select>
      </label>
      {source === 'typed' && <OnThisBrowser />}
      {source === 'draft' && installation === 'hosted' && <>
        <p>Une réponse dans Claude ne garantit pas qu’un brouillon a été créé. Vérifiez le lien de relecture et la liste complète avant de recommencer.</p>
        <p>Un brouillon attend votre relecture. Pour une fiche envoyée, vérifiez l’enfant et la date de disponibilité. Les envois figurent aussi dans les archives des parents.</p>
        <ButtonLink size="sm" href="/parents/a-valider?filtre=tout">Voir les brouillons et les envois</ButtonLink>
      </>}
      {source === 'sent' && <>
        <p>Vérifiez la date de disponibilité. « Reçu » signifie qu’un appareil a reçu la fiche. L’enfant peut ne pas l’avoir encore ouverte sur son ordinateur.</p>
        <OnChildDevice key={profile?.id} />
      </>}
    </>}
  </div>;
}
