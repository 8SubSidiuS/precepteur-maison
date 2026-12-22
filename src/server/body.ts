/**
 * Corps des demandes : lus avec une limite de taille. `request.json()` garde tout ce qui arrive en mémoire : sur
 * une route ouverte (association d'un appareil, découpage d'un devoir, télémétrie…), une seule demande de plusieurs
 * centaines de mégaoctets suffit à faire tomber l'unique processus Node qui sert aussi la synchronisation de la
 * famille. Ici la lecture s'arrête dès que la limite est franchie, et le reste n'est jamais gardé.
 */

import { NextResponse } from 'next/server';

/** Petites demandes de contrôle (association, destinataires, accusés de réception, prénom d'un enfant). */
export const SMALL_BODY_BYTES = 16 * 1024;
/** Demandes qui portent un texte (devoir collé, dictée, mesures) : un énoncé tient en quelques paragraphes. */
export const TEXT_BODY_BYTES = 64 * 1024;
/** Rêve consolidateur : un génome complet et quelques tours à rejouer. */
export const GENOME_BODY_BYTES = 256 * 1024;

/**
 * Longueur d'un énoncé ou d'une dictée acceptée par les routes qui l'analysent (devoir, mesures, voix), en caractères. Les
 * analyses du texte (découpage en consignes) ne sont pas linéaires : un texte de 60 Ko d'espaces, qui tient dans
 * `TEXT_BODY_BYTES`, bloquait l'unique processus Node plusieurs secondes sur `/api/telemetry-sync`, route ouverte à tous.
 */
export const STATEMENT_MAX_CHARS = 6000;

/** 400 : l'énoncé ou la dictée dépasse `STATEMENT_MAX_CHARS`. */
export function statementTooLongResponse(): Response {
  return NextResponse.json(
    { status: 'ERROR', message: `Le texte est trop long (${STATEMENT_MAX_CHARS} caractères au plus).` },
    { status: 400, headers: { 'Cache-Control': 'no-store' } }
  );
}

/**
 * Corps de la demande en texte, ou `null` s'il dépasse `maxBytes` : la lecture s'arrête dès que la limite
 * est franchie, un corps énorme n'est jamais gardé en mémoire (route ouverte aux appareils associés).
 */
export async function readBodyTextLimited(request: Request, maxBytes: number, decoding?: TextDecoderOptions, signal?: AbortSignal): Promise<string | null> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  const chunks: Uint8Array[] = [];
  let total = 0;
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    if (signal?.aborted) { cancel(); signal.throwIfAborted(); }
    for (;;) {
      const { value, done } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { cancel(); return null; }
      chunks.push(value);
    }
  } finally {
    signal?.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', decoding).decode(bytes);
}

export type JsonBody = { ok: true; body: unknown } | { ok: false; reason: 'too-large' | 'invalid' };

/** Corps JSON de la demande, dans la limite `maxBytes` : `too-large` (jamais lu en entier) ou `invalid` (pas du JSON). */
export async function readJsonLimited(request: Request, maxBytes: number, decoding?: TextDecoderOptions, signal?: AbortSignal): Promise<JsonBody> {
  let text: string | null;
  try {
    text = await readBodyTextLimited(request, maxBytes, decoding, signal);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (text === null) return { ok: false, reason: 'too-large' };
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}

/** Le corps comme objet ; vide quand ce n'est pas du JSON ou pas un objet (la route répond alors « invalide »). */
export function bodyAsObject(read: JsonBody): Record<string, unknown> {
  return read.ok && read.body && typeof read.body === 'object' && !Array.isArray(read.body)
    ? (read.body as Record<string, unknown>)
    : {};
}

/** 413 : la demande dépasse la taille admise pour cette route. */
export function tooLargeResponse(): Response {
  return NextResponse.json(
    { status: 'TOO_LARGE', message: 'Cette demande est trop volumineuse.' },
    { status: 413, headers: { 'Cache-Control': 'no-store' } }
  );
}
