'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { isSyncChildKey } from '@/stores/syncRecipients';
import { familyFetch } from '@/ui/famille/shared-client';
import { AgentHttpError } from '@/ui/agent/client';
import type { Panel, Person } from '@/shared/reminders';
import type { Command } from '@/server/reminders/store';

type Result = Panel | { off: true };

// Rester sur le même avis, même lorsqu’une réponse à une action redessine l’écran.
function path(person: Person, query = new URLSearchParams()) {
  const receipt = new URLSearchParams(window.location.search).get('avis');
  if (person === 'child' && receipt && /^[a-zA-Z0-9_-]{28}$/.test(receipt)) query.set('avis', receipt);
  return 'notifications' + (query.size ? '?' + query : '');
}
export function useReminderChild() {
  const profile = useFamilyStore(selectActiveProfile);
  return profile && !profile.demo && isSyncChildKey(profile.syncChildKey) ? profile.syncChildKey : null;
}
export function useReminders(child: string | null, person: Person, activity?: 'study' | 'home') {
  const [view, setView] = useState<Panel>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [off, setOff] = useState(false);
  const [ack, setAck] = useState(0);
  const seq = useRef(0);
  const writing = useRef(false);
  const reading = useRef<number | null>(null);
  const liveContext = useRef<string | undefined>(undefined);
  const panel = view?.child === child && view.person === person ? view : undefined;
  const refresh = useCallback(
    async (notice = '') => {
      if (!child || writing.current || document.hidden || reading.current === seq.current) return;
      const run = ++seq.current;
      reading.current = run;
      try {
        const query = new URLSearchParams({ person, child });
        if (activity === 'study') query.set('mode', 'aide');
        const data = await familyFetch<Result>(path(person, query));
        if (run !== seq.current) return;
        if ('off' in data) {
          setMessage('');
          setError('');
          setOff(true);
          setView(undefined);
          return;
        }
        if (data.person !== person || data.child !== child) throw Error();
        setView(data);
        setOff(false);
        setMessage('');
        setError(notice);
        // Une action refusée doit rester visible après la relecture automatique.
        if (notice) setAck(run);
      } catch (e) {
        if (run !== seq.current) return;
        setView(undefined);
        setMessage('');
        setError(
          e instanceof AgentHttpError ? e.message
            : person === 'parent' ? 'La connexion est coupée. Réessayez quand vous serez en ligne.'
              : 'La connexion est coupée. Réessaie quand tu seras en ligne.',
        );
      } finally {
        if (reading.current === run) reading.current = null;
      }
    },
    [child, person, activity],
  );
  useEffect(() => {
    setView(undefined);
    setAck(0);
    setError('');
    setMessage('');
    setOff(false);
    setBusy(false);
    writing.current = false;
    void refresh();
    const hide = () => {
      seq.current++;
      writing.current = false;
      setBusy(false);
      setView(undefined);
      setMessage('');
    };
    const show = () => {
      if (!document.hidden) void refresh();
      else if (person === 'parent') hide();
    };
    document.addEventListener('visibilitychange', show);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    window.addEventListener('online', show);
    return () => {
      seq.current++;
      document.removeEventListener('visibilitychange', show);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
      window.removeEventListener('online', show);
    };
  }, [refresh, person]);
  const context = panel?.context;
  // Dès que les boutons sont cliquables, même le premier clic doit retrouver
  // le contexte affiché. Une ancienne action reste bloquée dès le changement.
  useLayoutEffect(() => {
    liveContext.current = context;
    return () => {
      liveContext.current = undefined;
    };
  }, [context]);
  const asking = !!panel?.request;
  const interrupted = !!error && !context;
  useEffect(() => {
    if (!child || off || (!context && !interrupted)) return;
    const timer = setInterval(
      () => void refresh(),
      interrupted ? 30000 : asking ? 8000 : person === 'parent' ? 30000 : 60000,
    );
    return () => clearInterval(timer);
  }, [asking, child, context, person, refresh, interrupted, off]);
  useEffect(() => {
    if (!child || !activity || !context || person !== 'child') return;
    function pulse() {
      if (document.hidden || !document.hasFocus()) return;
      void familyFetch('notifications', {
        context,
        child,
        person,
        command: { action: 'presence', working: activity === 'study' },
      }).catch(() => {});
    }
    pulse();
    const timer = setInterval(pulse, 60000);
    window.addEventListener('focus', pulse);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', pulse);
    };
  }, [activity, context, child, person]);
  const run = async (command: Command, confirmation = '') => {
    if (!context || liveContext.current !== context || writing.current) return false;
    writing.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    const nonce = ++seq.current;
    try {
      const data = await familyFetch<Result>(path(person), { context, person, child, command });
      if (nonce !== seq.current) return false;
      if ('off' in data) {
        setView(undefined);
        setOff(true);
        return false;
      }
      if (data.context !== context || data.child !== child || data.person !== person) {
        setView(undefined);
        setError('Le profil a changé. Il faut recharger la page.');
        return false;
      }
      setView(data);
      setMessage(confirmation);
      if (command.action !== 'prefs' && command.action !== 'settings') setAck(nonce);
      return true;
    } catch (e) {
      if (nonce === seq.current) {
        if (e instanceof AgentHttpError && [409, 410].includes(e.status)) {
          writing.current = false;
          setBusy(false);
          await refresh(e.message);
          return false;
        }
        if (e instanceof AgentHttpError && [401, 403].includes(e.status)) setView(undefined);
        setAck(nonce);
        setError(
          e instanceof AgentHttpError
            ? e.message
            : person === 'parent' ? 'L’envoi n’est pas confirmé. Vérifiez votre connexion à Internet, puis rechargez la page.'
              : 'Je ne sais pas si l’envoi a marché. Vérifie ta connexion à Internet, puis recharge la page.',
        );
      }
      return false;
    } finally {
      if (nonce === seq.current) {
        writing.current = false;
        setBusy(false);
      }
    }
  };
  return { panel, run, refresh, busy, off, message, error, ack };
}
export type Control = ReturnType<typeof useReminders>;
