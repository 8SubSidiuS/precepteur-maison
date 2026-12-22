import { isDeepStrictEqual } from 'node:util';
import { randomBytes, randomUUID } from 'node:crypto';
import { addDaysToIsoDay } from '@/engines/daily-life/day-clock';
import { agentFamilyGeneration, withAgentLifecycle } from '@/server/agent/lifecycle';
import { readSyncConfig } from '@/server/sync/config';
import { AgentError, hash } from '@/server/agent/storage';
import { familyAccountById, type FamilyAccount } from '@/server/famille/sharing';
import { linkedChild } from '@/server/famille/child-accounts';
import { familyChildren } from '@/server/agent/service';
import { lessonAccess } from '@/server/famille/lesson-access';
import { parentConfirmation } from '@/server/sync/http';
import {
  choose,
  instructionSource,
  type Tip,
  END,
  MIN,
  paris,
  parentDefaults,
  reminderDelay,
  START,
  suggestTime,
  type Panel,
  type Person,
} from '@/shared/reminders';
import {
  childRecord,
  endpointId,
  entryFor,
  expire,
  presence,
  readRecords,
  releaseOwner,
  save,
  type Command,
  type Entry,
  type Family,
  type Records,
} from './store';
import { currentDevice, publicKey, send, validSubscription } from './push';
import { emptyAgenda, readAgenda, type Agenda } from './agenda';

const refusal = (msg = 'L’accès a changé. Recharger la page, puis recommencer.', code = 403) =>
  new AgentError(msg, code);
