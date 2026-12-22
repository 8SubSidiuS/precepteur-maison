async function post(payload: object, signal: AbortSignal, keepalive: boolean, headers: Record<string, string> = {}) {
  const response = await fetch('/api/famille/correction', {
    method: 'POST', cache: 'no-store', redirect: 'error', signal, keepalive,
    headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(payload),
  });
  if (!response.ok) throw response.status;
  return { status: response.status, body: await response.json() };
}

/** Un avis long arrive en plusieurs demandes. Seul le reçu circule ensuite, jamais la réponse de l'enfant. */
export async function requestCorrection(payload: object, signal: AbortSignal, keepalive = false, attempts?: string) {
  let { status, body } = await post(payload, signal, keepalive,
    { ...(attempts && { 'X-Review-Attempts': attempts }), ...('paper' in payload && { 'X-Paper': '1' }) });
  let lost = 0;
  while (status === 202 && typeof body?.receipt === 'string' && 'child' in payload) {
    const receipt = body.receipt;
    try {
      ({ status, body } = await post({ child: payload.child, receipt }, signal, false));
      lost = 0;
    } catch (error) {
      // Une coupure de réseau ne perd pas l'avis : le serveur le garde le temps d'une nouvelle demande.
      if (signal.aborted || typeof error === 'number' || ++lost > 3) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000 * lost));
    }
  }
  return body;
}
