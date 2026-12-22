'use client';

/**
 * Installer Précepteur sur l'ordinateur (Chrome et Edge sur Windows : invite `beforeinstallprompt`,
 * gardée dès le chargement de la page). Installé, il s'ouvre dans sa propre fenêtre, sans barre
 * d'adresse, et reste utilisable si le Wi-Fi coupe. Quand le navigateur ne le permet pas, on
 * explique en clair pourquoi et comment faire à la main.
 */

import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/ui/kit';
import { describeInstall, installDeviceWord, type InstallAdvice } from '@/ui/pwa/registration';
import { isStandaloneDisplay, promptInstall, type WorkerStatus } from '@/ui/pwa/pwaStore';
import { usePwa } from '@/ui/pwa/usePwa';
import { Callout, LiveNote, Section, useLiveMessage } from '../blocks';

const WORKER_LINES: Record<WorkerStatus, string> = {
  pending: 'Vérification en cours…',
  registering: 'Préparation en cours. Gardez une connexion à Internet : elle se termine toute seule.',
  ready: 'Prêt : Précepteur s’ouvre même sans Internet, et le travail reste gardé sur l’appareil.',
  incomplete: 'Préparation incomplète : certaines pages ne sont pas encore gardées sur cet appareil. Ouvrez Précepteur avec une bonne connexion à Internet : elles s’ajoutent toutes seules.',
  dev: 'Désactivé dans cette version de développement.',
  unsupported: 'Indisponible : ce navigateur ne le permet pas, ou l’adresse du site n’est pas sécurisée (elle doit commencer par https).',
  failed: 'Pas encore prêt sur cet appareil. Avec une bonne connexion, rechargez cette page pour le préparer.',
  disabled: 'Désactivé sur cet appareil, par précaution. Précepteur fonctionne normalement, mais il lui faut Internet.',
};

export function InstallSection({ shared = false }: { shared?: boolean }) {
  const { installEvent, installed, worker } = usePwa();
  // Lu après l'affichage : le serveur ne connaît ni le navigateur ni le mode d'affichage.
  const [environment, setEnvironment] = useState<{
    userAgent: string;
    standalone: boolean;
    secure: boolean;
    workerSupported: boolean;
    touchPoints: number;
  } | null>(null);
  const note = useLiveMessage();

  useEffect(() => {
    setEnvironment({
      userAgent: navigator.userAgent,
      standalone: isStandaloneDisplay(),
      secure: window.isSecureContext,
      workerSupported: 'serviceWorker' in navigator,
      touchPoints: navigator.maxTouchPoints ?? 0,
    });
  }, [installed]);

  const advice: InstallAdvice | null = environment
    ? describeInstall({ ...environment, standalone: environment.standalone || installed, canPrompt: installEvent !== null })
    : null;

  const install = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') note.say('Installation lancée. Précepteur s’ouvrira dans sa propre fenêtre.');
    // Un geste annulé par le parent n'est ni une réussite ni un échec.
    else if (outcome === 'dismissed') note.say('Installation annulée. Le menu du navigateur permet de la relancer à tout moment.', 'neutral');
  };

  // « cet ordinateur » tant que le navigateur n'est pas connu (rendu serveur), puis « cet appareil » sur une tablette ou un téléphone.
  const device = environment ? installDeviceWord(environment) : 'cet ordinateur';

  return (
    <Section
      id="installation"
      title={`Installer Précepteur${shared ? ' Parents' : ''} sur ${device}`}
      lead={shared ? 'Ajoutez Précepteur Parents à votre écran d’accueil pour retrouver directement cet espace. La lecture des cours partagés et leur validation demandent une connexion Internet.' : 'Installé, Précepteur s’ouvre dans sa propre fenêtre, sans barre d’adresse, et reste utilisable si le Wi-Fi coupe : le travail est gardé sur l’appareil.'}
    >
      {advice?.state === 'installed' ? (
        <Callout title={`Précepteur est déjà installé sur ${device}`}>
          <p>Vous l’utilisez comme une application : rien d’autre à faire.</p>
        </Callout>
      ) : null}

      {advice?.state === 'prompt' ? (
        <div>
          <Button variant="secondary" icon={<Download />} onClick={() => void install()}>
            Installer sur {device}
          </Button>
        </div>
      ) : null}

      {advice?.state === 'manual' ? (
        <Callout title={advice.title ?? 'Le navigateur ne propose pas le bouton d’installation pour l’instant'}>
          <p>{advice.steps}</p>
          {advice.note ? <p>{advice.note}</p> : null}
        </Callout>
      ) : null}

      {advice?.state === 'unavailable' ? (
        <Callout tone="care" title="Installation impossible dans ce navigateur">
          <p>{advice.reason}</p>
        </Callout>
      ) : null}

      {advice === null ? <p className="text-[0.9rem] text-ink-soft">Vérification du navigateur…</p> : null}
      {/* Une seule zone d'annonce, toujours en place : le clic consomme l'invite du navigateur et fait disparaître le bouton, et
          une zone vive créée avec son texte n'est pas annoncée de façon fiable par les lecteurs d'écran. */}
      <LiveNote message={note.message} className="min-h-0" />

      <dl className="space-y-2 text-[0.9rem]">
        <div>
          <dt className="font-semibold text-ink">Sans Internet</dt>
          <dd className="text-ink-soft">{shared ? 'Les devoirs préparés ici restent sur cet appareil. Pour lire ou valider les cours partagés, il faut Internet.' : WORKER_LINES[worker]}</dd>
        </div>
        <div>
          <dt className="font-semibold text-ink">Mises à jour</dt>
          <dd className="text-ink-soft">
            Quand une nouvelle version est prête, un bandeau vous le propose ici, en haut de l’Espace Parents. Côté enfant, rien
            ne s’interrompt : elle s’applique au lancement suivant.
          </dd>
        </div>
      </dl>
    </Section>
  );
}