function scopeOf(a: FamilyAccount) {
  return hash([a.accountId, a.kind, ...(a.kind === 'parent' ? a.grantIds : [])].join('/'));
}
export async function identity(request: Request, person: Person, child: string) {
  const { account, scope, pupil } = await lessonAccess(request);
  if (scope instanceof Response || (scope && !scope.includes(child))) throw refusal();
  const adult = account?.kind === 'parent' || account?.kind === 'responsible';
  const linked = !!account && pupil === child;
  if (person === 'parent' && !adult) throw refusal();
  if (person === 'parent' && account?.kind === 'responsible' && !(await parentConfirmation(request)))
    throw refusal('Confirmez votre identité dans les réglages de l’Espace Parents.', 401);
  const c = (await familyChildren()).find((k) => k.key === child);
  if (!c) throw refusal();
  const scopeId = account ? scopeOf(account) : 'paired';
  return {
    person,
    child,
    name: c.name,
    account: account?.accountId,
    scope: scopeId,
    canSubscribe: person === 'parent' || linked,
    canManage: person === 'parent' && account?.kind === 'responsible',
    context: hash(JSON.stringify([person, child, scopeId, readSyncConfig().code, agentFamilyGeneration()])),
  };
}
export type Identity = Awaited<ReturnType<typeof identity>>;
export async function authorized(entry: Entry, child: string) {
  const a = await familyAccountById(entry.account);
  if (!a || entry.scope !== scopeOf(a)) return;
  if (entry.person === 'parent') {
    if (a.kind === 'responsible' || (a.kind === 'parent' && a.childKeys.includes(child))) return a;
  } else if (a.kind === 'uninvited' && entry.child === child && (await linkedChild(a.accountId)) === child)
    return a;
}
export function todayPlan(f: Family, agenda: Agenda, now: number) {
  const { day, minute } = paris(now);
  const tasks = agenda.tasks.filter((t) => !f.elsewhere.some((e) => e.token === t.token));
  const later =
    f.later &&
    (f.later.day > day || (f.later.day === day && minute < f.later.at + 5)) &&
    tasks.some((t) => t.token === f.later?.token)
      ? f.later
      : undefined;
  const pc = f.pc?.day === day && tasks.some((t) => t.token === f.pc?.token) ? f.pc.token : undefined;
  const next = choose(tasks, day, pc ?? (later?.day === day ? later.token : undefined));
  const tomorrowDay = addDaysToIsoDay(day, 1);
  const tomorrow = tasks.filter((t) => t.kind === 'mission' && t.due === tomorrowDay);
  // Calculer la charge sur la même liste que le rappel, déduction faite du travail déjà fait ailleurs.
  const load = new Map<string, number>();
  for (const t of tasks)
    if (t.kind === 'mission' && t.due && !t.planned && t.due > tomorrowDay)
      load.set(t.due, (load.get(t.due) ?? 0) + 1);
  const overloaded = [...load]
    .filter(([, n]) => n >= 3)
    .map(([date]) => date)
    .sort()[0];
  return { next, tomorrow, later, pc, overloaded };
}
function helpTip(a: Agenda, work: string, step?: number, matches: (t: Tip) => boolean = () => true) {
  const tips = a.tips.get(work);
  if (!tips?.length) return;
  if (step !== undefined) return tips.find((t) => t.step === step && matches(t));
  const general: Tip = { title: tips[0].title, question: 'Quelle partie aimerais-tu qu’on relise ensemble ?' };
  return matches(general) ? general : undefined;
}
function childAction(f: Family, a: Agenda, cmd: Command, now: number) {
  const { day, minute, weekday } = paris(now);
  const original = f.settings.hours[weekday];
  const conflict = () => refusal('Ton programme a changé. Ouvre à nouveau tes rappels.', 409);
  // Seul le créneau effectivement présenté peut être remplacé depuis un autre appareil.
  if (cmd.action === 'book' || cmd.action === 'postpone' || cmd.action === 'pc' || cmd.action === 'quiet') {
    const current = todayPlan(f, a, now).later;
    const replacesAny = cmd.action === 'book' || cmd.action === 'postpone';
    const relevant = (slot?: Panel['later']) => (replacesAny || slot?.day === day ? slot : undefined);
    if (!isDeepStrictEqual(relevant(current), relevant(cmd.previous)))
      throw refusal('Ton rendez-vous a changé. Vérifie le nouvel horaire avant de choisir.', 409);
  }
  switch (cmd.action) {
    case 'ask': {
      if (f.request) throw refusal('Tu as déjà demandé de l’aide.', 409);
      if (f.asked.length >= 4) throw refusal('Tu as déjà demandé de l’aide quatre fois en une heure. Garde cette étape pour la revoir avec un adulte.', 429);
      // L’écran de l’enfant peut afficher une ancienne publication ou la variante courte.
      // Conserver l’appel à l’aide, même si on ne peut pas retrouver cette consigne exacte.
      const tip =
        cmd.instruction && helpTip(a, cmd.work, cmd.step, (t) => hash(instructionSource(t)) === cmd.instruction);
      // Un exercice local peut ne pas être synchronisé. Ne jamais transmettre un texte libre.
      f.request = {
        id: randomUUID(),
        created: now,
        work: tip ? cmd.work : 'local',
        tipDigest: tip ? hash(JSON.stringify(tip)) : undefined,
        step: cmd.step,
        reason: cmd.reason,
      };
      f.asked.push(now);
      return;
    }
    case 'quiet':
      f.muted = day;
      if (f.later?.day === day) delete f.later;
      return;
    case 'cancelBook':
      if (
        !f.later ||
        f.later.day !== cmd.booking.day ||
        f.later.at !== cmd.booking.at ||
        f.later.token !== cmd.booking.token
      )
        throw conflict();
      if (f.later?.day === day) f.muted = day;
      delete f.later;
      return;
    case 'share':
      if (!a.reliable || a.challenges.at(-1)?.token !== cmd.token || f.shared?.day === day) throw conflict();
      f.shared = { token: cmd.token, day, at: now };
      return;
    case 'undo':
      f.elsewhere = f.elsewhere.filter((t) => t.token !== cmd.token);
      return;
    case 'elsewhere':
    case 'book':
    case 'postpone':
    case 'pc': {
      const current = a.tasks.find((t) => t.token === cmd.token);
      if (!a.reliable || !current || f.elsewhere.some((t) => t.token === cmd.token)) throw conflict();
      if (cmd.action === 'elsewhere') {
        f.elsewhere = [...f.elsewhere.slice(-149), { day, token: cmd.token }];
        if (f.request?.work === current.id) delete f.request;
        // Garder le créneau réservé : si la tâche disparaît, le moteur annule
        // le rappel prévu sans en proposer un autre le même jour.
        if (f.pc?.token === cmd.token) delete f.pc;
        return;
      }
      if (cmd.action === 'pc') {
        f.pc = { day, token: cmd.token };
        if (f.later?.day === day) delete f.later;
        f.muted = day;
        return;
      }
      const at = cmd.action === 'postpone' ? minute + 20 : cmd.at;
      const date = cmd.action === 'postpone' ? day : cmd.day;
      const already = f.postponed.some((t) => paris(t).day === day);
      if (
        at >= END ||
        at < START ||
        date <= f.settings.pauseUntil ||
        date < day ||
        date > addDaysToIsoDay(day, 1) ||
        (date === day && (at <= minute || already)) ||
        (current.due && date >= current.due && date !== day) ||
        (current.kind === 'exam' && date !== day)
      )
        throw refusal('Cet horaire n’est plus possible. Choisis-en un autre, avant la date du devoir ou du contrôle.', 409);
      if (date === day) {
        f.postponed.push(now);
        const start = original !== null ? original + reminderDelay(f.settings) : null;
        if (
          f.settings.style !== 'chosen' &&
          original !== null &&
          start !== null &&
          minute >= start &&
          minute < start + 60
        )
          f.feedback = [...f.feedback.slice(-29), { day, from: original, to: at }];
        delete f.muted;
      }
      delete f.pc;
      if (date > day) f.muted = day;
      f.later = { day: date, at, token: cmd.token, requested: date === day };
      return;
    }
    default:
      throw refusal();
  }
}
function adultAction(f: Family, who: Identity, cmd: Command, now: number) {
  if (cmd.action === 'claim') {
    const r = f.request;
    if (!r || cmd.id !== r.id || r.owner)
      throw refusal('Quelqu’un s’occupe déjà de cette demande, ou elle a été annulée.', 409);
    r.owner = who.account;
    r.ownerScope = who.scope;
    r.eta = now + cmd.minutes * MIN;
    r.delayed = cmd.minutes === 10;
    f.taken.push(now);
    return;
  }
  if (!who.canManage) throw refusal();
  if (cmd.action !== 'settings' && cmd.action !== 'dismiss') throw refusal();
  if (!isDeepStrictEqual(f.settings, cmd.previous))
    throw refusal('Les horaires ont changé sur un autre appareil. Vérifiez-les avant de continuer.', 409);
  if (cmd.action === 'settings') {
    f.settings = cmd.settings;
    if (f.later && f.later.day <= cmd.settings.pauseUntil) delete f.later;
  }
  f.feedback = [];
  f.lastSuggestion = paris(now).day;
}
function modify(data: Records, who: Identity, cmd: Command, a: Agenda, now: number) {
  const f = childRecord(data, who.child);
  if (
    cmd.action === 'subscribe' ||
    cmd.action === 'unsubscribe' ||
    cmd.action === 'prefs' ||
    cmd.action === 'test'
  ) {
    if (!who.canSubscribe || !who.account) throw refusal();
    const entry = entryFor(data, who.account, who.scope, who.person === 'child' ? who.child : undefined);
    const key = publicKey();
    if (
      cmd.action !== 'prefs' &&
      (cmd.action === 'subscribe' ? cmd.previous : cmd.endpointId) !==
        (entry.sub ? endpointId(entry.sub) : undefined)
    )
      throw refusal('Les rappels sont maintenant reliés à un autre téléphone. Rien n’a été changé ici.', 409);
    if (cmd.action === 'subscribe') {
      if (!key || !validSubscription(cmd.sub)) throw refusal('Cet appareil ne peut pas recevoir les rappels.', 400);
      for (const other of data.accounts)
        if (other.sub?.endpoint === cmd.sub.endpoint || other.account === who.account) delete other.sub;
      // Le délai suit le compte, la confirmation concerne uniquement cet abonnement.
      delete entry.testTag;
      entry.sub = cmd.sub;
      entry.vapid = hash(key);
    } else if (cmd.action === 'unsubscribe') delete entry.sub;
    else if (cmd.action === 'prefs' && who.person === 'parent') {
      if (!isDeepStrictEqual(entry.prefs, cmd.previous))
        throw refusal('Vos alertes ont changé sur un autre appareil. Vérifiez-les avant de continuer.', 409);
      entry.prefs = cmd.prefs;
    } else if (cmd.action === 'test' && entry.sub && currentDevice(entry, key)) {
      if (entry.lastTest && now - entry.lastTest < MIN)
        throw refusal('Un essai vient de partir. Attendre une minute avant le prochain.', 429);
      entry.lastTest = now;
      entry.testTag = randomBytes(18).toString('base64url');
      return { sub: entry.sub, scope: entry.scope, vapid: entry.vapid, tag: entry.testTag };
    } else throw refusal();
  } else if (cmd.action === 'close') {
    if (!f.request || cmd.id !== f.request.id || (who.person === 'parent' && f.request.owner !== who.account))
      throw refusal('Cette demande d’aide n’est plus la même. Recharger la page pour voir la nouvelle.', 409);
    delete f.request;
  } else if (who.person === 'parent') {
    if (cmd.action === 'claim' && who.account) entryFor(data, who.account, who.scope);
    adultAction(f, who, cmd, now);
  } else childAction(f, a, cmd, now);
}

