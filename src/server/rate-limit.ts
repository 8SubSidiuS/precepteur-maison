/**
 * Limites de débit des routes sans authentification (Tome 10 §13, phase 0) : un compteur par
 * adresse et par route, dans la mémoire du processus (un seul processus Node, comme la diffusion
 * des devoirs). Fenêtre fixe : au-delà de `limit` demandes dans `windowMs`, la route répond 429
 * avec `Retry-After`, sans rien calculer.
 *
 * L'adresse est la dernière entrée de `X-Forwarded-For` : c'est celle qu'ajoute le proxy le plus
 * proche (Caddy), alors que les premières peuvent être écrites par le client lui-même. Cela
 * suppose que l'application ne soit joignable que par Caddy (port hôte publié sur 127.0.0.1).
 * Une adresse IPv6 compte pour tout son /64 (un seul accès en a souvent des milliers).
 */

import { NextResponse } from 'next/server';

export interface RateLimit {
  limit: number;
  windowMs: number;
}

const TEN_MINUTES = 10 * 60 * 1000;

/** Bornes par route : larges pour un usage familial, étroites pour un script qui boucle. */
export const ROUTE_RATE_LIMITS = {
  /** Un parent prépare quelques devoirs par soir. */
  ingest: { limit: 30, windowMs: TEN_MINUTES },
  /** Le démon nocturne l'appelle une fois par nuit. */
  nightlyDream: { limit: 20, windowMs: TEN_MINUTES },
  telemetrySync: { limit: 120, windowMs: TEN_MINUTES },
  voice: { limit: 120, windowMs: TEN_MINUTES },
  /** Coffre de la famille : au plus un envoi toutes les 3 minutes par enfant et par appareil, plus les envois à la mise en arrière-plan. */
  backupSave: { limit: 60, windowMs: TEN_MINUTES },
  /** Coffre de la famille : la liste et les lectures (Réglages, retrouver un profil) ; la liste ne lit plus les sauvegardes. */
  backupRead: { limit: 120, windowMs: TEN_MINUTES },
} satisfies Record<string, RateLimit>;

export type RateLimitedRoute = keyof typeof ROUTE_RATE_LIMITS;

interface Counter {
  count: number;
  windowStart: number;
  windowMs: number;
}

declare global {
  var __precepteurRateLimits: { counters: Map<string, Counter>; lastPrune: number } | undefined;
}

/** Au-delà, les compteurs expirés sont oubliés (une fois par minute au plus). */
const PRUNE_ABOVE = 2000;
const PRUNE_EVERY_MS = 60_000;
/** Plafond dur : les compteurs les plus anciens partent d'abord. */
const MAX_COUNTERS = 10_000;

/** Adresse IPv4 telle quelle (sans port) ; IPv6 réduite à son préfixe /64. */
export function addressKey(raw: string): string {
  const address = raw.trim().replace(/^\[|\](?::\d+)?$/g, '');
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?$/i.exec(address);
  if (v4) return v4[1];
  if (!address.includes(':')) return address;
  const [head, tail] = address.toLowerCase().split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, '') || '0')
    .join(':')}::/64`;
}

export function clientAddress(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const last = forwarded
    ?.split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .pop();
  const raw = last || request.headers.get('x-real-ip')?.trim();
  return raw ? addressKey(raw) : 'local';
}

function counters(now: number): Map<string, Counter> {
  const state = (globalThis.__precepteurRateLimits ??= { counters: new Map(), lastPrune: 0 });
  const map = state.counters;
  if (map.size > PRUNE_ABOVE && now - state.lastPrune > PRUNE_EVERY_MS) {
    state.lastPrune = now;
    for (const [key, counter] of map) {
      if (now - counter.windowStart > counter.windowMs) map.delete(key);
    }
  }
  for (const key of map.keys()) {
    if (map.size <= MAX_COUNTERS) break;
    map.delete(key);
  }
  return map;
}

/** Compteur de la fenêtre en cours pour cette adresse (`null` : fenêtre close ou jamais ouverte). */
function liveCounter(bucket: string, request: Request, windowMs: number, now: number): Counter | null {
  const current = counters(now).get(`${bucket}|${clientAddress(request)}`);
  return current && now - current.windowStart <= windowMs ? current : null;
}

/** Compte un événement (une demande, une erreur de code) pour cette adresse. */
export function hitRateLimit(bucket: string, request: Request, { windowMs }: RateLimit, now: number = Date.now()): number {
  const current = liveCounter(bucket, request, windowMs, now);
  if (current) {
    current.count += 1;
    return current.count;
  }
  const key = `${bucket}|${clientAddress(request)}`;
  const map = counters(now);
  // Réinsérée en fin de table : l'ordre d'insertion reste celui de l'ancienneté.
  map.delete(key);
  map.set(key, { count: 1, windowStart: now, windowMs });
  return 1;
}

/** La limite est-elle déjà atteinte pour cette adresse, sans rien compter ? */
export function isRateLimited(bucket: string, request: Request, { limit, windowMs }: RateLimit, now: number = Date.now()): boolean {
  return (liveCounter(bucket, request, windowMs, now)?.count ?? 0) >= limit;
}

/** Dans combien de secondes la fenêtre de cette adresse se rouvre (au moins 1), ou `null` si aucune fenêtre n'est ouverte. */
export function rateLimitReopensInS(bucket: string, request: Request, { windowMs }: RateLimit, now: number = Date.now()): number | null {
  const current = liveCounter(bucket, request, windowMs, now);
  return current ? Math.max(1, Math.ceil((current.windowStart + windowMs - now) / 1000)) : null;
}

/** Compte une demande ; `retryAfterS` dit dans combien de secondes la fenêtre se rouvre. */
export function takeRateLimit(
  bucket: string,
  request: Request,
  limit: RateLimit,
  now: number = Date.now()
): { allowed: true } | { allowed: false; retryAfterS: number } {
  if (hitRateLimit(bucket, request, limit, now) <= limit.limit) return { allowed: true };
  const current = liveCounter(bucket, request, limit.windowMs, now);
  const reopensAt = (current?.windowStart ?? now) + limit.windowMs;
  return { allowed: false, retryAfterS: Math.max(1, Math.ceil((reopensAt - now) / 1000)) };
}

/**
 * Pour une route de `ROUTE_RATE_LIMITS` : `null` si la demande passe, sinon la réponse 429 à
 * renvoyer telle quelle.
 */
export function rateLimitRefusal(route: RateLimitedRoute, request: Request, now: number = Date.now()): Response | null {
  const result = takeRateLimit(route, request, ROUTE_RATE_LIMITS[route], now);
  if (result.allowed) return null;
  return NextResponse.json(
    { status: 'TOO_MANY_REQUESTS', message: 'Trop de demandes en peu de temps. Réessayez dans quelques minutes.' },
    { status: 429, headers: { 'Retry-After': String(result.retryAfterS), 'Cache-Control': 'no-store' } }
  );
}
