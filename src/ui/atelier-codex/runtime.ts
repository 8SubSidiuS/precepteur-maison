import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import {
  DefaultIntrinsics, newQuickJSWASMModuleFromVariant,
  type QuickJSHandle, type QuickJSWASMModule,
} from 'quickjs-emscripten-core';
import { limits, type Item, type Request, type Response } from './protocol';

const MEMORY_BYTES = 8 * 1024 * 1024;
const STACK_BYTES = 128 * 1024;
const TURN_MS = 200;
const INTERRUPT_CHECKS = 1_000;
const MAX_JOBS = 40;
const MAX_VIEW_CHANGES_PER_TURN = 80;
const TIMEOUT = 'Ton programme met trop de temps à répondre. Cherche une boucle qui ne s’arrête jamais, puis relance-le.';
const UNKNOWN_ERROR = 'Ton programme s’est arrêté sur une erreur. Relis ton dernier changement, puis relance-le.';
type Diagnostic = { text: string; line?: number };

function explainError(name: string, message: string): string {
  if (name === 'SyntaxError') {
    if (message === 'unexpected end of string') return 'Relis ton programme. Vérifie que ton texte commence et finit par le même type de guillemet.';
    if (message === "expecting ']'") return 'Relis ton programme. Il manque peut-être un crochet fermant « ] ».';
    if (message === "unexpected token in expression: ';'") return 'Relis ton programme. Il manque quelque chose avant le point-virgule « ; ».';
    if (message === 'invalid redefinition of lexical identifier') return 'Le même nom est créé deux fois, avec « let » ou « const ». Retrouve les deux lignes, puis change l’un des deux noms.';
    if (message === "expecting ')'") return 'Relis ton programme. Il manque peut-être une parenthèse fermante « ) ».';
    if (message === "expecting '}'") return 'Relis ton programme. Il manque peut-être une accolade fermante « } ».';
    return 'Relis ton programme. Vérifie les parenthèses, les accolades et les guillemets.';
  }
  if (name === 'ReferenceError') {
    const identifiant = /^'([$_\p{ID_Start}][$_\p{ID_Continue}]{0,39})' is not defined$/u.exec(message)?.[1];
    return identifiant
      ? `Ton programme ne connaît pas le nom « ${identifiant} ». Vérifie son orthographe. Vérifie aussi que tu l’as créé plus haut dans ton code.`
      : 'Ton programme utilise un nom trop tôt. Vérifie qu’il est bien écrit et créé plus haut dans ton code.';
  }
  if (name === 'TypeError') {
    if (message === 'not a function' || message === 'not a constructor') {
      return 'Tu as mis des parenthèses « ( ) » après un nom qui n’est pas une commande. Vérifie le nom juste avant les parenthèses.';
    }
    if (/^cannot (?:read|set) property .* of (?:null|undefined)$/.test(message)) {
      return 'Ton programme cherche quelque chose dans une valeur vide. Vérifie ce qui est écrit juste avant le point « . ».';
    }
    if (message.endsWith(' is read-only')) return 'Cette valeur ne peut pas changer. Si tu l’as créée avec « const », écris « let » à la place.';
    return 'Une commande a reçu une valeur qu’elle ne sait pas utiliser. Vérifie ce que tu lui donnes.';
  }
  if (name === 'InternalError' && message === 'out of memory') return 'Ton programme prend trop de place en mémoire. Essaie avec moins de données.';
  if (name === 'InternalError' && message === 'stack overflow') return 'Une fonction s’appelle elle-même trop de fois. Cherche laquelle, puis vérifie ce qui l’arrête.';
  if (name === 'RangeError') return 'Un nombre de ton programme ne convient pas. Il est peut-être trop grand ou trop petit. Vérifie les nombres que tu utilises.';
  // Les autres messages du moteur sont en anglais : l’enfant n’en ferait rien.
  if (name === 'InternalError' || name === 'URIError' || name === 'EvalError') return UNKNOWN_ERROR;
  return message ? `Relis ton programme. ${message}` : UNKNOWN_ERROR;
}

export const loadEngine = () => newQuickJSWASMModuleFromVariant(variant);

