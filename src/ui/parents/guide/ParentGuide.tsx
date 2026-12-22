'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowDown, Camera, CheckCircle2 } from 'lucide-react';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { ButtonLink, Card, PageHeader } from '@/ui/kit';
import { CopyValue } from '@/ui/agent/ClaudeConnectionGuide';
import { PreviewBeforeSend } from '../devoirs/PreviewBeforeSend';
import { FindSheet } from './FindSheet';
import { FoldGroup, Section } from '../blocks';
import { Connection } from './Connection';
import { examples, guideTopics, type Installation } from './content';
import { PhotoGuide } from './PhotoGuide';

const example = [{
  rawStatementText: 'Un jardinier plante 3 rangées de 6 tulipes. 1) Calcule le nombre de tulipes. 2) Explique ton calcul en une phrase.',
  subjectBridgeColor: 'ROUGE_MATHS',
}] as const;

function Examples({ hosted }: { hosted: boolean }) {
  const [index, setIndex] = useState(0);
  const item = examples[index];
  return <div className="space-y-3">
    <p>Selon les droits accordés, Claude peut consulter les cours partagés, préparer ou modifier un brouillon et vérifier sa réception. L’envoi direct d’une leçon ou d’un devoir demande une autorisation distincte pour chaque enfant.</p>
    {!hosted && <p className="rounded-btn bg-cap-soft p-3">Ces exemples montrent ce que permet un site familial relié à Claude. Le connecteur n’est pas disponible sur cette installation.</p>}
    <label className="block font-semibold">Votre objectif
      <select className="mt-1 block min-h-12 w-full min-w-0 max-w-full rounded-btn border border-line bg-raised px-3 text-base font-normal text-ink"
        value={index} onChange={event=>setIndex(Number(event.target.value))}>
        {examples.map((example, i)=><option key={example.label} value={i}>{example.label}</option>)}
      </select>
    </label>
    <div key={item.label} className="space-y-2 rounded-btn bg-kelp-soft p-4">
      <p className="font-semibold">{item.action}</p>
      {hosted ? <CopyValue label="Demande à coller dans Claude" value={item.text}/> : <p>{item.text}</p>}
    </div>
    <p>« Reçu » indique qu’un appareil a reçu la fiche. Pour savoir où en est votre enfant, consultez le <Link className="font-semibold underline" href="/parents/journal">journal de découvertes</Link>.</p>
  </div>;
}

