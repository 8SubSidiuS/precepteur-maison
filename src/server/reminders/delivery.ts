import { familyChildren } from '@/server/agent/service';
import { withAgentLifecycle } from '@/server/agent/lifecycle';
import { hash } from '@/server/agent/storage';
import { readSyncConfig } from '@/server/sync/config';
import {
  childReminder,
  END,
  MIN,
  paris,
  reminderMinutesLeft,
  reminderWindow,
  START,
  type PushKind,
} from '@/shared/reminders';
import { readAgenda } from './agenda';
import { authorized, todayPlan } from './service';
import {
  childRecord,
  endpointId,
  expire,
  presence,
  readRecords,
  save,
  type Records,
  type Entry,
  type Family,
} from './store';
import { currentDevice, enabled, publicKey, send } from './push';

export function reserve(
  data: Records,
  key: string,
  endpoint: string,
  now: number,
  context?: { scope: string; child: string; token?: string },
) {
  const prior = data.deliveries.find((d) => d.key === key);
  if (prior) {
    if (
      !prior.retry ||
      prior.retry > now ||
      prior.attempts >= 2 ||
      prior.endpoint !== endpoint ||
      prior.token !== context?.token ||
      prior.child !== context?.child
    )
      return false;
    delete prior.retry;
    prior.attempts++;
  } else data.deliveries.push({ key, endpoint, at: now, attempts: 1, ...context });
  return true;
}
type Plan = { kind: PushKind; key: string; ttl: number; token?: string };
// Une durée maximale relative, bornée à la seconde par la fin du créneau à Paris.
function scheduledTTL(now: number, minutesLeft: number, max: number) {
  return Math.min(max, Math.floor((minutesLeft * MIN - (now % MIN)) / 1000));
}
async function plan(data: Records, e: Entry, child: string, f: Family, now: number): Promise<Plan | undefined> {
  const clock = paris(now),
    { day, minute } = clock;
  expire(f, now);
  const recent = presence(child, now);
  const active = !!recent && recent.until > now;
  const worked = !!recent?.worked && paris(recent.worked).day === day;
  const parent = e.person === 'parent';
  const make = (kind: PushKind, reason: string, ttl = 600) => ({
    kind,
    key: hash([e.scope, reason].join('/')),
    ttl,
  });
  if (parent && f.request && !f.request.owner && e.prefs.help && now - f.request.created < 5 * MIN)
    return make('help', f.request.id, Math.max(1, Math.floor((f.request.created + 5 * MIN - now) / 1000)));
  if (minute < START || minute >= END || day <= f.settings.pauseUntil) return;
  const slot = f.later?.day === day ? f.later : undefined;
  const key = hash([e.scope, day + (parent ? '/point' : slot?.requested ? '/report' : '/auto')].join('/'));
  if (data.deliveries.some((d) => d.key === key && !d.retry)) return;
  if (parent) {
    if (e.prefs.evening && minute >= e.prefs.at && minute < e.prefs.at + 30 && !active && !f.request) {
      const a = await readAgenda(child, now);
      if (a.reliable && todayPlan(f, a, now).tomorrow.length)
        return { key, kind: 'evening', ttl: scheduledTTL(now, Math.min(END, e.prefs.at + 30) - minute, 600) };
    }
    if (f.shared?.day === day && e.prefs.challenge && now - f.shared.at < 5 * MIN) {
      const a = await readAgenda(child, now);
      if (a.reliable && a.challenges.some((c) => c.token === f.shared?.token))
        return {
          key,
          kind: 'challenge',
          token: f.shared.token,
          ttl: scheduledTTL(now, END - minute, Math.floor((f.shared.at + 5 * MIN - now) / 1000)),
        };
    }
    return;
  }
  const remaining = reminderMinutesLeft(clock, f.settings, slot);
  if (!remaining) return;
  const a = await readAgenda(child, now);
  const { next } = todayPlan(f, a, now);
  const kind = childReminder(
    next,
    { active, reliable: a.reliable, worked, quiet: f.muted === day, helped: !!f.request },
    slot,
  );
  if (kind)
    return {
      key,
      kind,
      token: next?.token,
      ttl: scheduledTTL(now, remaining, 300),
    };
  // Ne pas réveiller un rappel automatique après le départ de l’enfant de son ordinateur.
  if (next && a.reliable && (!slot || slot.token === next.token) && !f.skipped.some((t) => paris(t).day === day))
    f.skipped.push(now);
  const previous = data.deliveries.find((d) => d.key === key);
  if (previous) delete previous.retry;
  else data.deliveries.push({ key, endpoint: 'skipped', attempts: 0, at: now });
  await save(data);
}

