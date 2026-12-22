'use client';
import { AgentHttpError } from '@/ui/agent/client';
import { timeoutSignal } from '@/ui/sync/client';
import { noteSiteSignIn, SITE_SIGN_IN_TEXT } from '@/ui/lib/siteGate';

export async function familyFetch<T = Record<string, unknown>>(
  path: string, body?: unknown, signal?: AbortSignal, readSuccess?: (response: Response) => Promise<T>,
): Promise<T> {
  const timeout = timeoutSignal(15000);
  const requestSignal = signal && timeout && typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : signal ?? timeout;
  const response = await fetch(`/api/famille/${path}`, { method: body === undefined ? 'GET' : 'POST', cache: 'no-store',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: requestSignal });
  if (response.ok && readSuccess) return readSuccess(response);
  const value = await response.json().catch(() => null);
  if (!response.ok) throw new AgentHttpError(noteSiteSignIn(response) ? SITE_SIGN_IN_TEXT :
    typeof value?.message === 'string' ? value.message : 'Cette demande n’a pas abouti. Il faut réessayer.', response.status);
  if (!value || typeof value !== 'object') throw new AgentHttpError('La réponse du serveur est incomplète. Il faut réessayer.', 502);
  return value as T;
}