export function ParentGuide({ installation, setup }: { installation: Installation; setup: React.ReactNode }) {
  const current = useFamilyStore(selectActiveProfile);
  const hosted = installation==='hosted';
  const local = installation==='local';
  const [photo,connect,requests,profile,backup,exams,find,trial,privacy] = guideTopics;
  return <div className="mx-auto max-w-4xl space-y-6 [overflow-wrap:anywhere]">
    <PageHeader title="Guide des parents" lead="Choisissez ce que vous voulez faire. Vous pouvez revenir ici à tout moment." />
    {setup}
    {!current && <Card className="space-y-3 p-4">
      <p>Pour suivre un enfant et lui proposer un exercice, créez son profil ou récupérez sa sauvegarde depuis l’accueil.</p>
      <ButtonLink size="sm" href="/bienvenue">Créer ou retrouver un profil</ButtonLink>
    </Card>}
    {current?.demo && <Card className="space-y-2 p-4">
      <p>Vous explorez un profil de démonstration. Choisissez un profil personnel avant de préparer une fiche pour votre enfant.</p>
      <ButtonLink size="sm" href="/parents/reglages#enfants">Choisir un profil</ButtonLink>
    </Card>}
    <Card tone="kelp" className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
      <Camera className="size-8 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 basis-52 space-y-1">
        <h2 className="font-display text-xl">{hosted ? 'Une photo du cahier, et après ?' : 'Votre premier exercice'}</h2>
        <p className="text-sm">{hosted ? 'Créer une leçon, préparer un devoir ou faire corriger une feuille.' : 'Récupérez le texte d’une photo et proposez un devoir en petites étapes.'}</p>
      </div>
      <a href="#photo" className="tap inline-flex items-center gap-2 rounded-btn bg-accent px-4 py-3 font-semibold text-on-accent">Voir les étapes <ArrowDown size={18} aria-hidden /></a>
    </Card>
    <div className="flex flex-wrap gap-x-5 text-sm font-semibold underline underline-offset-4">
      <a className="tap inline-flex items-center" href="#essai">Faire un essai sans envoi</a>
      <a className="tap inline-flex items-center" href="#preparation">Premiers réglages</a>
      {hosted && <a className="tap inline-flex items-center" href="#connexion">Vérifier l’accès de Claude</a>}
      <a className="tap inline-flex items-center" href="#retrouver">Retrouver une fiche</a>
    </div>
    <FoldGroup title="Du cahier à Précepteur" hints={{
      essai: 'Comparer les deux versions d’un même exercice',
      photo: 'Choisir le résultat et suivre les étapes',
      connexion: hosted ? 'Vérifier mes droits et choisir qui peut envoyer' : local ? 'Ce que permet l’édition locale' : 'Configuration du site à vérifier',
      retrouver: local ? 'Profil, navigateur et devoirs déjà saisis' : 'Brouillon, date et appareil de réception',
      exemples: examples.length + ' exemples, du bilan à la révision',
    }}>
      <Section id={photo.id} title={photo.label}><PhotoGuide installation={installation} /></Section>
      <Section id={trial.id} title={trial.label}>
        <p>Voici un énoncé fictif. Précepteur le découpe sur cet appareil, sans compte Claude.</p>
        <blockquote className="rounded-btn bg-cap-soft p-3">{example[0].rawStatementText}</blockquote>
        <PreviewBeforeSend statements={example} example />
        {current && !current.demo && <>
          <p>Pour essayer avec votre texte, ouvrez le formulaire et choisissez « Voir les étapes sans envoyer ». L’énoncé reste dans cet onglet tant que vous le préparez.</p>
          <ButtonLink size="sm" href="/parents/devoirs#ajouter">Essayer avec mon énoncé</ButtonLink>
        </>}
      </Section>
      <Section id={connect.id} title={connect.label}><Connection installation={installation}/></Section>
      <Section id={requests.id} title={requests.label}><Examples hosted={hosted}/></Section>
      <Section id={find.id} title={find.label}><FindSheet installation={installation} /></Section>
    </FoldGroup>
    <FoldGroup title="Les réglages utiles" hints={{
      preparation: 'Classe, confort de lecture et consignes',
      conserver: local ? 'Sauvegarder et restaurer sur cet ordinateur' : 'Sauvegardes et partage entre appareils',
      echeances: local ? 'Date et étapes de révision' : 'Date, révisions et rappels',
      accords: 'Confidentialité et autorisations',
    }}>
      <Section id={profile.id} title={profile.label}>
        <p>Vérifiez le profil et la classe pour retrouver les bonnes matières dans le formulaire de devoir. Essayez une consigne ensemble. Si la lecture fatigue votre enfant, modifiez une seule aide à la fois.</p>
        <div className="flex flex-wrap gap-2">
          <ButtonLink size="sm" href="/parents/reglages#profil">Vérifier le profil</ButtonLink>
          <ButtonLink size="sm" href="/parents/reglages#confort">Choisir les aides</ButtonLink>
          <ButtonLink size="sm" variant="secondary" href="/parents/reglages#style">Agrandir le texte</ButtonLink>
        </div>
      </Section>
      <Section id={backup.id} title={backup.label}>
        {!local && <>
          <p>Pour préparer un devoir sur le téléphone et le retrouver sur l’ordinateur, reliez chaque appareil avec le code famille. Choisissez le même enfant des deux côtés, puis « Enregistrer les destinataires ».</p>
          <p>Le code à quatre chiffres déverrouille cet espace sur un appareil. Le code famille sert à relier les appareils. Gardez ces deux codes hors de vos conversations avec une IA.</p>
          <ButtonLink size="sm" href="/parents/reglages#appareils">Appareils de la famille</ButtonLink>
        </>}
        <p>Avant de changer d’ordinateur ou d’effacer les données du navigateur, téléchargez une sauvegarde par enfant. Rangez-la dans un endroit privé. Exportez séparément les créations du Studio et les programmes de l’Atelier.</p>
        <p>Sur le nouvel appareil, choisissez « Retrouver un profil » à l’accueil ou « Sauvegarde » dans les réglages. Vérifiez la date avant de remplacer un profil.</p>
        <ButtonLink size="sm" href="/parents/reglages#sauvegarde">Ouvrir les sauvegardes</ButtonLink>
      </Section>
      <Section id={exams.id} title={exams.label}>
        <p>Indiquez le sujet et la date du contrôle dès qu’elle est connue. Retrouvez les étapes dans « Contrôles à venir ». Cochez aussi les révisions faites sur papier.</p>
        <ButtonLink size="sm" href="/parents/controles#annoncer">Annoncer un contrôle</ButtonLink>
        {!local && <>
          <p>Si les rappels sont activés pour votre famille, choisissez les jours et les heures qui conviennent. Une demande d’aide de votre enfant apparaît dans « Rappels et entraide ».</p>
          <ButtonLink size="sm" href="/parents/rappels">Vérifier les rappels</ButtonLink>
        </>}
      </Section>
      <Section id={privacy.id} title={privacy.label}>
        <p>Le code à quatre chiffres protège l’accès à l’espace Parents sur cet appareil. Sur un ordinateur partagé, utilisez des sessions distinctes et verrouillez cet espace après usage.</p>
        {local ? <p>Les données restent dans ce navigateur. Si vous activez la dictée, son fournisseur peut recevoir la voix. Le clavier reste disponible.</p> : <>
          <p>Dans Claude, Anthropic reçoit ce que vous partagez, photos comprises. Avant toute aide par IA, vérifiez le règlement de l’enseignant. N’envoyez aucun document en cas de doute.</p>
          <p>Les corrections avec Codex sont réglées séparément pour les leçons, les devoirs et les photos. OpenAI peut recevoir la réponse ou la photo, la consigne, le texte du document et le corrigé. L’accès à Codex pour créer un jeu se règle à part.</p>
          <p>Dans le jeu de Piko, votre enfant peut écrire à Codex. OpenAI reçoit alors sa phrase. Vous pouvez activer ou désactiver cette écriture dans « Réglages », « Atelier Codex et Piko ».</p>
          {hosted && <ButtonLink size="sm" href="/parents/reglages/agent#autorisations">Vérifier les autorisations scolaires</ButtonLink>}
          <p>La génération des voix pédagogiques avec ElevenLabs peut utiliser des crédits. Demandez un aperçu des passages à lire avant d’autoriser cette opération.</p>
        </>}
        <ButtonLink size="sm" href="/parents/reglages#donnees">Où sont conservées les données ?</ButtonLink>
      </Section>
    </FoldGroup>
    <p className="flex items-start gap-2 text-sm text-ink-soft"><CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden/>Consulter ce guide ne change aucun réglage et n’envoie rien à votre enfant.</p>
  </div>;
}
