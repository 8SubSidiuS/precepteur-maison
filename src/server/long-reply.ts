import { randomUUID } from 'node:crypto';

/**
 * Le proxy coupe toute réponse au bout de 30 secondes. Un travail plus long est rendu en plusieurs
 * demandes : la première attend un peu, puis donne un reçu que le navigateur présente pour la suite.
 * Le travail continue entre deux demandes, sans jamais être relancé.
 */
const HOLD = 18_000;
const KEEP = 120_000;
const ABANDON = 15_000;
const MAX = 24;

type Outcome = { body: object; status: number };
type Job = { owner: string; result: Promise<Outcome>; cancel: AbortController; timer?: ReturnType<typeof setTimeout>; done: boolean };

declare global {
  var __precepteurLongReplies: Map<string, Job> | undefined;
}
const jobs = () => globalThis.__precepteurLongReplies ??= new Map<string, Job>();

function schedule(id: string, job: Job, ms: number) {
  clearTimeout(job.timer);
  job.timer = setTimeout(() => {
    job.cancel.abort();
    jobs().delete(id);
  }, ms);
  job.timer.unref?.();
}

async function wait(id: string, job: Job, signal: AbortSignal): Promise<Outcome> {
  clearTimeout(job.timer);
  let hold: ReturnType<typeof setTimeout> | undefined;
  let stop: (() => void) | undefined;
  const pause = new Promise<null>(resolve => {
    hold = setTimeout(() => resolve(null), HOLD);
    stop = () => resolve(null);
    signal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) stop();
  });
  try {
    const outcome = await Promise.race([job.result, pause]);
    if (outcome && !signal.aborted) {
      jobs().delete(id);
      return outcome;
    }
    // Un avis terminé patiente deux minutes. Un travail que plus personne n'attend s'arrête.
    schedule(id, job, job.done ? KEEP : ABANDON);
    return { body: { receipt: id }, status: 202 };
  } finally {
    clearTimeout(hold);
    if (stop) signal.removeEventListener('abort', stop);
  }
}

/** owner lie le reçu à la session qui l'a obtenu : un identifiant deviné ou copié ne donne rien. */
export function startLongReply(owner: string, signal: AbortSignal, work: (signal: AbortSignal) => Promise<Outcome>): Promise<Outcome> {
  if (jobs().size >= MAX) return Promise.resolve({ body: {}, status: 429 });
  const id = randomUUID();
  const cancel = new AbortController();
  const job: Job = { owner, cancel, done: false, result: work(cancel.signal).catch(() => ({ body: {}, status: 503 })) };
  void job.result.then(() => {
    job.done = true;
    if (job.timer && jobs().has(id)) schedule(id, job, KEEP);
  });
  jobs().set(id, job);
  return wait(id, job, signal);
}

export function resumeLongReply(owner: string, id: string, signal: AbortSignal): Promise<Outcome> | undefined {
  const job = jobs().get(id);
  if (job?.owner === owner) return wait(id, job, signal);
}
