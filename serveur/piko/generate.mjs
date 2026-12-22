import { correctionPrompt, correctionSchema, validPairs, paperPrompt, paperSchema, validPaper } from './correction.mjs';
import { sceneTask, validScene } from './scene.mjs';
import { spawn } from 'node:child_process';
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export const model = 'gpt-6.3-astra';

// Motif bref et sans contenu scolaire, pour les journaux et l'écran des parents.
export class CodexError extends Error {
  constructor(reason, message = 'Session ou modèle Codex indisponible') { super(message); this.reason = reason; }
}
function failureReason(info, timeout) {
  if (timeout.aborted) return timeout.reason?.name === 'TimeoutError' ? 'delai' : 'annule';
  if (/usage limit|rate limit|too many requests|\b429\b/i.test(info)) return 'quota';
  if (/not logged in|log ?in again|refresh token|unauthorized|\b401\b/i.test(info)) return 'session';
  if (/model (?:rerouted|switched)|fallback model|does not exist|not supported/i.test(info)) return 'modele';
  if (/error sending request|connection|dns|network|stream disconnected/i.test(info)) return 'reseau';
  return 'codex';
}
const moves = ['saute', 'danse', 'tourne', 'flotte'];
const choices = {
  trigger: ['calin', 'gouter', 'sieste', 'memoire', 'revision'],
  move: moves, effect: ['etoiles', 'coeurs', 'bulles', 'fleurs'],
};
const additions = { hue: ['soleil', 'corail', 'lagon', 'lilas'], rhythm: ['doux', 'vif', 'double'], encore: moves };

export function valid(value, shape = choices) {
  return value !== null && typeof value === 'object' && Object.keys(value).length === Object.keys(shape).length &&
    Object.entries(shape).every(([key, options]) => Object.hasOwn(value, key) && options.includes(value[key]));
}

const levelChoices = {
  goal: ['C2', 'D2', 'E2'], count: [3, 4, 5, 6], challenge: ['egalite', 'detour', 'libre'],
};
export function validLevel(input) {
  return input !== null && typeof input === 'object' && Object.keys(input).length === 1 &&
    Object.hasOwn(input, 'level') && valid(input.level, levelChoices);
}

export function levelTask({ goal, count, challenge }) {
  const conditions = {
    egalite: 'Les deux plus courts chemins doivent avoir exactement le même nombre de pas.',
    detour: 'Oblige Piko à faire un détour. Son plus court chemin doit être plus long que sans rochers.',
    libre: 'Choisis librement la forme des passages.',
  };
  const cells = [...'ABCDE'].flatMap(x => [1,2,3,4].map(y => x + y))
    .filter(cell => !['A1', 'A3', goal].includes(cell));
  const prompt = 'Conçois un niveau de jeu pour enfant sur une grille de 5 colonnes A à E et 4 lignes 1 à 4. ' +
    'Piko part de A1 et Pince de A3. Ils jouent séparément. Chacun doit pouvoir rejoindre la perle en ' + goal +
    ' en avançant horizontalement ou verticalement d’une case à la fois, sans traverser les rochers. ' +
    'Place exactement ' + count + ' rochers sur des cases différentes. ' + conditions[challenge] +
    ' Vérifie les deux trajets. Donne seulement les coordonnées des rochers. Aucun outil.';
  const schema = { type: 'object', additionalProperties: false, required: ['rocks'], properties: {
    rocks: { type: 'array', minItems: count, maxItems: count, items: { type: 'string', enum: cells } },
  } };
  return { prompt, schema, accepts: result => result && Object.keys(result).length === 1 &&
    Array.isArray(result.rocks) && result.rocks.length === count && new Set(result.rocks).size === count &&
    result.rocks.every(cell => cells.includes(cell)) };
}

export async function generate(idea, signal) {
  if (validScene(idea) && process.env.CODEX_HOME) {
    const task = sceneTask(idea.scene);
    const result = await runCodex(task.prompt, task.schema, AbortSignal.any([signal, AbortSignal.timeout(35000)]), 4096);
    if (!task.accepts(result)) throw Error('Scène invalide');
    return { model, ...result };
  }
  if (validLevel(idea) && process.env.CODEX_HOME) {
    const task = levelTask(idea.level);
    const result = await runCodex(task.prompt, task.schema, AbortSignal.any([signal, AbortSignal.timeout(35000)]), 512);
    if (!task.accepts(result)) throw Error('Plan invalide');
    return { model, rocks: result.rocks };
  }
  if (!valid(idea) || !process.env.CODEX_HOME) throw Error('Configuration ou idée invalide');
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(35000)]);
  const prompt = "Crée la chorégraphie d’un petit axolotl pour un jeu. Respecte le déclencheur, le premier mouvement et l’effet. Choisis leur couleur, le rythme et un deuxième mouvement différent. Pour une sieste, préfère la douceur. Réponds uniquement au format demandé. N’utilise aucun outil. " + JSON.stringify(idea);
  const schema = { type: 'object', additionalProperties: false, required: Object.keys(additions),
    properties: Object.fromEntries(Object.entries(additions).map(([k, values]) =>
      [k, { type: 'string', enum: values.filter(v => v !== idea.move) }])) };
  const result = await runCodex(prompt, schema, timeout, 512);
  if (!valid(result, additions) || result.encore === idea.move) throw Error('Réponse invalide');
  return { model, rule: { ...idea, ...result } };
}