export function createSession(engine: QuickJSWASMModule) {
  const runtime = engine.newRuntime();
  runtime.setMemoryLimit(MEMORY_BYTES);
  runtime.setMaxStackSize(STACK_BYTES);
  const vm = runtime.newContext({ intrinsics: { ...DefaultIntrinsics, Date: false } });
  const callbacks = new Map<number, QuickJSHandle>();
  let items: Item[] = [];
  let sequence = 0;
  let actions = 0;
  let changes = 0;
  let deadline = 0;
  let checks = 0;
  let exceeded = false;
  let terminalError = '';
  let started = false;
  let sourceLines = 0;
  let closed = false;
  runtime.setInterruptHandler(() => {
    exceeded ||= ++checks > INTERRUPT_CHECKS || performance.now() > deadline;
    return exceeded;
  });

  function releaseCallbacks() {
    for (const callback of callbacks.values()) callback.dispose();
    callbacks.clear();
  }

  function viewChange() {
    if (++changes > MAX_VIEW_CHANGES_PER_TURN) {
      terminalError = 'Ton programme change trop de choses à l’écran d’un seul coup. Fais-en moins à la fois.';
      throw new Error(terminalError);
    }
  }

  function addItem(kind: Item['kind'], text: string, callback?: QuickJSHandle) {
    viewChange();
    if (items.length >= limits.items) {
      terminalError = 'Ton écran est plein. Tu peux appeler app.clear() pour le vider.';
      throw new Error(terminalError);
    }
    const id = ++sequence;
    items.push({ id, kind, text });
    if (callback) callbacks.set(id, callback.dup());
  }

  function primitive(handle: QuickJSHandle | undefined): string {
    if (!handle) return 'undefined';
    switch (vm.typeof(handle)) {
      case 'string': return vm.getString(handle);
      case 'number': return String(vm.getNumber(handle));
      case 'boolean': return vm.eq(handle, vm.true) ? 'true' : 'false';
      case 'undefined': return 'undefined';
      default:
        if (vm.eq(handle, vm.null)) return 'null';
        throw new Error('app.text sait écrire du texte, un nombre, true ou false. Pour autre chose, utilise String().');
    }
  }

  const app = vm.newObject();
  const text = vm.newFunction('text', value => {
    const content = primitive(value);
    if (content.length > limits.text) {
      terminalError = `Un de tes textes est trop long : ${limits.text} caractères au maximum.`;
      throw new Error(terminalError);
    }
    addItem('text', content);
  });
  vm.setProp(app, 'text', text);
  text.dispose();

  for (const kind of ['button', 'input'] as const) {
    const method = vm.newFunction(kind, (label, callback) => {
      if (!label || vm.typeof(label) !== 'string' || !callback || vm.typeof(callback) !== 'function') {
        throw new Error(`app.${kind} a besoin de deux choses : un texte, puis une fonction. Regarde « Que peut faire mon programme ? ».`);
      }
      const caption = vm.getString(label).trim();
      if (!caption || caption.length > limits.label) throw new Error(`Le texte de app.${kind} doit avoir entre 1 et ${limits.label} caractères.`);
      addItem(kind, caption, callback);
    });
    vm.setProp(app, kind, method);
    method.dispose();
  }

  const clear = vm.newFunction('clear', () => {
    viewChange();
    items = [];
    releaseCallbacks();
  });
  vm.setProp(app, 'clear', clear);
  clear.dispose();
  vm.defineProp(vm.global, 'app', { value: app, configurable: false, enumerable: true });
  app.dispose();

  function resetTurn() {
    checks = 0;
    changes = 0;
    exceeded = false;
    deadline = performance.now() + TURN_MS;
  }

  resetTurn();
  // Date n’est pas installée. Temporal et les accès dynamiques à l’hôte restent absents.
  const bootstrap = vm.evalCode('Object.freeze(app); delete globalThis.Temporal; delete globalThis.Intl;', 'atelier-init.js');
  if (bootstrap.error) {
    bootstrap.error.dispose();
    vm.dispose();
    runtime.dispose();
    throw new Error('Impossible de préparer le moteur.');
  }
  bootstrap.value.dispose();

  // Une valeur levée par le programme peut être un objet hostile. Sa lecture reste dans
  // QuickJS, sous le même budget. La pile est consultée sur place et seul le numéro peut en sortir.
  resetTurn();
  const describeError = vm.evalCode(String.raw`(() => {
    const slice = Function.call.bind(String.prototype.slice);
    const exec = Function.call.bind(RegExp.prototype.exec);
    const own = Object.getOwnPropertyDescriptor;
    const encode = JSON.stringify;
    const frame = /^(?: {4}at [^\r\n]* \(native\)\n)* {4}at (?:creation\.js:(\d{1,5})(?::\d{1,5})?|[^\r\n]+ \(creation\.js:(\d{1,5})(?::\d{1,5})?\))\n/;
    return error => {
      try {
        const message = typeof error === 'string' ? error : error?.message;
        const nom = error?.name;
        const stack = error && typeof error === 'object' ? own(error, 'stack')?.value : undefined;
        const match = typeof stack === 'string' ? exec(frame, slice(stack, 0, 1024)) : null;
        return encode({
          __proto__: null,
          message: typeof message === 'string' ? slice(message, 0, 220) : '',
          nom: typeof nom === 'string' ? slice(nom, 0, 32) : '',
          ligne: match ? match[1] || match[2] : '',
        });
      } catch { return ''; }
    };
  })()`, 'atelier-init.js');
  if (describeError.error) {
    describeError.error.dispose();
    vm.dispose();
    runtime.dispose();
    throw new Error('Impossible de préparer le moteur.');
  }
  const describe = describeError.value;

  function close() {
    if (closed) return;
    closed = true;
    releaseCallbacks();
    describe.dispose();
    vm.dispose();
    runtime.dispose();
  }

  function fail(diagnostic: string | Diagnostic): Response {
    close();
    return { kind: 'error', ...(typeof diagnostic === 'string' ? { text: diagnostic } : diagnostic) };
  }

  function formatError(error: QuickJSHandle): Diagnostic {
    if (exceeded) return { text: TIMEOUT };
    const description = vm.callFunction(describe, vm.undefined, error);
    if (description.error) {
      description.error.dispose();
      return { text: terminalError || (exceeded ? TIMEOUT : UNKNOWN_ERROR) };
    }
    const brut = vm.getString(description.value);
    description.value.dispose();
    if (exceeded) return { text: terminalError || TIMEOUT };
    if (!brut) return { text: terminalError || UNKNOWN_ERROR };
    const { nom, message, ligne } = JSON.parse(brut) as { nom: string; message: string; ligne: string };
    const text = terminalError || explainError(nom, message);
    const line = Number(ligne);
    return Number.isSafeInteger(line) && line >= 1 && line <= sourceLines ? { text, line } : { text };
  }

  function dispatch(request: Request): Response {
    if (closed) return { kind: 'error', text: 'Ce programme est arrêté. Tu peux le relancer.' };
    resetTurn();
    let result;
    if (request.kind === 'run') {
      if (started || typeof request.source !== 'string' || request.source.length > limits.source) {
        return fail(`Ton programme est trop long : ${limits.source} caractères au maximum.`);
      }
      started = true;
      // QuickJS ne compte pas les CR isolés et les séparateurs Unicode comme l’éditeur.
      sourceLines = /\r(?!\n)|[\u2028\u2029]/.test(request.source) ? 0 : request.source.split('\n').length;
      // Seul l’interpréteur invité lit le source. Aucun chargeur de modules n’est installé.
      result = vm.evalCode(request.source, 'creation.js', { type: 'global' });
    } else {
      if (++actions > limits.actions) return fail('Tu as utilisé toutes les actions de cet essai. Relance ton programme pour continuer.');
      const item = items.find(item => item.id === request.id);
      const callback = callbacks.get(request.id)?.dup();
      if (!item || !callback) return { kind: 'view', items };
      const value = item.kind === 'input' && typeof request.value === 'string'
        ? vm.newString(request.value.slice(0, limits.input)) : null;
      try {
        result = value ? vm.callFunction(callback, vm.undefined, value) : vm.callFunction(callback, vm.undefined);
      } finally {
        value?.dispose();
        callback.dispose();
      }
    }
    if (result.error) {
      const message = formatError(result.error);
      result.error.dispose();
      return fail(message);
    }
    const pending = runtime.executePendingJobs(MAX_JOBS);
    if (pending.error) {
      const message = formatError(pending.error);
      pending.error.dispose();
      result.value.dispose();
      return fail(message);
    }
    const promise = vm.getPromiseState(result.value);
    if (promise.type === 'rejected') {
      const message = formatError(promise.error);
      promise.error.dispose();
      result.value.dispose();
      return fail(message);
    }
    if (promise.type === 'fulfilled' && !promise.notAPromise) promise.value.dispose();
    result.value.dispose();
    if (exceeded || runtime.hasPendingJob()) return fail(TIMEOUT);
    if (terminalError) return fail(terminalError);
    return { kind: 'view', items: [...items] };
  }

  return { dispatch, close };
}
