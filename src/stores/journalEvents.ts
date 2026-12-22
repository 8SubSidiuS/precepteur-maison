/**
 * Journal des séances d'un enfant (Tome 3 §3.2, Tome 7 §5.2) : types des événements, bornes de taille
 * et petites fonctions pures (jours locaux, élagage, nettoyage de ce qui vient du disque).
 *
 * Principes :
 *  - des événements COMPACTS et DATÉS (la soirée, au format `AAAA-MM-JJ` : elle change à 4 h du matin, voir `eveningDayKey`), rien d'autre ;
 *  - aucune donnée de santé, aucun diagnostic, AUCUN texte saisi par l'enfant : que des comptes,
 *    des durées, des modes d'usage et des codes (matière, cran d'aide, touche de télécommande) ;
 *  - le journal est borné (120 jours, nombre d'événements plafonné) : il ne grossit jamais sans fin ;
 *  - une soirée mise en quarantaine (« ne compte pas ») est mémorisée à part, par jour, et les
 *    agrégats l'ignorent (voir `journalAggregates.ts`).
 */

import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import type { RemoteKeyId } from '@/engines/hardware-ergonomics/remote-f1-f6';
import { readCranSemantics, type CranSemantics } from './cranSemantics';
import type { FlashEvidenceScope } from './learningEvidence';
import { SUBJECT_ORDER } from './subjectOrder';

/** On garde 120 jours de séances : au-delà, les événements sont retirés à l'écriture suivante. */
export const JOURNAL_RETENTION_DAYS = 120;
/** Plafond dur du nombre d'événements (garde-fou si un enfant travaille énormément). */
export const JOURNAL_MAX_EVENTS = 2500;

export type JournalSubject = SubjectBridgeColor;
/** Comment l'enfant a composé sa réponse : au clavier, avec les briques (étiquettes) ou à la voix (« Dire mon idée »). */
export type JournalMode = 'clavier' | 'briques' | 'voix';
/** Cran d'aide à l'intérieur d'une étape : 1 = E1 (presque autonome) … 4 = E4 (aide maximale), comme dans le moteur. */
export type JournalCran = 1 | 2 | 3 | 4;
/** Énergie déclarée par l'enfant au départ de la soirée (jamais une évaluation). */
export type JournalEnergy = 'haute' | 'moyenne' | 'basse';

/**
 * Un événement du journal (sans sa date). Clés courtes pour tenir dans le stockage local :
 *  - `ms` mission démarrée · `me` mission bouclée
 *  - `st` étape réussie : `lat` temps avant la 1re action (ms, `null` si inconnu), `er` erreurs,
 *    `ai` aides demandées (bouton d'aide), `rk` touches de télécommande pressées pendant l'étape,
 *    `hi` indices vus, `cr` cran d'aide, `md` mode de réponse, `pl` plan A/B, `du` durée (s)
 *  - `fl` Défi Flash réussi : `f` vrai si dès le premier essai
 *  - `le` leçon terminée · `dj` compétence du Permis PC validée (`sk` = code de la compétence)
 *  - `mn` minutes travaillées (matière `null` = non rattachée) · `en` énergie déclarée
 */
export type JournalEventBody =
  | { k: 'ms'; s: JournalSubject }
  | { k: 'me'; s: JournalSubject }
  | {
      k: 'st';
      s: JournalSubject;
      lat: number | null;
      er: number;
      ai: number;
      rk?: RemoteKeyId[];
      hi: number;
      cr: JournalCran;
      /** Provenance de l'échelle ; absente dans les anciens journaux, donc ambiguë. */
      cs?: CranSemantics;
      md: JournalMode;
      pl: 'A' | 'B';
      du: number;
    }
  | { k: 'fl'; s: JournalSubject; f: boolean; scope?: FlashEvidenceScope }
  | { k: 'le'; s: JournalSubject }
  | { k: 'dj'; sk: string }
  | { k: 'mn'; s: JournalSubject | null; v: number }
  | { k: 'en'; v: JournalEnergy };

export type JournalEvent = JournalEventBody & { d: string };

export type JournalEventKind = JournalEventBody['k'];

const SUBJECTS: readonly JournalSubject[] = SUBJECT_ORDER;
const MODES: readonly JournalMode[] = ['clavier', 'briques', 'voix'];
const ENERGIES: readonly JournalEnergy[] = ['haute', 'moyenne', 'basse'];
const REMOTE_KEYS: readonly RemoteKeyId[] = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/* ---------- Jours locaux ---------- */

/** Jour local `AAAA-MM-JJ` (la même convention que `workedDays` du profil d'affichage). */
export function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Le jour `delta` jours avant (négatif) ou après un jour `AAAA-MM-JJ`, calculé à midi (insensible à l'heure d'été). */
export function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return localDay(new Date(y, m - 1, d + delta, 12));
}

export function isDay(value: unknown): value is string {
  return typeof value === 'string' && DAY_RE.test(value);
}

/* ---------- Bornes ---------- */