export async function correct(pairs, signal) {
  if (!validPairs(pairs) || !process.env.CODEX_HOME) throw Error('Correction indisponible');
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(55_000)]);
  // Une contestation mérite une relecture plus approfondie, les autres une réponse rapide.
  const effort = pairs[0].intent === 'contester' ? 'medium' : 'low';
  const result = await runCodex(correctionPrompt(pairs), correctionSchema, timeout, 16_384, undefined, effort);
  if (!Array.isArray(result?.feedback) || result.feedback.length !== pairs.length) throw new CodexError('format', 'Correction incomplète');
  return { model, feedback: result.feedback };
}

export async function correctPaper(input, signal) {
  if (!validPaper(input) || !process.env.CODEX_HOME) throw Error('Photo indisponible');
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(55_000)]);
  const feedback = await runCodex(paperPrompt(input.instruction), paperSchema, timeout, 8192, input.jpeg);
  return { model, feedback };
}

async function runCodex(prompt, schema, timeout, limit, jpeg, effort = 'low') {
  const dir = await mkdtemp(join(tmpdir(), 'piko-'));
  try {
    await writeFile(join(dir, 'rule.json'), JSON.stringify(schema));
    const args = ['exec', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check',
      '--sandbox', 'read-only', '--color', 'never', '--output-last-message', join(dir, 'answer'),
      '--output-schema', join(dir, 'rule.json'), '-m', model, '-c', 'model_reasoning_effort="' + effort + '"',
      '-c', (process.env.FAMILLE_CODEX_AUTH === 'api' ? 'forced_login_method="api"' : 'forced_login_method="chatgpt"'), '-c', 'approval_policy="never"', '-c', 'web_search="disabled"',
      '--disable', 'shell_tool', '--disable', 'multi_agent', '--disable', 'hooks', '-'];
    if (jpeg) {
      const path = join(dir, 'feuille.jpg');
      await writeFile(path, Buffer.from(jpeg,'base64'), { flag: 'wx', mode: 0o600 });
      args.splice(-1, 0, '--image', path);
    }
    timeout.throwIfAborted();
    await new Promise((resolve, reject) => {
      const child = spawn('codex', args, { cwd: dir, detached: true,
        env: { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: dir, CODEX_HOME: process.env.CODEX_HOME, RUST_LOG: 'off' },
        stdio: ['pipe', 'ignore', 'pipe'] });
      const stop = () => { if (child.pid) try { process.kill(-child.pid, 'SIGKILL'); } catch {} };
      timeout.addEventListener('abort', stop, { once: true });
      if (timeout.aborted) stop();
      let info = '';
      child.stderr.on('data', chunk => {
        if (info.length + chunk.length > 32768) return stop();
        info += chunk.toString();
      });
      child.stdin.on('error', () => {});
      child.stdin.end(prompt);
      child.once('error', reject);
      child.once('close', code => {
        timeout.removeEventListener('abort', stop);
        const reported = info.match(/^model:\s*(\S+)/m)?.[1];
        if (code !== 0 || timeout.aborted || reported !== model || /model (?:rerouted|switched)|fallback model/i.test(info)) {
          reject(new CodexError(failureReason(info, timeout)));
        } else resolve();
      });
    });
    timeout.throwIfAborted();
    const file = await open(join(dir, 'answer'), 'r');
    const buf = Buffer.alloc(limit + 1);
    let bytes = 0;
    try {
      while (bytes < buf.length) {
        const { bytesRead } = await file.read(buf, bytes, buf.length - bytes);
        if (!bytesRead) break;
        bytes += bytesRead;
      }
    } finally { await file.close(); }
    if (bytes > limit) throw new CodexError('format', 'Réponse trop longue');
    try { return JSON.parse(buf.toString('utf8', 0, bytes)); }
    catch { throw new CodexError('format', 'Réponse illisible'); }
  } finally { await rm(dir, { recursive: true, force: true }); }
}