async function prepare(scope: string, child: string) {
  const data = await readRecords();
  const entry = data.accounts.find((s) => s.scope === scope && s.sub);
  if (!entry?.sub || !currentDevice(entry, publicKey()) || (entry.child && entry.child !== child)) return;
  const f = childRecord(data, child);
  if (!(await authorized(entry, child))) {
    // Le compte ne peut plus recevoir d’alerte pour cet enfant. Ne pas supprimer
    // le téléphone d’un parent encore autorisé pour un autre enfant.
    const stillAllowed =
      entry.person === 'parent' &&
      (await Promise.all((await familyChildren()).map((c) => authorized(entry, c.key)))).some(Boolean);
    if (!stillAllowed) {
      data.accounts = data.accounts.filter((a) => a !== entry);
      await save(data);
    }
    return;
  }
  const now = Date.now();
  const task = await plan(data, entry, child, f, now);
  if (
    !task ||
    task.ttl < 1 ||
    !reserve(data, task.key, endpointId(entry.sub), now, { scope, child, token: task.token })
  )
    return;
  await save(data);
  return { ...task, expires: now + task.ttl * 1000, role: entry.person, sub: entry.sub, vapid: entry.vapid };
}
declare global {
  var __precepteurPushTimer: ReturnType<typeof setInterval> | undefined;
}
export async function dispatch(onlyChild?: string) {
  const key = publicKey();
  if (!enabled() || !key || !readSyncConfig().enabled) return;
  const jobs = await withAgentLifecycle(async () => {
    const data = await readRecords();
    const entries = data.accounts.filter((a) => currentDevice(a, key));
    if (!entries.length) return [];
    // La plupart des passages ne nécessitent aucune lecture du cartable ou des comptes.
    const now = Date.now(),
      clock = paris(now);
    // Le premier parent qui s’abonne ne crée pas de réglages pour toute la fratrie.
    // Ne charger l’annuaire complet que pendant le créneau du bilan.
    const evening =
      clock.minute >= START &&
      clock.minute < END &&
      entries.some(
        (e) =>
          e.person === 'parent' && e.prefs.evening && clock.minute >= e.prefs.at && clock.minute < e.prefs.at + 30,
      );
    const directory = evening ? (await familyChildren()).map((c) => c.key) : null;
    const children = (directory ?? Object.keys(data.children)).filter((c) => !onlyChild || c === onlyChild);
    const due = entries.flatMap((e) =>
      children
        .filter((child) => {
          if (e.child && e.child !== child) return false;
          const f = childRecord(data, child);
          if (e.person === 'child') return reminderWindow(clock, f.settings, f.later);
          if (e.prefs.help && f.request && !f.request.owner && now - f.request.created < 5 * MIN) return true;
          if (clock.minute < START || clock.minute >= END || clock.day <= f.settings.pauseUntil) return false;
          return (
            (e.prefs.evening && clock.minute >= e.prefs.at && clock.minute < e.prefs.at + 30) ||
            (e.prefs.challenge && f.shared && now - f.shared.at < 5 * MIN)
          );
        })
        .map((child) => ({ scope: e.scope, child })),
    );
    if (!due.length) return [];
    const current = new Set(directory ?? (await familyChildren()).map((c) => c.key));
    return due.filter((job) => current.has(job.child));
  });
  for (const { scope, child } of jobs) {
    // Réserver avant le réseau. Ne jamais bloquer les sauvegardes sur un service push lent.
    const job = await withAgentLifecycle(() => prepare(scope, child)).catch(() => undefined);
    if (!job) continue;
    const remaining = Math.min(job.ttl, Math.ceil((job.expires - Date.now()) / 1000));
    if (remaining < 1) continue;
    const outcome = await send(job.sub, {
      kind: job.kind,
      role: job.role,
      ttl: remaining,
      tag: job.key.slice(0, 28),
    });
    if (outcome === 'expired' || outcome === 'retry')
      await withAgentLifecycle(async () => {
        const data = await readRecords();
        const entry = data.accounts.find(
          (a) => a.scope === scope && a.vapid === job.vapid && a.sub?.endpoint === job.sub.endpoint,
        );
        const receipt = data.deliveries.find((s) => s.key === job.key);
        if (!entry || !receipt) return;
        if (outcome === 'expired') delete entry.sub;
        else if (receipt.attempts === 1) receipt.retry = Date.now() + MIN;
        await save(data);
      });
  }
}
export function startReminders() {
  if (globalThis.__precepteurPushTimer || !enabled() || !publicKey()) return;
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      await dispatch();
    } catch {
      console.warn('[Précepteur] Rappels suspendus pour ce passage.');
    } finally {
      busy = false;
    }
  }
  const timer = (globalThis.__precepteurPushTimer = setInterval(tick, MIN));
  timer.unref();
  void tick();
}
