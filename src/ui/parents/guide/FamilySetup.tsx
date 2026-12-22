import Link from 'next/link';
import { localEdition } from './content';

// Composant serveur. Aucune valeur de configuration privée dans les propriétés du client.
export function FamilySetup() {
  const title = localEdition ? 'Utiliser aussi un téléphone ou un assistant IA' : 'Configurer les services de ma famille';
  const env = process.env;
  const trial = !localEdition && env.PRECEPTEUR_AGENT_ORIGIN === 'https://localhost:38443';
  const command = trial ? 'npm run famille:essai' : 'npm run famille';
  const codex = env.PRECEPTEUR_PIKO_CODEX === '1';
  const services = [
    ['Relier les comptes', !!env.PRECEPTEUR_SYNC_CODE, 'Sur le navigateur du parent, créez une clé d’accès et choisissez votre pseudo. Dans un autre profil de navigateur, connectez l’enfant et ouvrez Devoirs de ma famille. Reportez son code sur l’appareil du parent.', '/parents/famille'],
    ['Retrouver le cartable', !!env.PRECEPTEUR_SYNC_CODE, 'Associez les appareils avec le code famille. Vérifiez le profil avant de restaurer une sauvegarde.', '/parents/reglages#appareils'],
    [trial ? 'Tester le connecteur MCP local' : 'Préparer un cours avec Claude', env.PRECEPTEUR_FAMILLE_CLAUDE === '1', trial ? 'Seul un client sur cet ordinateur peut accéder à cet essai. Le connecteur distant de Claude demandera une adresse accessible depuis Internet.' : 'Créez une clé d’accès parent, puis suivez le guide de connexion. Commencez par un brouillon à relire.', '/parents/reglages/agent'],
    ['Écouter les passages', !!env.ELEVENLABS_API_KEY, 'Les nouveaux contenus préparés avec le connecteur peuvent utiliser vos voix française et anglaise. La génération consomme vos crédits ElevenLabs.', '/parents/a-valider'],
    ['Corriger avec Codex', codex && env.PRECEPTEUR_CORRECTION_CODEX === '1', 'Vérifiez les autorisations de l’enfant. Une réponse ou une photo peut être envoyée à OpenAI. Pour une feuille, ouvrez le devoir sur ordinateur et scannez son QR code.', '/parents/a-valider'],
    ['Créer avec Piko', codex, 'Vérifiez les droits de jeu du profil. Les propositions de création utilisent le compte Codex du foyer.', '/parents'],
    ['Programmer dans l’Atelier', env.PRECEPTEUR_ATELIER_CODEX === '1', 'Autorisez l’Atelier pour le profil. Le modèle fonctionne sur votre serveur.', '/parents/reglages#atelier-codex'],
    ['Choisir des rappels', env.PRECEPTEUR_NOTIFICATIONS === '1', 'Choisissez sur chaque appareil les rappels souhaités, puis autorisez le navigateur.', '/parents/reglages#rappels'],
  ] as const;
  return <details className="rounded-btn border border-line bg-paper p-4" id="services-famille">
    <summary className="cursor-pointer font-bold">{title}</summary>
    <div className="mt-3 space-y-3">
      {localEdition ? <>
        <p>Cette installation garde la progression dans ce navigateur. Vous pouvez continuer ainsi sans abonnement.</p>
        <p>Pour relier plusieurs appareils, utiliser Claude, les voix ElevenLabs ou les corrections Codex, un adulte peut installer un serveur familial privé avec une adresse HTTPS.</p>
        <p>Exportez une sauvegarde par enfant. Sur le serveur, ouvrez le guide <strong>serveur/GUIDE.md</strong> du dossier téléchargé, puis lancez <code>npm run famille</code>. Les services sont facultatifs.</p>
      </> : <>
        {trial ? <p><strong>Essai sur cet ordinateur.</strong> Utilisez des exemples fictifs. Les services connectés peuvent consommer vos crédits. Les autres appareils ne peuvent pas accéder à ce site.</p> : null}
        <p>Ces indications décrivent les réglages du serveur. Vérifiez ensuite la connexion et les autorisations de chaque enfant.</p>
        <ul className="space-y-2">{services.map(([name, active, tip, href]) =>
          <li key={name}><details className="rounded-btn bg-accent-soft p-3">
            <summary className="cursor-pointer font-semibold">{name} · {active ? 'Configuré' : 'Désactivé'}</summary>
            <p className="my-2">{tip}</p>
            {active ? <Link className="font-bold underline" href={href}>Ouvrir les réglages</Link> :
              <p>Un adulte peut activer cette option sur le serveur avec <code>{command}</code>.</p>}
          </details></li>)}</ul>
        <details className="rounded-btn border border-line p-3">
          <summary className="cursor-pointer font-semibold">Utiliser le même cartable dans deux maisons</summary>
          <p className="mt-2">Ouvrez le même site dans les deux maisons. Gardez un seul profil par enfant et un compte distinct pour chaque adulte.</p>
          <p className="mt-2">{env.PRECEPTEUR_SECOND_PARENT_ID
            ? <>Le responsable peut <Link className="underline" href="/parents/famille">inviter le second parent</Link>. Le lien et le mot de passe de parent2 se transmettent séparément.</>
            : <>Sur le serveur, activez le deuxième compte avec <code>{command}</code> puis relancez le site. Le responsable pourra inviter l’autre parent.</>}</p>
          <p className="mt-2">L’invitation ouvre le cartable de tous les enfants, même ceux ajoutés plus tard. Pour des accès différents, gardez des installations séparées.</p>
        </details>
        <details className="rounded-btn border border-line p-3">
          <summary className="cursor-pointer font-semibold">Sauvegarder le cartable ou retirer un accès</summary>
          <p className="mt-2">Pour chaque enfant, commencez par <Link href="/parents/reglages#sauvegarde" className="underline">exporter sa progression</Link>. Le serveur ne contient pas tout ce qui reste dans son navigateur.</p>
          <p className="mt-2">Sur le serveur, fermez le site avec <code>{command} -- arreter</code>. Lancez <code>{command} -- sauvegarder</code> et gardez la phrase secrète à part. Pour bloquer un compte enfant sans effacer son travail, utilisez <code>{command} -- suspendre</code>.</p>
          <p className="mt-2">Suivez le chapitre « Protéger le cartable » du guide serveur/GUIDE.md. Relancez ensuite le site avec <code>{command} -- demarrer</code>.</p>
        </details>
        <p>Pour vérifier les services, lancez <code>{command} -- etat</code> sur le serveur. Gardez vos clés privées hors des conversations.</p>
      </>}
    </div>
  </details>;
}