export async function handle(who: Identity, cmd?: Command, receipt?: string | null, helpOnly = false) {
  const now = Date.now();
  const { day, minute } = paris(now);
  const child = who.child;
  if (cmd?.action === 'presence') {
    if (who.person !== 'child') throw refusal();
    presence(child, now, cmd.working);
    return { result: { ok: true } };
  }
  const data = await readRecords();
  const f = childRecord(data, child);
  expire(f, now);
  if (f.request?.owner) {
    const owner = data.accounts.find((s) => s.person === 'parent' && s.account === f.request?.owner);
    if (
      !owner ||
      (f.request.ownerScope && f.request.ownerScope !== owner.scope) ||
      !(await authorized(owner, child))
    ) {
      releaseOwner(f.request);
      await save(data);
    }
  }
  // Lire le statut d’une demande depuis un exercice ne nécessite aucune copie de la sauvegarde.
  const a: Agenda =
    helpOnly && !cmd && who.person === 'child'
      ? emptyAgenda()
      : await readAgenda(child, now, cmd?.action === 'ask' || !!f.request);
  const test = cmd && modify(data, who, cmd, a, now);
  if (cmd) await save(data);
  const parent = who.person === 'parent';
  const e = data.accounts.find(
    (s) => s.scope === who.scope && s.person === who.person && s.child === (parent ? undefined : child),
  );
  const r = f.request;
  const key = publicKey();
  const adults = data.accounts.filter((s) => s.person === 'parent' && currentDevice(s, key) && s.prefs.help);
  const possible = r || !parent ? await Promise.all(adults.map((p) => authorized(p, child))) : [];
  const owner = r?.owner && data.accounts.find((s) => s.person === 'parent' && s.account === r.owner);
  const ownerAccount = owner && (await authorized(owner, child));
  const ownerName = ownerAccount && 'name' in ownerAccount ? ownerAccount.name : undefined;
  // Ne pas rattacher la demande à une nouvelle version d’un exercice modifié entre-temps.
  const tip =
    parent && r?.tipDigest ? helpTip(a, r.work, r.step, (t) => hash(JSON.stringify(t)) === r.tipDigest) : undefined;
  // Un nouveau devoir terminé ne doit jamais remplacer le défi déjà proposé à la famille.
  const shared = f.shared?.day === day;
  const challenge = !a.reliable
    ? undefined
    : shared
      ? a.challenges.find((c) => c.token === f.shared?.token)
      : a.challenges.at(-1);
  const plan = todayPlan(f, a, now);
  const old =
    receipt &&
    data.deliveries.find((x) => x.key.slice(0, 28) === receipt && x.scope === who.scope && x.child === child);
  const changed = !!receipt && (!old || !plan.next || old.token !== plan.next.token || paris(old.at).day !== day);
  const view: Panel = {
    child,
    name: who.name,
    person: who.person,
    context: who.context,
    minute,
    day,
    canManage: who.canManage,
    canSubscribe: who.canSubscribe,
    publicKey: key,
    subscribed: currentDevice(e, key),
    endpointId: e?.sub ? endpointId(e.sub) : undefined,
    pushTest: e?.lastTest && currentDevice(e, key) && who.canSubscribe && now - e.lastTest < MIN
      ? { tag: e.testTag, remainingMs: Math.min(MIN, e.lastTest + MIN - now) }
      : undefined,
    prefs: e?.prefs ?? parentDefaults,
    settings: f.settings,
    available: possible.some(Boolean),
    live: (presence(child, now)?.until ?? 0) > now,
    reliable: a.reliable,
    ...plan,
    changed: !parent && changed,
    dinner: parent ? plan.next?.prompt?.dinner : undefined,
    muted: f.muted === day,
    elsewhere: a.tasks
      .filter((t) => f.elsewhere.some((x) => x.token === t.token))
      .map(({ token, title, id }) => ({ token, title, id })),
    request: r && {
      id: r.id,
      reason: r.reason,
      created: r.created,
      eta: r.eta,
      delayMinutes: r.delayed && r.eta ? Math.max(0, Math.ceil((r.eta - now) / MIN)) : undefined,
      mine: parent && r.owner === who.account,
      owner: ownerName,
    },
    // Le résumé sert à vérifier la version. Il ne fait pas partie de la réponse au parent.
    tip: tip ? { title: tip.title, step: tip.step, line: tip.line, question: tip.question } : undefined,
    challenge: parent ? (shared ? challenge : undefined) : challenge && { ...challenge, answer: '' },
    sharedChallenge: shared,
    suggestion:
      who.canManage &&
      f.settings.style !== 'chosen' &&
      (!f.lastSuggestion || day >= addDaysToIsoDay(f.lastSuggestion, 7))
        ? suggestTime(f.feedback, f.settings, day)
        : undefined,
    usedReport: f.postponed.some((t) => paris(t).day === day),
    overloaded: parent && a.reliable ? plan.overloaded : undefined,
    skipped: f.skipped.length,
    postponed: f.postponed.length,
    taken: f.taken.length,
  };
  if (!parent) {
    // Les pistes d’accompagnement sont réservées au parent.
    const forChild = (t: NonNullable<Panel['next']>) => {
      if (!t.prompt) return t;
      const { parent_question, dinner, ...prompt } = t.prompt;
      return { ...t, prompt };
    };
    if (view.next) {
      const current = helpTip(a, view.next.id, view.next.step);
      view.next = { ...forChild(view.next), instruction: current ? hash(instructionSource(current)) : undefined };
    }
    view.tomorrow = [];
  }
  return { result: view, test };
}
export async function testDelivery(test: NonNullable<Awaited<ReturnType<typeof handle>>['test']>, person: Person) {
  const { sub, scope, vapid } = test;
  const outcome = await send(sub, { ttl: 60, kind: 'test', role: person, tag: test.tag });
  if (outcome === 'expired') {
    await withAgentLifecycle(async () => {
      const data = await readRecords();
      const entry = data.accounts.find(
        (s) => s.scope === scope && s.vapid === vapid && s.sub?.endpoint === sub.endpoint,
      );
      if (entry) {
        delete entry.sub;
        await save(data);
      }
    });
    throw refusal('Le navigateur doit renouveler son inscription. Choisis « Activer sur cet appareil », puis refais un essai.', 410);
  }
  return outcome;
}
