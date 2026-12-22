// Une seule commande Codex à la fois. Une demande qui arrive pendant une autre attend son tour au
// lieu d'être refusée. Les réponses d'élève passent avant les créations de jeu.
export function createQueue({ size = 6, patience = 40_000 } = {}) {
  const waiting = [];
  let busy = false;
  const next = () => {
    if (busy) return;
    const job = waiting.shift();
    if (!job) return;
    busy = true;
    job.start();
  };
  /** Renvoie une fonction de libération, ou null si la file est pleine, trop longue ou la demande annulée. */
  return function enter(urgent, signal) {
    if (signal.aborted || waiting.length >= size) return Promise.resolve(null);
    return new Promise(resolve => {
      const leave = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', leave);
        const at = waiting.indexOf(job);
        if (at < 0) return;
        waiting.splice(at, 1);
        resolve(null);
      };
      const timer = setTimeout(leave, patience);
      const job = { urgent, start() {
        clearTimeout(timer);
        signal.removeEventListener('abort', leave);
        let released = false;
        resolve(() => {
          if (released) return;
          released = true;
          busy = false;
          next();
        });
      } };
      signal.addEventListener('abort', leave, { once: true });
      const at = urgent ? waiting.findIndex(item => !item.urgent) : -1;
      waiting.splice(at < 0 ? waiting.length : at, 0, job);
      next();
    });
  };
}
