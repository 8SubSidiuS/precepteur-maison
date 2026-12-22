'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { generateHardwareSource, hardwareProgramFingerprint, type HardwareProgram } from '@/engines/hardware';
import { Button } from '@/ui/kit';
import { MakeCodeBridge, MAKECODE_EDITOR_URL, type MakeCodeBridgeState } from './makecodeBridge';
import { errorMessage } from '@/shared/errorMessage';

function saveSource(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function MakeCodePanel({ program, beforeOpen }: { program: HardwareProgram; beforeOpen: () => Promise<void> }) {
  // A changed program deliberately closes the old editor: it cannot silently transfer an old version.
  return <EditorSession key={hardwareProgramFingerprint(program)} program={program} beforeOpen={beforeOpen} />;
}
function EditorSession({ program, beforeOpen }: { program: HardwareProgram; beforeOpen: () => Promise<void> }) {
  const generated = generateHardwareSource(program);
  const [opened, setOpened] = useState(false), [opening, setOpening] = useState(false), [state, setState] = useState<MakeCodeBridgeState>('loading');
  const [bridgeReady, setBridgeReady] = useState(false);
  const [note, setNote] = useState('');
  const bridge = useRef<MakeCodeBridge | null>(null), alive = useRef(true);
  const frameLoaded = useRef(false);
  const mountEditor = useCallback((frame: HTMLIFrameElement | null) => {
    bridge.current?.dispose(); bridge.current = null; frameLoaded.current = false;
    if (!frame) return;
    setBridgeReady(false);
    // Navigation and listener installation share this synchronous turn, before any load/message event.
    // Read contentWindow after setting src, including DOM environments that replace its wrapper.
    frame.src = MAKECODE_EDITOR_URL;
    if (frame.contentWindow) bridge.current = new MakeCodeBridge({
      targetWindow: frame.contentWindow,
      onState: state => { if (alive.current) { if (state === 'ready') setBridgeReady(true); setState(state); } },
      onError: message => { if (alive.current) setNote(frameLoaded.current ? message : 'MakeCode ne s’est pas ouvert. Ton projet est gardé. Touche « Fermer MakeCode et garder mon projet », puis réessaie. Tu peux aussi lire « Si MakeCode ne s’ouvre pas », plus bas.'); },
    });
  }, []);
  useEffect(() => { alive.current = true; return () => { alive.current = false; bridge.current?.dispose(); }; }, []);
  useEffect(() => {
    if (!opened) return;
    const timer = window.setTimeout(() => {
      if (!bridge.current) { setState('error'); setNote('MakeCode ne s’est pas ouvert. Ton projet est gardé. Touche « Fermer MakeCode et garder mon projet », puis réessaie. Tu peux aussi lire « Si MakeCode ne s’ouvre pas », plus bas.'); }
    }, 30_000);
    return () => window.clearTimeout(timer);
  }, [opened]);
  const close = () => { bridge.current?.dispose(); bridge.current = null; setBridgeReady(false); setOpened(false); setNote(''); };
  if (!generated.valid) return <p role="alert">{generated.error.message}</p>;
  return <section className="space-y-3 rounded-card border border-line bg-raised p-4">
    <h2 className="font-display text-xl">Préparer la carte avec MakeCode</h2>
    <p className="text-sm text-ink-soft">MakeCode est un site de Microsoft. Il prépare ton programme pour la carte. Il faut Internet. Précepteur lui envoie seulement le programme des 25 lumières, jamais ton prénom ni ton carnet.</p>
    {!opened ? <Button variant="primary" disabled={opening} onClick={() => {
      setOpening(true); setBridgeReady(false); setState('loading'); setNote('');
      void beforeOpen().then(() => { if (alive.current) setOpened(true); }).catch(e => { if (alive.current) setNote(errorMessage(e, 'Ton programme n’a pas pu être enregistré. MakeCode ne s’est pas ouvert. Réessaie.')); }).finally(() => { if (alive.current) setOpening(false); });
    }}>Sauvegarder puis ouvrir MakeCode</Button> : <>
      <p role="status">{state === 'loading' ? 'Chargement de MakeCode…' : state === 'ready' ? 'MakeCode est ouvert. Touche « Ouvrir ce programme dans MakeCode ».' : state === 'importing' ? 'Ouverture du programme dans MakeCode…' : state === 'imported' ? 'Ton programme est ouvert dans MakeCode. Il n’est pas encore sur la carte.' : 'MakeCode n’a pas répondu. Réessaie.'}</p>
      <div className="flex flex-wrap gap-2"><Button disabled={!bridge.current || !bridgeReady || !['ready', 'imported', 'error'].includes(state)} onClick={() => { setNote(''); void bridge.current?.importProject(generated.value.files).catch(e => { if (alive.current) setNote(e.message); }); }}>Ouvrir ce programme dans MakeCode</Button><Button variant="ghost" onClick={close}>Fermer MakeCode et garder mon projet</Button></div>
      <iframe ref={mountEditor} className="h-[680px] w-full rounded-xl border-2 border-line bg-white" title="Éditeur officiel MakeCode pour micro:bit" allow="usb" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms allow-downloads allow-popups" onLoad={() => { frameLoaded.current = true; bridge.current?.probe(); }} />
      <p className="text-sm">Dans MakeCode, choisis « Télécharger », puis suis ses indications pour brancher la carte. Le navigateur te demandera la permission d’utiliser la carte. Tant que tu n’as pas fait « Télécharger », la carte garde son ancien programme.</p>
      <p className="text-sm">Pour modifier ton programme, reviens à « Mon programme ». Si tu changes le programme dans MakeCode, ces changements ne reviennent pas dans Précepteur. Ils sont perdus quand tu fermes MakeCode.</p>
    </>}
    {note && <p role="alert">{note}</p>}
    <details className="rounded-xl border border-line px-3 py-1.5"><summary className="tap flex min-h-11 cursor-pointer items-center text-sm font-medium">Si MakeCode ne s’ouvre pas</summary><div className="mt-2 space-y-3 pb-2 text-sm">
      <p>Ton programme reste ici. Avec un adulte, tu peux aussi suivre ces étapes :</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>Télécharge le code avec le bouton plus bas. C’est le texte de ton programme, dans un fichier nommé main.ts.</li>
        <li>Ouvre <a className="tap inline-flex min-h-11 items-center underline" href="https://makecode.microbit.org/" target="_blank" rel="noopener noreferrer">MakeCode dans un autre onglet</a> et crée un projet JavaScript.</li>
        <li>Ouvre le fichier main.ts. Copie son contenu dans ce projet.</li>
      </ol>
      <p>Ne copie pas main.ts directement sur la carte : elle ne sait pas le lire. C’est MakeCode qui prépare le fichier pour elle.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => saveSource(generated.value.files['main.ts'], 'main.ts')}>Télécharger le code (main.ts)</Button>
        <Button size="sm" onClick={() => saveSource(generated.value.files['pxt.json'], 'pxt.json')}>Télécharger les réglages (pxt.json)</Button>
      </div>
      <pre className="max-h-72 overflow-auto rounded bg-surface p-3 text-xs" tabIndex={0} aria-label="Code du programme pour MakeCode">{generated.value.files['main.ts']}</pre>
      <p className="text-xs text-ink-soft">Pour l’adulte qui aide : ce code a été écrit par Précepteur, version {generated.value.compilerVersion}. MakeCode a son propre numéro de version, dans son menu « À propos ».</p>
    </div></details>
  </section>;
}
