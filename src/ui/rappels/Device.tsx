'use client';
import { useEffect, useRef, useState } from 'react';
import { pushText } from '@/shared/reminders';
import { fingerprint } from './fingerprint';
import { Smartphone } from 'lucide-react';
import { Button } from '@/ui/kit';
import type { Control } from './useReminders';

function bytes(s: string) {
  return Uint8Array.from(
    atob(
      s
        .replaceAll('-', '+')
        .replaceAll('_', '/')
        .padEnd(Math.ceil(s.length / 4) * 4, '='),
    ),
    (ch) => ch.charCodeAt(0),
  );
}
function sameKey(sub: PushSubscription, publicKey: string) {
  const key = sub.options?.applicationServerKey;
  return !!key && new Uint8Array(key).toString() === bytes(publicKey).toString();
}
function deviceId(sub: PushSubscription) {
  return fingerprint(sub.endpoint);
}
export function Feedback({ control }: { control: Control }) {
  const result = useRef<HTMLDivElement>(null);
  const parentAction = control.panel?.person === 'parent' ? control.ack : 0;
  useEffect(() => {
    if (!parentAction || !result.current) return;
    result.current.focus({ preventScroll: true });
    result.current.scrollIntoView?.({ block: 'center', behavior: 'instant' });
  }, [parentAction]);
  if (control.error)
    return (
      <div ref={result} tabIndex={-1} role="alert" className="space-y-2 text-sm">
        <p>{control.error}</p>
        <Button size="sm" onClick={() => void control.refresh()}>
          Actualiser
        </Button>
      </div>
    );
  return control.message ? (
    <div ref={result} tabIndex={-1} role="status" className="text-sm font-semibold text-kelp">
      {control.message}
    </div>
  ) : null;
}
// Seule la confirmation de cet essai par le navigateur vaut réception.
// La réponse HTTP, elle, peut arriver avant ou après le message du worker.
function TestReminder({ control, ready, endpoint }: {
  control: Control;
  ready: ServiceWorkerRegistration;
  endpoint: string;
}) {
  const { tag, remainingMs = 0 } = control.panel?.pushTest ?? {};
  const [status, setStatus] = useState<'pending' | 'slow' | 'received' | 'opened' | 'blocked' | 'unknown'>('pending');
  const [waiting, setWaiting] = useState(remainingMs > 0);
  // Une actualisation du délai ne doit pas effacer un résultat déjà reçu.
  // Le composant est recréé pour chaque nouvel identifiant d’essai.
  const complete = useRef(false);
  useEffect(() => {
    if (!remainingMs) return;
    let active = true;
    const finish = (shown: boolean) => {
      if (!active || complete.current) return;
      complete.current = true;
      setStatus(shown ? 'received' : 'blocked');
    };
    const message = (event: MessageEvent) => {
      if (!tag || event.source !== ready.active || event.data?.type !== 'PUSH_TEST_RESULT') return;
      if (!active || event.data.tag !== tag || typeof event.data.shown !== 'boolean') return;
      if (event.data.opened === true && event.data.shown) {
        complete.current = true;
        setStatus('opened');
      } else finish(event.data.shown);
    };
    const check = async () => {
      if (!tag || !active) return;
      try {
        ready.active?.postMessage({ type: 'CHECK_PUSH_TEST', tag });
      } catch {
        // Une mise à jour peut avoir remplacé le worker pendant la vérification.
      }
      // Une ouverture peut suivre la réception, même après un retour sur cette page.
      if (complete.current) return;
      try {
        const notes = await ready.getNotifications({ tag });
        if (notes.some(n =>
          n.tag === tag && Number.isFinite(n.data?.testAt) && Math.abs(Date.now() - n.data.testAt) <= 60000
        )) finish(true);
      } catch {
        // Certains navigateurs n’exposent pas la liste. Le message du worker reste utilisable.
      }
    };
    const resume = () => { if (!document.hidden) void check(); };
    const worker = navigator.serviceWorker;
    worker.addEventListener('message', message);
    document.addEventListener('visibilitychange', resume);
    void check();
    const timers = [1000, 4000, 10000, 20000, 40000, 55000]
      .filter(ms => ms < remainingMs)
      .map(ms => window.setTimeout(check, ms));
    timers.push(window.setTimeout(() => {
      if (!complete.current) setStatus('slow');
    }, Math.max(0, remainingMs - 48000)));
    timers.push(window.setTimeout(() => {
      setWaiting(false);
      if (!complete.current) {
        setStatus('unknown');
        void check();
      }
    }, remainingMs));
    return () => {
      active = false;
      worker.removeEventListener('message', message);
      document.removeEventListener('visibilitychange', resume);
      timers.forEach(id => window.clearTimeout(id));
    };
  }, [tag, remainingMs, ready]);

  return <>
    <Button disabled={control.busy || waiting} size="sm"
      onClick={() => void control.run({ action: 'test', endpointId: endpoint })}>
      Tester sur cet appareil
    </Button>
    {remainingMs > 0 && <p role="status">
      {!tag ? 'Il faut attendre une minute entre deux essais.'
        : status === 'opened' ? 'Rappel d’essai ouvert sur cet appareil.'
        : status === 'received' ? 'Rappel d’essai reçu par ce navigateur. Cherche « Précepteur » dans tes notifications.'
        : status === 'blocked' ? 'Le navigateur n’a pas pu afficher le rappel. Vérifie les autorisations du site.'
        : status === 'pending' ? 'Vérification de la réception…'
        : status === 'slow' ? 'Le rappel peut prendre une minute. Tu peux quitter cet écran.'
        : 'Réception non confirmée. Vérifie les notifications du navigateur et de cet appareil avant de réessayer.'}
      {waiting && tag && (status === 'received' || status === 'blocked') && ' Nouvel essai possible après une minute.'}
    </p>}
    <details>
      <summary className="tap cursor-pointer py-2 font-semibold">Je ne vois pas le rappel</summary>
      <div className="space-y-2 pb-2">
        <p>Ouvre la liste des notifications de ton appareil. Le texte de l’essai est « {pushText.test} »</p>
        <p>
          Sur Android, Chrome peut masquer le texte sous « Spam potentiel ». Vérifie
          {control.panel?.person === 'child' ? ' avec un adulte ' : ' '}que l’adresse est
          bien <bdi className="break-all font-semibold">{window.location.host}</bdi> et que tu attends ce rappel.
          Dans ce cas seulement, choisis « Afficher la notification ».
        </p>
        <p>Si la liste est vide, vérifie le mode silencieux et les autorisations du site et du navigateur.</p>
      </div>
    </details>
  </>;
}

