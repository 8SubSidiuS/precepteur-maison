import { createReadStream } from 'node:fs';

// Le binaire de Codex pèse 300 Mo. Sorti du cache disque après quelques heures sans demande, son
// chargement prenait 23 secondes : la première réponse de l'enfant dépassait les 30 secondes du
// proxy et se perdait. Le relire régulièrement le garde en mémoire (cache que le noyau peut
// reprendre en cas de besoin). Une lecture déjà en cache coûte une fraction de seconde.
let reading;
export function warm(path = '/usr/local/bin/codex') {
  return reading ??= (async () => {
    const start = Date.now();
    try {
      for await (const chunk of createReadStream(path, { highWaterMark: 1 << 20 })) void chunk;
      return Date.now() - start;
    } catch { return undefined; } finally { reading = undefined; }
  })();
}

export function keepWarm(log, every = 4 * 60_000) {
  const run = async () => {
    const ms = await warm();
    if (ms === undefined || ms > 2000) log({ event: 'prechauffage', ms: ms ?? null });
  };
  void run();
  const timer = setInterval(run, every);
  timer.unref();
  return () => clearInterval(timer);
}
