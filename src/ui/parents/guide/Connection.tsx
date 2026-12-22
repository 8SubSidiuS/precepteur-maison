import { useEffect, useRef, useState } from 'react';
import { AGENT_SESSION_EXPIRED_EVENT, agentFetch } from '@/ui/agent/client';
import type { ClaudeClient } from '@/ui/agent/ClaudeConnectionGuide';
import { Button, ButtonLink } from '@/ui/kit';
import { connectionState, type Installation } from './content';

const messages = {
  idle: 'Vous pouvez vérifier les droits du compte parent ouvert ici. Cette vérification ne contacte pas Claude.',
  busy: 'Vérification auprès de Précepteur…',
  prepare: 'Au moins une connexion peut lire les profils partagés et créer des brouillons. Vérifiez le destinataire et la matière pour chaque demande.',
  plan: 'Une connexion peut consulter le profil partagé pour proposer une séance. Pour créer des brouillons, reconnectez Claude avec le droit de les préparer.',
  unknown: 'Une connexion existe. Précepteur n’a pas pu confirmer le droit de créer un brouillon. Vérifiez les droits dans « Connecter Claude » avant de partager une photo.',
  limited: 'Une connexion existe avec des droits limités. Vérifiez les autorisations du profil et des brouillons dans Claude.',
  none: 'Aucune connexion autorisée trouvée pour ce compte. Ouvrez le guide de connexion pour commencer ou reprendre.',
  login: 'Confirmez votre accès parent dans « Connecter Claude ». Le code à quatre chiffres ouvre seulement cet espace sur l’appareil.',
  denied: 'Accès refusé. Ouvrez Précepteur à l’adresse habituelle de votre famille. Si vous y êtes déjà, vérifiez votre accès parent dans « Connecter Claude ».',
  error: 'Impossible de vérifier les droits pour le moment. Réessayez plus tard, sans recréer de connexion.',
};

function ConnectionCheck() {
  const [status, setStatus] = useState<keyof typeof messages>('idle');
  const current = useRef<AbortController | null>(null);
  useEffect(() => {
    const cancel = () => { current.current?.abort(); current.current = null; };
    const reset = () => { cancel(); setStatus('idle'); };
    const expire = () => { cancel(); setStatus('login'); };
    document.addEventListener('visibilitychange', reset);
    window.addEventListener('pagehide', reset);
    window.addEventListener(AGENT_SESSION_EXPIRED_EVENT, expire);
    return () => {
      cancel();
      document.removeEventListener('visibilitychange', reset);
      window.removeEventListener('pagehide', reset);
      window.removeEventListener(AGENT_SESSION_EXPIRED_EVENT, expire);
    };
  }, []);
  const check = async () => {
    if (current.current) return;
    const request = new AbortController();
    current.current = request;
    setStatus('busy');
    try {
      const result = await agentFetch<{clients:ClaudeClient[]}>('auth', {action:'clients'}, 'POST', request.signal);
      if (current.current !== request) return;
      if (!Array.isArray(result.clients) || !result.clients.every(c => typeof c?.connected==='boolean')) {
        setStatus('error');
      } else setStatus(connectionState(result.clients));
    } catch (e) {
      if (current.current !== request) return;
      // Le serveur peut refuser l’adresse dès la préparation de la session.
      const code = e instanceof Error && 'status' in e ? e.status : undefined;
      setStatus(code === 401 ? 'login' : code === 403 ? 'denied' : 'error');
    } finally {
      if (current.current === request) current.current = null;
    }
  };
  return <div className="space-y-3 rounded-btn bg-bg p-4">
    <p role="status">{messages[status]}</p>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" aria-disabled={status==='busy'} onClick={check}>Vérifier mes droits</Button>
      <ButtonLink size="sm" href={status==='prepare' ? '/parents/reglages/agent#autorisations' : '/parents/reglages/agent'}>{status==='prepare' ? 'Voir les autorisations' : 'Connecter Claude'}</ButtonLink>
    </div>
  </div>;
}

export function Connection({ installation }: { installation: Installation }) {
  return <div className="space-y-3">
    <p>Le connecteur MCP est le lien entre votre compte Claude et Précepteur. Vous écrivez dans Claude. Avec votre autorisation, il peut déposer un brouillon dans l’espace Parents.</p>
    {installation==='local' ? <p>Cette édition fonctionne sur votre ordinateur. Elle n’intègre pas de connecteur distant. Pour préparer un exercice, utilisez le texte de la feuille dans « Devoirs à préparer ».</p>
      : installation==='unconfigured' ? <>
        <p>La connexion n’est pas encore configurée sur ce site. La personne qui a installé Précepteur doit vérifier la synchronisation familiale et l’adresse du site.</p>
        <ButtonLink size="sm" href="/parents/reglages/agent">Voir les réglages nécessaires</ButtonLink>
      </> : <>
        <p>Ouvrez « Connecter Claude » et confirmez votre accès parent. Le guide affiche l’adresse à coller dans les connecteurs de Claude. Autorisez l’accès au profil partagé et la création de brouillons si vous souhaitez préparer des cours.</p>
        <ConnectionCheck />
        <p>Ouvrez « Vérifier mes choix par enfant ». Pour relire les premières fiches, gardez les cases d’envoi direct décochées. Vous pouvez choisir séparément pour les leçons et les devoirs.</p>
        <p>Dans « Choisir ce que Claude peut connaître de votre enfant », vérifiez la classe et les matières autorisées. Avec les droits du connecteur, Claude peut voir le prénom ou pseudo et les fiches partagées. Il ne consulte pas le journal, les notes ou les réponses privées de votre enfant.</p>
        <p className="text-sm text-ink-soft">Ne collez jamais de code ni de secret dans une discussion. Claude Code est une autre option pour les devoirs saisis sur ordinateur. Il n’est pas nécessaire pour ce parcours.</p>
      </>}
  </div>;
}
