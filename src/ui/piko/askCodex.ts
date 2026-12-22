/** Room for a turn in the queue (40 s) and the answer itself (35 s). */
const PATIENCE = 90_000;

/** A long answer comes in several requests. Only the receipt travels then, never the child's sentence again. */
export async function askCodex(api: string, body: { child: string } & Record<string, unknown>, cancel: AbortSignal): Promise<Response> {
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(PATIENCE)]);
  const post = (payload: object) => fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), cache: 'no-store', signal });
  let response = await post(body);
  let lost = 0;
  while (response.status === 202) {
    const reply: unknown = await response.json();
    const receipt = reply && typeof reply === 'object' && 'receipt' in reply ? reply.receipt : undefined;
    if (typeof receipt !== 'string') throw new Error('Reçu manquant');
    for (;;) {
      try {
        response = await post({ child: body.child, receipt });
        lost = 0;
        break;
      } catch (error) {
        // The server keeps the answer for a moment, so a short network cut does not lose it.
        if (signal.aborted || ++lost > 3) throw error;
        await new Promise(resolve => setTimeout(resolve, 1000 * lost));
      }
    }
  }
  return response;
}
