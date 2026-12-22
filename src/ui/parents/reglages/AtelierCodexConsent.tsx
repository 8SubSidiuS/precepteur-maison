'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { agentFetch } from '@/ui/agent/client';
import { Button, Card } from '@/ui/kit';
import { errorMessage } from '@/shared/errorMessage';

type Child = { scenesEnabled?: boolean; levelsExpires?: number | null; pikoExpires?: number | null; key: string; name: string; expiresAt: number | null };
type ConsentData = { sceneLimit?: number; pikoConfigured?: boolean; configured: boolean; grantDays: number; dailyLimit: number; serverNow: number; children: Child[] };
type ConsentSnapshot = { data: ConsentData; receivedAt: number };
const expiryDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
const maxTimeoutDelay = 2_147_483_647;
const reportError = (cause: unknown) => errorMessage(cause, 'Cette demande n’a pas marché. Vérifiez votre connexion à Internet, puis réessayez.');

export function AtelierCodexConsent({ request = agentFetch }: { request?: typeof agentFetch }) {
  const [snapshot, setSnapshot] = useState<ConsentSnapshot | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const pending = useRef(false);
  const refreshId = useRef(0);

  const refresh = useCallback(async () => {
    if (pending.current) return;
    const id = ++refreshId.current;
    setChecking(true);
    setNotice('');
    setError('');
    try {
      const result = await request<ConsentData>('atelier-codex');
      if (id !== refreshId.current) return;
      setSnapshot({ data: result, receivedAt: performance.now() });
    } catch (cause) {
      if (id === refreshId.current) setError(reportError(cause));
    } finally {
      if (id === refreshId.current) setChecking(false);
    }
  }, [request]);

  useEffect(() => {
    function refreshVisible() {
      if (document.visibilityState === 'visible') void refresh();
    }

    void refresh();
    window.addEventListener('focus', refreshVisible);
    window.addEventListener('pageshow', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      refreshId.current++;
      window.removeEventListener('focus', refreshVisible);
      window.removeEventListener('pageshow', refreshVisible);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [refresh]);

  useEffect(() => {
    if (!snapshot || !Number.isFinite(snapshot.data.serverNow)) return;
    const { data, receivedAt } = snapshot;
    const nextExpiry = data.children.reduce((next, { expiresAt, pikoExpires, levelsExpires }) => Math.min(next, expiresAt ?? Infinity, pikoExpires ?? Infinity, levelsExpires ?? Infinity), Infinity);
    if (!Number.isFinite(nextExpiry)) return;
    let timeout: number;
    function scheduleExpiryCheck() {
      const elapsed = performance.now() - receivedAt;
      const remaining = nextExpiry - data.serverNow - elapsed;
      timeout = remaining > maxTimeoutDelay
        ? window.setTimeout(scheduleExpiryCheck, maxTimeoutDelay)
        : window.setTimeout(() => void refresh(), Math.max(0, remaining));
    }
    scheduleExpiryCheck();
    return () => window.clearTimeout(timeout);
  }, [snapshot, refresh]);

  async function change(child: Child, action: 'allow' | 'revoke', scope?: 'piko' | 'levels' | 'scenes') {
    if (pending.current) return;
    pending.current = true;
    // A read started before this change may still contain the old consent.
    refreshId.current++;
    setChecking(false);
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const result = await request<ConsentData>('atelier-codex', { child: child.key, action, ...(scope && { [scope]: true }) });
      setSnapshot({ data: result, receivedAt: performance.now() });
      setConfirmation(null);
      const title = scope === 'levels' ? 'Accès aux parcours de Piko' : scope ? 'Accès à Piko' : 'Accès';
      if (scope === 'scenes') setNotice(`Écriture à Codex ${action === 'allow' ? 'activée' : 'désactivée'} pour ${child.name}.`);
      else setNotice(action === 'allow' ? `${title} autorisé pour ${child.name}.` : `${title} retiré pour ${child.name}.`);
    } catch (cause) {
      setError(reportError(cause));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const data = snapshot?.data;

  return <div className="space-y-4">
    <p>Quand votre enfant demande une proposition dans l’atelier, Précepteur envoie au serveur de votre famille le code ouvert et la consigne qu’il a écrite. Codex, une IA installée sur ce serveur, prépare la réponse. Cet envoi ne contient ni son nom, ni son profil, ni ses autres données. Demandez à votre enfant de ne pas écrire d’informations personnelles dans la consigne ou dans le code.</p>
    <p>Cette IA peut se tromper ou proposer un contenu inadapté. Relisez les propositions avec votre enfant.</p>
    <p role="status">{notice || (checking ? 'Vérification des accès…' : '')}</p>
    {error && <div role="alert">
      <p>{error}</p>
      {data && <p>Les accès affichés ne sont peut-être plus à jour.</p>}
      <Button variant="secondary" aria-label="Réessayer : vérifier les accès" onClick={() => void refresh()}>Réessayer</Button>
    </div>}
    {data && <>
      <p>{data.pikoConfigured !== undefined && 'À part l’écriture à Codex pour Piko, chaque accès demande votre accord. '}Une autorisation dure {data.grantDays} jours et peut être retirée à tout moment. Le retrait bloque les réponses futures. La famille dispose de {data.dailyLimit} demandes par jour.</p>
      {!data.configured && <p>L’Atelier Codex n’est pas disponible sur ce serveur pour le moment. Demandez à la personne qui a installé Précepteur.</p>}
      <ul className="space-y-3">{data.children.map(child => {
        const { expiresAt } = child;
        const active = expiresAt !== null;
        return <li key={child.key}>
          <Card className="space-y-3 p-4">
            <h2 className="font-semibold">{child.name}</h2>
            {child.scenesEnabled !== undefined && <div className="space-y-3 border-b border-line pb-4">
              <h3 className="font-semibold">Améliorer Piko en écrivant à Codex</h3>
              <p>{error || checking ? 'Dernier réglage connu : ' : ''}{child.scenesEnabled ? 'Activé.' : 'Désactivé.'}</p>
              <p>Votre enfant apprend à écrire des consignes à une IA. Il décrit une scène avec ses mots, regarde le résultat, puis précise sa demande.</p>
              <p>À chaque envoi, OpenAI reçoit la phrase de votre enfant (240 caractères au plus) et la scène en cours, avec l’abonnement ChatGPT du responsable. Le jeu refuse les phrases où il repère un prénom de la famille, une adresse ou un numéro. Ce contrôle ne repère pas tout. Précepteur n’enregistre pas la phrase.</p>
              <p>Codex ne répond jamais par un message. Il choisit seulement des actions dans une liste fixe. Votre enfant dispose de {data.sceneLimit} envois par jour.</p>
              <p>Vérifiez l’âge minimum prévu par les conditions d’OpenAI.</p>
              <Button variant="secondary" disabled={busy} onClick={() => void change(child, child.scenesEnabled ? 'revoke' : 'allow', 'scenes')}>
                {child.scenesEnabled ? 'Désactiver' : 'Activer'} l’écriture à Codex pour {child.name}</Button>
              <p>Ce réglage n’a pas de date de fin. Vous pouvez le changer à tout moment.</p>
            </div>}
            {data.pikoConfigured !== undefined && <h3 className="font-semibold">Atelier de programmation</h3>}
            {active ? <p>{error || checking ? 'Dernier accord connu jusqu’au' : 'Autorisé jusqu’au'} {expiryDate.format(expiresAt)}.</p> : <>
              <p>{error || checking ? 'Aucun accès connu.' : 'Accès désactivé.'}</p>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={confirmation === child.key} disabled={busy || !data.configured}
                  onChange={event => setConfirmation(event.target.checked ? child.key : null)} />
                <span>J’autorise {child.name} à transmettre le code ouvert et sa consigne au serveur familial depuis l’atelier, pendant {data.grantDays} jours.</span>
              </label>
            </>}
            <Button variant={active ? 'secondary' : 'primary'}
              disabled={busy || (!active && (confirmation !== child.key || !data.configured))}
              onClick={() => void change(child, active ? 'revoke' : 'allow')}>
              {active ? <>Retirer l’accès<span className="sr-only"> de {child.name}</span></> : `Autoriser ${child.name}`}
            </Button>
            {data.pikoConfigured !== undefined && <div className="space-y-3 border-t border-line pt-4">
              <h3>L’île de Piko · Réactions du personnage</h3>
              <p>À sa demande, le jeu envoie à OpenAI trois choix prédéfinis (action, mouvement et effet) avec l’abonnement ChatGPT du responsable. Aucun texte libre, nom ou résultat scolaire n’est inclus. La proposition est facultative et compte dans les demandes de la famille.</p>
              {child.pikoExpires ? <>
                <p>Accord jusqu’au {expiryDate.format(child.pikoExpires)}.</p>
                <Button variant="secondary" disabled={busy} onClick={() => void change(child, 'revoke', 'piko')}>Retirer l’accès à Piko pour {child.name}</Button>
              </> : data.pikoConfigured ? <>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={confirmation === 'piko:' + child.key} disabled={busy}
                    onChange={event => setConfirmation(event.target.checked ? 'piko:' + child.key : null)} />
                  <span>J’autorise {child.name} à envoyer les trois choix de Piko à OpenAI pendant {data.grantDays} jours.</span>
                </label>
                <Button disabled={busy || confirmation !== 'piko:' + child.key}
                  onClick={() => void change(child, 'allow', 'piko')}>Autoriser Piko pour {child.name}</Button>
              </> : <p>Les propositions de Piko ne sont pas disponibles sur ce serveur pour le moment.</p>}
            </div>}
            {child.levelsExpires !== undefined && <div className="space-y-3 border-t border-line pt-4">
              <h3>Les parcours de Piko</h3>
              <p>Votre enfant peut créer et jouer sans IA. Pour demander un plan à Codex, le serveur familial transmet à OpenAI uniquement la position de la perle, le nombre de rochers et la règle choisie. Le texte saisi et les parties ne sont pas envoyés. Ces demandes comptent aussi dans les demandes de la famille.</p>
              {child.levelsExpires ? <>
                <p>Accord jusqu’au {expiryDate.format(child.levelsExpires)}.</p>
                <Button variant="secondary" disabled={busy} onClick={() => void change(child, 'revoke', 'levels')}>Retirer l’accès aux parcours avec Codex pour {child.name}</Button>
              </> : data.pikoConfigured ? <>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={confirmation === 'levels:' + child.key} disabled={busy}
                    onChange={event => setConfirmation(event.target.checked ? 'levels:' + child.key : null)}/>
                  <span>J’autorise {child.name} à envoyer les trois choix du parcours à OpenAI pendant {data.grantDays} jours.</span>
                </label>
                <Button disabled={busy || confirmation !== 'levels:' + child.key}
                  onClick={() => void change(child, 'allow', 'levels')}>Autoriser les parcours avec Codex pour {child.name}</Button>
              </> : <p>Les parcours préparés avec Codex ne sont pas disponibles sur ce serveur pour le moment.</p>}
            </div>}
          </Card>
        </li>;
      })}</ul>
    </>}
  </div>;
}