export function Device({ control }: { control: Control }) {
  const { panel: p, busy, run } = control;
  const [message, setMessage] = useState('');
  const [localId, setLocalId] = useState<string>();
  const current = !!localId && p?.endpointId === localId;
  const [working, work] = useState(false);
  const [ready, setReady] = useState<ServiceWorkerRegistration>();
  const capable =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'PushManager' in window &&
    'serviceWorker' in navigator;
  useEffect(() => {
    let alive = true;
    setLocalId(undefined);
    setReady(undefined);
    setMessage('');
    if (!capable || !p?.canSubscribe || !p.publicKey) return;
    const timeout = setTimeout(() => {
      if (alive) setMessage('Il faut fermer puis rouvrir Précepteur sur cet appareil pour terminer l’installation.');
    }, 10000);
    void navigator.serviceWorker.ready
      .then(async (r) => {
        const sub = await r.pushManager.getSubscription();
        const id = sub && (await deviceId(sub));
        clearTimeout(timeout);
        if (alive) {
          setReady(r);
          setMessage('');
          setLocalId(
            !!sub &&
              !!p.publicKey &&
              p.subscribed &&
              sameKey(sub, p.publicKey) &&
              !!id &&
              id === p.endpointId &&
              Notification.permission === 'granted'
              ? id
              : undefined,
          );
        }
      })
      .catch(() => {
        clearTimeout(timeout);
        if (alive) setMessage('Il faut fermer puis rouvrir Précepteur avant de réessayer.');
      });
    return () => {
      alive = false;
      clearTimeout(timeout);
    };
  }, [capable, p?.endpointId, p?.subscribed, p?.canSubscribe, p?.publicKey]);
  if (!p) return null;
  const link = async () => {
    if (!p.publicKey || !ready || working) return;
    work(true);
    setMessage('');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setMessage(
          'Les rappels restent dans Précepteur. Pour les recevoir, il faut autoriser les notifications dans les réglages de cet appareil.',
        );
        return;
      }
      let sub = await ready.pushManager.getSubscription();
      const key = bytes(p.publicKey);
      // Un refus 404/410 détache le serveur, mais Chrome peut encore renvoyer
      // l’ancienne inscription. La renouveler uniquement sur demande explicite.
      if (sub && (!p.subscribed || !sameKey(sub, p.publicKey))) {
        if (!(await sub.unsubscribe())) throw Error();
        sub = null;
      }
      sub ??= await ready.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const { endpoint, keys } = sub.toJSON();
      if (!endpoint || !keys?.auth || !keys.p256dh) throw Error();
      await run(
        {
          action: 'subscribe',
          previous: p.endpointId,
          sub: { endpoint, keys: { auth: keys.auth, p256dh: keys.p256dh } },
        },
        'Notifications activées. Tu peux envoyer un essai.',
      );
    } catch {
      setMessage('Impossible d’activer les notifications. Vérifie la connexion et les autorisations du navigateur.');
    } finally {
      work(false);
    }
  };
  const remove = async () => {
    if (
      !p.endpointId ||
      !(await run({ action: 'unsubscribe', endpointId: p.endpointId }, 'Notifications désactivées.'))
    )
      return;
    if (current && ready) {
      const sub = await ready.pushManager.getSubscription();
      if (sub && (await deviceId(sub)) === p.endpointId) await sub.unsubscribe();
    }
  };
  const deactivate = p.canSubscribe && p.endpointId && (
    <Button
      size="sm"
      variant="ghost"
      disabled={busy || working}
      onClick={() => void remove().catch(() => setMessage('Pour tout arrêter, il faut aussi bloquer les notifications du site dans le navigateur.'))}
    >
      {current ? 'Désactiver les notifications' : 'Confirmer la désactivation'}
    </Button>
  );
  return (
    <details className="border-t border-line">
      <summary className="tap cursor-pointer py-3 font-semibold">
        <Smartphone aria-hidden size={19} className="mr-2 inline" />
        Notifications sur cet appareil
      </summary>
      <div className="space-y-3 pb-3 text-sm">
        {p.subscribed && (
          <p>{current ? 'Activées sur cet appareil.' : 'Un appareil reçoit déjà les rappels de ce compte.'}</p>
        )}
        {p.endpointId && !p.subscribed && p.publicKey && (
          <p>Les notifications sont arrêtées. Il faut les réactiver sur cet appareil pour recevoir les prochains rappels.</p>
        )}
        {!p.canSubscribe ? (
          <p>Pour les recevoir, il faut ouvrir Précepteur sur son propre appareil, avec un compte relié à la famille.</p>
        ) : !p.publicKey ? (
          <p>Les rappels restent dans Précepteur. L’envoi sur cet appareil n’est pas encore prêt.</p>
        ) : !capable ? (
          <p>
            Sur iPhone, il faut ajouter Précepteur à l’écran d’accueil depuis Safari, puis ouvrir son icône. Sur Android,
            il faut utiliser Chrome et autoriser les notifications du site.
          </p>
        ) : current && ready && p.subscribed && p.endpointId ? (
          <TestReminder key={p.context + p.endpointId + (p.pushTest?.tag ?? (p.pushTest ? 'wait' : ''))} control={control} ready={ready} endpoint={p.endpointId} />
        ) : (
          <>
            <p>
              Un seul appareil personnel reçoit les rappels : celui-ci remplacera le précédent. L’écran verrouillé
              n’affiche aucun nom, aucun résultat et aucun titre de devoir.
            </p>
            <Button size="sm" disabled={busy || working || !ready} onClick={link}>
              {p.subscribed ? 'Utiliser cet appareil' : 'Activer sur cet appareil'}
            </Button>
          </>
        )}
        {current
          ? deactivate
          : deactivate && (
              <details key={p.endpointId}>
                <summary className="tap cursor-pointer py-3 font-semibold">Désactiver les rappels sur l’autre appareil</summary>
                <p>L’appareil relié à ce compte ne recevra plus de rappels.</p>
                {deactivate}
              </details>
            )}
        {message && <p role="status">{message}</p>}
      </div>
    </details>
  );
}
