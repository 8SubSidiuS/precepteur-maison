import type { MakeCodeFiles } from '@/engines/hardware/types';

export const MAKECODE_ORIGIN = 'https://makecode.microbit.org';
// Controller 1 keeps MakeCode's own WebUSB flow. Controller 2 delegates deployment to the host.
export const MAKECODE_EDITOR_URL = `${MAKECODE_ORIGIN}/?controller=1&lang=fr`;
export type MakeCodeBridgeState = 'loading' | 'ready' | 'importing' | 'imported' | 'error';

type Options = {
  targetWindow: Window;
  onState: (state: MakeCodeBridgeState) => void;
  onError: (message: string) => void;
  timeoutMs?: number;
};
type PendingImport = { id: string; resolve: () => void; reject: (error: Error) => void };
let sequence = 0;

function checkedFiles(files: MakeCodeFiles): MakeCodeFiles {
  if (!files || typeof files !== 'object' || Object.keys(files).length !== 2 ||
    !Object.hasOwn(files, 'main.ts') || !Object.hasOwn(files, 'pxt.json') ||
    typeof files['main.ts'] !== 'string' || !files['main.ts'].trim() || files['main.ts'].length > 65_536 ||
    typeof files['pxt.json'] !== 'string' || files['pxt.json'].length > 4_096) {
    throw new Error('Ton programme ne peut pas s’ouvrir dans MakeCode. Reviens à « Mon programme » et vérifie tes dessins.');
  }
  let config: unknown;
  try { config = JSON.parse(files['pxt.json']); } catch { throw new Error('Ton programme n’a pas pu être préparé pour MakeCode. Recharge la page, puis réessaie.'); }
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Ton programme n’a pas pu être préparé pour MakeCode. Recharge la page, puis réessaie.');
  const value = config as Record<string, unknown>;
  if (Object.keys(value).some((key) => !['name', 'description', 'dependencies', 'files', 'preferredEditor'].includes(key)) ||
    value.name !== 'precepteur-microbit' ||
    (value.description !== undefined && value.description !== 'Atelier lumineux autonome de Précepteur') ||
    value.preferredEditor !== 'tsprj' ||
    !Array.isArray(value.files) || value.files.length !== 1 || value.files[0] !== 'main.ts' ||
    !value.dependencies || typeof value.dependencies !== 'object' || Array.isArray(value.dependencies) ||
    Object.keys(value.dependencies).length !== 1 || (value.dependencies as Record<string, unknown>).core !== '*') {
    throw new Error('Seul le programme lumineux préparé par cet atelier peut être ouvert dans MakeCode.');
  }
  return { 'main.ts': files['main.ts'], 'pxt.json': files['pxt.json'] };
}

/** Imports generated files only. No bridge state claims compilation, USB transfer or physical operation. */
export class MakeCodeBridge {
  private currentState: MakeCodeBridgeState = 'loading';
  private ready = false;
  private disposed = false;
  private pending: PendingImport | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly timeoutMs: number;

  constructor(private readonly options: Options) {
    this.timeoutMs = options.timeoutMs ?? 30_000;
    window.addEventListener('message', this.receive);
    options.onState('loading');
    this.timer = setTimeout(() => this.fail('MakeCode ne répond pas. Ton programme est gardé. Réessaie, ou continue avec « Ma simulation ».'), this.timeoutMs);
    this.probe();
  }

  get state(): MakeCodeBridgeState { return this.currentState; }

  /** Also call on iframe load: its first ready message may precede the listener. */
  probe(): void {
    if (this.disposed || this.ready) return;
    try { this.options.targetWindow.postMessage({ type: 'iframeclientready' }, MAKECODE_ORIGIN); }
    catch { this.fail('MakeCode ne peut pas être chargé. Ton programme reste dans cet atelier.'); }
  }

  /** Files must come from generateHardwareSource, never from an editable code field or profile. */
  importProject(files: MakeCodeFiles): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('La fenêtre MakeCode est fermée.'));
    if (!this.ready) return Promise.reject(new Error('Attends que MakeCode soit prêt avant d’ouvrir le programme.'));
    if (this.pending) return Promise.reject(new Error('Un programme est déjà en cours d’ouverture dans MakeCode.'));
    let text: MakeCodeFiles;
    try { text = checkedFiles(files); } catch (error) { return Promise.reject(error); }
    return new Promise((resolve, reject) => {
      const id = `precepteur-import-${++sequence}`;
      this.pending = { id, resolve, reject };
      this.setState('importing');
      this.timer = setTimeout(() => this.fail('MakeCode n’a pas répondu. Ton programme n’est sans doute pas encore sur la carte. Tu peux réessayer.'), this.timeoutMs);
      try {
        this.options.targetWindow.postMessage({ type: 'pxteditor', action: 'importproject', id, response: true, project: { text } }, MAKECODE_ORIGIN);
      } catch {
        this.fail('Le programme n’a pas pu être envoyé à MakeCode. Il est conservé dans cet atelier.');
      }
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('message', this.receive);
    clearTimeout(this.timer);
    const pending = this.pending;
    this.pending = null;
    pending?.reject(new Error('MakeCode a été fermé avant d’avoir ouvert ton programme.'));
  }

  private readonly receive = (event: MessageEvent): void => {
    if (this.disposed || event.origin !== MAKECODE_ORIGIN || event.source !== this.options.targetWindow) return;
    const data: unknown = event.data;
    if (!data || typeof data !== 'object') return;
    const message = data as Record<string, unknown>;
    if (message.type === 'pxthost' && message.response === true && typeof message.id === 'string' && message.id.length <= 200 &&
      typeof message.action === 'string' && ['workspacesync', 'workspaceloaded', 'workspacereset'].includes(message.action)) {
      // Controller 1 uses an in-memory editor workspace. Acknowledge its lifecycle,
      // without returning profile data or persisting arbitrary edits made in MakeCode.
      try {
        this.options.targetWindow.postMessage({
          type: 'pxthost', id: message.id, action: message.action, success: true,
          ...(message.action === 'workspacesync' ? { projects: [] } : {}),
        }, MAKECODE_ORIGIN);
      } catch { this.fail('MakeCode n’arrive pas à démarrer. Ton programme reste dans cet atelier. Ferme MakeCode, puis réessaie.'); }
      return;
    }
    if (message.type === 'iframeclientready') {
      // A timeout cannot be undone by a late ready notification: remount to retry loading.
      if (this.ready || this.currentState !== 'loading') return;
      clearTimeout(this.timer);
      this.ready = true;
      this.setState('ready');
      return;
    }
    if (message.type !== 'pxteditor' || !this.pending || message.id !== this.pending.id) return;
    // Official acknowledgements omit action (PXT 13.0.9); if supplied, it must match.
    if (message.action !== undefined && message.action !== 'importproject') return;
    if (message.success === false) { this.fail('MakeCode n’a pas ouvert ce programme. Il est conservé dans cet atelier.'); return; }
    if (message.success !== true) return;
    clearTimeout(this.timer);
    const pending = this.pending;
    this.pending = null;
    this.setState('imported');
    pending.resolve();
  };

  private setState(state: MakeCodeBridgeState): void {
    this.currentState = state;
    if (!this.disposed) this.options.onState(state);
  }

  private fail(message: string): void {
    if (this.disposed) return;
    clearTimeout(this.timer);
    const pending = this.pending;
    this.pending = null;
    this.setState('error');
    this.options.onError(message);
    pending?.reject(new Error(message));
  }
}
