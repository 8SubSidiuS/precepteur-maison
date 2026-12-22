'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/ui/kit';
import type { EcranObserve } from './EcranPrecedent';
import { isResponse, limits, type Item, type Request } from './protocol';

type PreviewState =
  | { kind: 'loading'; items: Item[] | null }
  | { kind: 'ready'; items: Item[]; source: string; focusDansVue: boolean }
  | { kind: 'stopped'; items: Item[] | null; source: string; text: string; focusMessage?: boolean; ligne?: number };

const loading: PreviewState = { kind: 'loading', items: null };

interface PreviewProps {
  source: string;
  onShowLine?: (line: number) => void;
  onCopyAtLine?: (line: number) => void;
  comparaison?: { cible: 'envoi' | 'proposition'; lancer: (ecran: EcranObserve) => void };
}

export function Preview({ source, onShowLine, onCopyAtLine, comparaison }: PreviewProps) {
  const [state, setState] = useState<PreviewState>(loading);
  const transport = useRef<{
    send: (request: Request) => void;
    stop: (fromKeyboard: boolean) => void;
    enCours: () => boolean;
  } | null>(null);

  const apercu = useRef<HTMLElement>(null);
  const objets = useRef<HTMLDivElement>(null);
  const stopMessage = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    if (state.kind === 'stopped' && state.focusMessage &&
      (document.activeElement === document.body || apercu.current?.contains(document.activeElement))) {
      stopMessage.current?.focus();
    }
    if (state.kind === 'ready' && state.focusDansVue && document.activeElement === document.body) {
      apercu.current?.focus({ preventScroll: true });
    }
  }, [state]);

  useEffect(() => {
    if (source.length > limits.source) {
      setState({ kind: 'stopped', items: null, source, text: `Ton programme est trop long : ${limits.source} caractères au maximum. Raccourcis-le, puis relance-le.` });
      return;
    }
    let worker: Worker;
    try {
      // Le script généré contient le Worker et le WASM. Le hash de build évite un cache désynchronisé.
      const version = process.env.NEXT_PUBLIC_SW_VERSION ?? 'dev';
      worker = new Worker(`/atelier-codex/sandbox.js?v=${encodeURIComponent(version)}`);
    } catch {
      setState({ kind: 'stopped', items: null, source, text: 'Ton navigateur ne peut pas ouvrir l’aperçu. Ton code n’a pas changé. Recharge la page, puis réessaie.' });
      return;
    }
    setState(loading);
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let items: Item[] | null = null;
    const settle = () => {
      clearTimeout(timer);
      timer = undefined;
    };
    const dispose = () => {
      if (!active) return;
      active = false;
      settle();
      worker.terminate();
    };
    const focusDansVue = () => Boolean(objets.current?.contains(document.activeElement));
    const stop = (text: string, focusMessage = false, numero?: number) => {
      if (!active) return;
      dispose();
      setState({ kind: 'stopped', text, items, source, focusMessage: focusMessage || Boolean(apercu.current?.contains(document.activeElement)), ligne: numero });
    };
    const send = (request: Request) => {
      if (!active || timer !== undefined) return;
      setState({ kind: 'loading', items });
      timer = setTimeout(() => stop('Ton programme met trop de temps à répondre. Cherche une boucle qui ne s’arrête jamais, puis relance-le.'), request.kind === 'run' ? limits.startupMs : limits.actionMs);
      try {
        worker.postMessage(request);
      } catch {
        stop('L’aperçu ne répond plus. Relance ton programme pour réessayer.');
      }
    };
    const failure = () => stop('L’aperçu s’est arrêté. Relance ton programme pour réessayer.');
    worker.onerror = failure;
    worker.onmessageerror = failure;
    worker.onmessage = (event: MessageEvent<unknown>) => {
      if (!active) return;
      if (timer === undefined || !isResponse(event.data)) {
        failure();
        return;
      }
      settle();
      if (event.data.kind === 'error') {
        const numero = event.data.line;
        const valide = typeof numero === 'number' && Number.isSafeInteger(numero) && numero >= 1 &&
          numero <= source.split(/\r\n|[\r\n\u2028\u2029]/).length;
        stop(event.data.text, false, valide ? numero : undefined);
        return;
      }
      items = event.data.items;
      setState({ kind: 'ready', items, source, focusDansVue: focusDansVue() });
    };
    transport.current = { send, stop: fromKeyboard => stop('Tu as arrêté ton programme.', fromKeyboard), enCours: () => timer !== undefined };
    send({ kind: 'run', source });
    return () => {
      dispose();
      transport.current = null;
    };
  }, [source]);

  const available = state.kind === 'ready';
  const observable = state.kind !== 'loading' && state.source === source;
  const ligne = state.kind === 'stopped' && observable ? state.ligne : undefined;
  const act = (id: number, value?: string) => {
    if (available) transport.current?.send({ kind: 'action', id, value });
  };

  function comparer() {
    if (!comparaison || !observable || transport.current?.enCours()) return;
    const items = state.items?.map(({ kind, text }) => ({ kind, text })) ?? null;
    const ecran: EcranObserve = { items };
    if (state.kind === 'stopped') {
      ecran.diagnostic = ligne === undefined ? { text: state.text } : { text: state.text, line: ligne };
    }
    comparaison.lancer(ecran);
  }

  return (
    <section ref={apercu} tabIndex={-1} aria-label="L’écran de ma création" className="min-w-0 space-y-3 rounded-card border border-line bg-raised p-4">
      {state.kind !== 'stopped' && <Button size="sm" variant="ghost" onClick={event => transport.current?.stop(event.detail === 0)}>Arrêter le programme</Button>}
      {state.kind === 'stopped' && (
        <>
          <p ref={stopMessage} role="alert" tabIndex={-1} className="reading break-words text-ink">
            {ligne === undefined ? state.text : <>Ligne {ligne}. {state.text}</>}
          </p>
          {ligne !== undefined && (onShowLine || onCopyAtLine) && (
            <div className="flex flex-wrap gap-2">
              {onShowLine && <Button size="sm" variant="secondary" onClick={() => onShowLine(ligne)}>Voir la ligne {ligne}</Button>}
              {onCopyAtLine && <Button size="sm" variant="secondary" onClick={() => onCopyAtLine(ligne)}>Corriger dans une copie</Button>}
            </div>
          )}
        </>
      )}
      <p role="status" className="text-sm text-ink-soft">
        {state.kind === 'loading' ? 'Programme en cours…'
          : state.kind === 'ready' && state.items.length === 0 ? 'Ton écran est vide. Essaie app.text pour y écrire.'
          : ''}
      </p>
      <div ref={objets} aria-busy={state.kind === 'loading'} className="space-y-3">
        {state.items?.map(item => {
          if (item.kind === 'text') return <p key={item.id} className="reading whitespace-pre-wrap break-words text-ink">{item.text}</p>;
          if (item.kind === 'button') return (
            <Button key={item.id} variant="secondary" aria-disabled={!available} onClick={() => act(item.id)}>
              <span className="min-w-0 break-words">{item.text}</span>
            </Button>
          );
          return <Input key={item.id} label={item.text} available={available} onSubmit={value => act(item.id, value)} />;
        })}
      </div>
      {comparaison && (
        <Button size="sm" variant="secondary" disabled={!observable} onClick={comparer}>
          {comparaison.cible === 'envoi' ? 'Comparer en lançant le code envoyé' : 'Comparer en lançant la proposition'}
        </Button>
      )}
    </section>
  );
}

function Input({ label, available, onSubmit }: { label: string; available: boolean; onSubmit: (value: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <form className="space-y-2" onSubmit={event => {
      event.preventDefault();
      if (available && value.trim()) onSubmit(value.trim().slice(0, limits.input));
    }}>
      <label className="block space-y-1 break-words text-ink">
        <span>{label}</span>
        <input
          autoComplete="off"
          maxLength={limits.input}
          readOnly={!available}
          className="block min-h-11 w-full min-w-0 rounded-card border border-line bg-surface p-2 text-ink"
          value={value}
          onChange={event => setValue(event.target.value)}
        />
      </label>
      <Button type="submit" size="sm" aria-disabled={!available || !value.trim()}>
        Valider <span className="sr-only">{label}</span>
      </Button>
    </form>
  );
}
