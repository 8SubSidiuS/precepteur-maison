import Link from 'next/link';
import { useState } from 'react';
import { BookOpenText, ChevronDown } from 'lucide-react';
import { browserLocalStorage } from '@/stores/storageKeys';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { useSharedSyncReport } from '@/ui/sync/sharedSyncReport';
import { Button, ButtonLink, Card } from '@/ui/kit';
import { localEdition } from './content';

const tips = {
  link: ['Le partage de ce profil est interrompu.', 'Vérifier les appareils', '/parents/reglages#appareils'],
  first: ['Une photo du cahier ? Le guide indique quoi faire avec les outils disponibles ici.', 'Voir les étapes', '/parents/guide#photo'],
  work: ['Vous pouvez relire les étapes d’un devoir et comparer les aides avant de le proposer à votre enfant.', 'Essayer sans envoyer', '/parents/guide#essai'],
  review: ['Un contrôle approche ? Sa date permet de répartir les révisions.', 'Préparer les révisions', '/parents/guide#echeances'],
  local: ['Découvrez comment récupérer le texte d’une photo et préparer un exercice sur cet ordinateur.', 'Utiliser une photo', '/parents/guide#photo'],
  demo: ['Ce profil sert à essayer les outils. Choisissez un profil personnel pour conserver le travail.', 'Choisir un profil', '/parents/reglages#enfants'],
} as const;

// Une seule préférence de présentation sur ce navigateur. Aucun nom, travail ou identifiant.
const pref = 'precepteur-guide-parents-replie';
function collapsed() {
  try { return browserLocalStorage()?.getItem(pref)==='1'; } catch { return false; }
}

export function GuideNotice({ hasWork }: { hasWork: boolean }) {
  const profile = useFamilyStore(selectActiveProfile);
  const report = useSharedSyncReport(profile?.id ?? null);
  const [small, setSmall] = useState(collapsed);
  const tip = profile?.demo ? 'demo' : !localEdition && report?.block ? 'link'
    : localEdition ? (hasWork ? 'review' : 'local') : hasWork ? 'work' : 'first';
  const [message, action, href] = tips[tip];
  return <Card as="section" aria-label="Conseil pour les parents" tone={tip==='link' ? 'wax' : 'kelp'} className="min-w-0 px-4 py-2">
    <div className="flex flex-wrap items-center justify-between gap-x-3">
      <Link href="/parents/guide" prefetch={false} className="tap inline-flex items-center gap-2 font-semibold underline underline-offset-4">
        <BookOpenText size={19} aria-hidden />Guide des parents
      </Link>
      <Button size="sm" variant="ghost" aria-expanded={!small} onClick={()=>{
        setSmall(!small);
        try { browserLocalStorage()?.setItem(pref,small?'0':'1'); } catch { /* La préférence reste valable pour cette visite. */ }
      }} iconRight={<ChevronDown size={16} aria-hidden className={small ? '' : 'rotate-180'} />}>
        {small ? 'Voir le conseil' : 'Masquer le conseil'}
      </Button>
    </div>
    {small && tip==='link' && <ButtonLink size="sm" href={href}>{action}</ButtonLink>}
    {!small && <div className="flex flex-wrap items-center gap-3 pb-2">
      <p className="min-w-0 flex-1 basis-52 text-[0.94rem]">{message}</p>
      <ButtonLink size="sm" href={href}>{action}</ButtonLink>
      {tip==='first' && <ButtonLink size="sm" variant="ghost" href="/parents/guide#connexion">Découvrir Claude</ButtonLink>}
      {tip==='work' && <ButtonLink size="sm" variant="ghost" href="/parents/guide#retrouver">Retrouver une fiche</ButtonLink>}
    </div>}
  </Card>;
}