/** Premier jour conservé quand on est le `today` (120 jours, aujourd'hui compris). */
export function retentionCutoff(today: string): string {
  return shiftDay(today, -(JOURNAL_RETENTION_DAYS - 1));
}

/** Retire les événements trop vieux, puis les plus anciens si le plafond est dépassé. Ne modifie pas l'entrée. */
export function pruneEvents(events: readonly JournalEvent[], today: string): JournalEvent[] {
  const cutoff = retentionCutoff(today);
  const kept = events.filter((e) => e.d >= cutoff);
  return kept.length > JOURNAL_MAX_EVENTS ? kept.slice(kept.length - JOURNAL_MAX_EVENTS) : kept;
}

/** Au-delà d'une année d'écart avec le dernier événement, une horloge qui avance d'un coup est suspecte. */
export const JOURNAL_MAX_CLOCK_JUMP_DAYS = 366;

/** Dernier jour pris en compte : demain (un événement daté plus loin vient d'une horloge déréglée). */
function plausibleCeiling(now: Date): string {
  return shiftDay(localDay(now), 1);
}

/**
 * Jour à partir duquel on élague, pour un événement enregistré le jour `day`. Le plus récent des deux, `day` et le
 * dernier événement déjà rangé, SAUF :
 *  - les événements datés après demain ne comptent pas (une horloge un jour réglée en 2030 puis remise à l'heure
 *    laissait cet événement servir de « aujourd'hui » : les nouveaux événements étaient écartés dès leur écriture,
 *    jusqu'en 2030) ;
 *  - un `day` à plus d'un an du dernier événement rangé n'est pas pris pour référence (horloge avancée par erreur :
 *    elle vidait tout l'historique).
 */
export function pruneReferenceDay(events: readonly JournalEvent[], day: string, now: Date = new Date()): string {
  const ceiling = plausibleCeiling(now);
  let latest = '';
  for (const event of events) if (event.d > latest && event.d <= ceiling) latest = event.d;
  const base = latest > day ? latest : day;
  return latest !== '' && base > shiftDay(latest, JOURNAL_MAX_CLOCK_JUMP_DAYS) ? latest : base;
}

export function pruneDays(days: readonly string[], today: string): string[] {
  const cutoff = retentionCutoff(today);
  return Array.from(new Set(days.filter((d) => isDay(d) && d >= cutoff))).sort();
}

/* ---------- Nettoyage de ce qui vient du disque ---------- */

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isSubject = (v: unknown): v is JournalSubject => SUBJECTS.includes(v as JournalSubject);

/** Vrai pour un événement bien formé. Tout ce qui est étranger ou abîmé est écarté au chargement. */
export function isJournalEvent(value: unknown): value is JournalEvent {
  if (!value || typeof value !== 'object') return false;
  const e = value as Record<string, unknown>;
  if (!isDay(e.d)) return false;
  switch (e.k) {
    case 'ms':
    case 'me':
    case 'le':
      return isSubject(e.s);
    case 'st':
      return (
        isSubject(e.s) &&
        (e.lat === null || isCount(e.lat)) &&
        isCount(e.er) &&
        isCount(e.ai) &&
        isCount(e.hi) &&
        isCount(e.du) &&
        (e.cr === 1 || e.cr === 2 || e.cr === 3 || e.cr === 4) &&
        MODES.includes(e.md as JournalMode) &&
        (e.pl === 'A' || e.pl === 'B') &&
        (e.rk === undefined || (Array.isArray(e.rk) && e.rk.every((key) => REMOTE_KEYS.includes(key as RemoteKeyId))))
      );
    case 'fl':
      return isSubject(e.s) && typeof e.f === 'boolean';
    case 'dj':
      return typeof e.sk === 'string' && e.sk.length > 0 && e.sk.length <= 40;
    case 'mn':
      return (e.s === null || isSubject(e.s)) && isCount(e.v);
    case 'en':
      return ENERGIES.includes(e.v as JournalEnergy);
    default:
      return false;
  }
}

/** Les événements bien formés, sans ceux datés après demain (horloge déréglée au moment de l'écriture). */
export function sanitizeEvents(value: unknown, now: Date = new Date()): JournalEvent[] {
  const ceiling = plausibleCeiling(now);
  return Array.isArray(value)
    ? value
        .filter((event): event is JournalEvent => isJournalEvent(event) && event.d <= ceiling)
        .map((event) => {
          if (event.k === 'st') return { ...event, cs: readCranSemantics(event.cs) };
          if (event.k === 'fl') return {
            ...event,
            scope: event.scope === 'method' || event.scope === 'disciplinary-check' ? event.scope : 'legacy-unverified',
          };
          return event;
        })
    : [];
}

export function sanitizeDays(value: unknown, now: Date = new Date()): string[] {
  const ceiling = plausibleCeiling(now);
  return Array.isArray(value) ? Array.from(new Set(value.filter((day): day is string => isDay(day) && day <= ceiling))).sort() : [];
}
