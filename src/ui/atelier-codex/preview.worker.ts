import { createSession, loadEngine } from './runtime';
import type { Request, Response } from './protocol';

let session: ReturnType<typeof createSession> | undefined;
let starting = false;

function send(response: Response) {
  self.postMessage(response);
  if (response.kind === 'error') self.close();
}

self.addEventListener('message', async (event: MessageEvent<Request>) => {
  const request = event.data;
  try {
    if (request.kind === 'run' && !session && !starting) {
      starting = true;
      session = createSession(await loadEngine());
    }
    if (session) send(session.dispatch(request));
  } catch {
    send({ kind: 'error', text: 'L’aperçu s’est arrêté. Relance ton programme pour réessayer.' });
  }
});
