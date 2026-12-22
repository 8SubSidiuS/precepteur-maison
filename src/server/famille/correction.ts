import { startLongReply, resumeLongReply } from '@/server/long-reply';
import { stepReviewContext, lessonReviewContext, type ReviewContext } from './review-context';
import { stepContext, rectangleTask, perimeterFeedback } from '@/shared/practice-context';
import { paperTransfer, transferInput } from './paper-transfer';
import { paperInput } from '@/shared/paper';
import { paperInstruction, paperJpeg } from './paper';
import { z } from 'zod';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { lessonInstruction } from './lesson-correction';
import { correctionInput, lessonCorrectionInput, type CorrectionPair, type Suggestion } from '@/shared/correction';
import { canReview } from '@/shared/homeworkAnswer';
import { acceptsCorrection } from '@/server/agent/correction-policy';
import { identifies, privateText } from '@/shared/privateText';
import { agentFamilyGeneration, withAgentLifecycle } from '@/server/agent/lifecycle';
import { agentOrigin, familyChildren } from '@/server/agent/service';
import { hash, transaction } from '@/server/agent/storage';
import { AtelierWorkerError, correctPractice, correctPaper, pikoConfigured } from '@/server/atelier-codex/provider';
import { readJsonLimited } from '@/server/body';
import { takeRateLimit } from '@/server/rate-limit';
import { readSyncConfig, isChildKey } from '@/server/sync/config';
import { childAuthorityKeys, getDeviceRegistry, isDeviceToken } from '@/server/sync/devices';
import { jsonNoStore } from '@/server/sync/http';
import { readCookie, SYNC_COOKIE } from '@/server/sync/pairing';
import { directory } from './homework';
import { readPorteIdentity, readPorteAssertionKey } from './porte-assertion';
import { familyAccountById } from './sharing';

const check = z.object({ child: z.string().max(100), missionId: z.string().min(1).max(160) }).strict();
const receipt = z.object({ child: z.string().max(100), receipt: z.uuid() }).strict();
// Journal technique sans contenu : sans lui, un échec ne laissait aucune trace à diagnostiquer.
const log = (entry: object) => console.info('[precepteur.codex] ' + JSON.stringify(entry));
const reply = (value: object, status = 200) =>
  jsonNoStore(value, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function correctSchoolwork(request: Request) {
  try {
    const generation = agentFamilyGeneration();
    const config = readSyncConfig();
    if (request.headers.get('origin') !== agentOrigin() ||
        request.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply({}, 403);
    if (!takeRateLimit('practice', request, { limit: 40, windowMs: 60000 }).allowed) return reply({}, 429);
    const accountId = readPorteIdentity(request)?.accountId;
    const token = readCookie(request, SYNC_COOKIE);
    const raw = await readJsonLimited(request, request.headers.get('x-paper') === '1' ? 492000 : 60000);
    if (!raw.ok) return reply({}, 400);
    const data = z.union([receipt, check, correctionInput, lessonCorrectionInput, paperInput, transferInput]).safeParse(raw.body);
    if (!data.success || !isChildKey(data.data.child)) return reply({}, 400);
    const input = data.data;
    const { child } = input;
    const owner = hash(JSON.stringify([accountId || token, generation, child, config.dataDir, config.code]));
    const target = 'paper' in input ? input.paper : 'receipt' in input ? { missionId: '' } : input;
    const quota = () => takeRateLimit('correction', request, { limit: 12, windowMs: 60000 }).allowed &&
      takeRateLimit('correction-day', request, { limit: 200, windowMs: 86400000 }).allowed;
    const lesson = 'lessonId' in input ? input : undefined;
    const authorize = (signal: AbortSignal = request.signal) => withAgentLifecycle(async () => {
      const current = readSyncConfig();
      if (signal.aborted || generation !== agentFamilyGeneration() || !current.enabled || !current.code ||
          current.code !== config.code || current.dataDir !== config.dataDir) return null;
      if (accountId) {
        const account = await familyAccountById(accountId);
        if (!account || !(await directory(account)).children.some(c => c.key === child)) return null;
      } else {
        if (readPorteAssertionKey() || !isDeviceToken(token)) return null;
        const device = await getDeviceRegistry(current.dataDir, current.code).findByToken(token);
        if (!device || device.familyAccountId || !childAuthorityKeys(device).includes(child)) return null;
      }
      const family = await familyChildren();
      if (!family.some(c => c.key === child)) return null;
      return transaction(state => {
        const d = state.drafts.find(row => row.child === child && ('missionId' in target
          ? row.delivery?.mission?.missionId === target.missionId
          : row.delivery?.lesson?.lessonId === target.lessonId));
        const names = family.flatMap(c => 'placeholder' in c && c.placeholder ? [] : c.name.split(/[\s-]/u));
        if (child !== 'default') names.push(child);
        if (d?.review?.reviewedBy) names.push(...d.review.reviewedBy.split(/[\s-]/u));
        const steps = new Map<number, string>();
        const contexts = new Map<number, ReviewContext>();
        const enabled = process.env.PRECEPTEUR_CORRECTION_CODEX === '1' && pikoConfigured();
        const released = d?.review && acceptsCorrection(d) && d.delivery && d.delivery.release_on <= localIsoDay(new Date());
        const policy = d?.review?.correctionPolicy ?? d?.review?.school_ai_policy;
        const allowed = released && policy === 'allowed';
        // N'indiquer une autorisation manquante que pour une vraie question de
        // cette version publiée, jamais pour un enfant ou un contenu inaccessible.
        const instruction = lesson && (!d || released) ? lessonInstruction(lesson, d?.delivery?.lesson) : undefined;
        const needsPermission = !!instruction && !!released && policy === 'unknown';
        const add = (step: number, instruction?: string, context?: ReviewContext) => {
          if (!instruction || instruction.length > 1200 || identifies(instruction, names)) return;
          steps.set(step, instruction);
          if (context) contexts.set(step, context);
        };
        if ('paper' in input) {
          const member = family.find(c => c.key === child && !('placeholder' in c && c.placeholder));
          if (enabled && allowed && d && member?.createdAtUtc && state.paperCorrectionChildren?.[child] === member.createdAtUtc)
            add(1, paperInstruction(input.paper, d));
        } else if (enabled && lesson) {
          // Aucune donnée ni consigne privée pour les trois défis du catalogue intégré.
          // Une leçon publiée ou révisée reste soumise à l'autorisation de sa propre version.
          if (!d || allowed) add(1, instruction, lessonReviewContext(lesson, d?.delivery?.lesson, names));
        } else if (enabled && allowed && d?.delivery?.mission) {
          for (const step of d.delivery.mission.steps) {
            if (!canReview(d.delivery.mission, step)) continue;
            add(step.stepNumber, stepContext(d.delivery.mission, step).instruction,
              stepReviewContext(d.delivery.mission, step, names));
          }
        }
        return { steps, contexts, names, needsPermission, version: d?.version, updated: d?.updated };
      }, { write: false });
    });
    const admission = await authorize();
    if (!admission) return reply({}, 403);
    if ('receipt' in input) {
      const next = await resumeLongReply(owner, input.receipt, request.signal);
      return next ? reply(next.body, next.status) : reply({}, 410);
    }
    if ('paper' in input) {
      const instruction = admission.steps.get(1);
      if ('transfer' in input) {
        const identity = [accountId || token, generation, child, config.dataDir, config.code];
        const edition = JSON.stringify([admission.version, admission.updated]);
        const owner = instruction ? hash(JSON.stringify([...identity, edition, input.paper, instruction])) : undefined;
        const homework = 'missionId' in input.paper ? {
          scope: hash(JSON.stringify([...identity, input.paper.missionId])),
          step: input.paper.step, edition,
        } : undefined;
        return await paperTransfer(request, input.transfer, owner, homework, async () => {
          const next = await authorize();
          return !!next && !!instruction && next.steps.get(1) === instruction &&
            next.version === admission.version && next.updated === admission.updated;
        });
      }
      if (!input.submission) return reply({ allowed: !!instruction });
      if (!instruction) return reply({}, 403);
      if (!quota()) return reply({}, 429);
      const jpeg = await paperJpeg(input.submission.jpeg);
      if (!jpeg) return reply({}, 422);
      const current = async (signal?: AbortSignal) => {
        const next = await authorize(signal);
        return next && next.steps.get(1) === instruction && next.version === admission.version &&
          next.updated === admission.updated ? next : null;
      };
      if (!await current()) return reply({}, 409);
      const outcome = await startLongReply(owner, request.signal, signal => observed('feuille', async () => {
        const feedback = await correctPaper({ instruction, jpeg }, signal);
        const after = await current(signal);
        if (!after) return { body: {}, status: 409 };
        if (identifies([feedback.explanation, feedback.hint, ...feedback.marks.map(m => m.label)].join(' '), after.names))
          return { body: {}, status: 422 };
        return { body: { feedback }, status: 200 };
      }));
      return reply(outcome.body, outcome.status);
    }
    const answers = 'answers' in input ? input.answers : lesson?.answer ? [{ step: 1, answer: lesson.answer, previous: lesson.previous }] : null;
    const intent = 'answers' in input ? input.intent : lesson?.intent;
    const remark = 'answers' in input ? input.remark : lesson?.remark;
    if (!answers && admission.needsPermission) return reply({ allowed: false, reason: 'permission' });
    if (!answers) return reply(lesson ? { allowed: admission.steps.has(1) } : { steps: [...admission.steps.keys()] });
    const pairs: CorrectionPair[] = [];
    const indices: number[] = [];
    for (const { step, answer, previous } of answers) {
      const instruction = admission.steps.get(step);
      if (!instruction || privateText(answer, admission.names, instruction)) continue;
      const shared = (text?: string) => text && !privateText(text, admission.names, instruction) ? text : undefined;
      const extra = { ...admission.contexts.get(step), previous: shared(previous), remark: shared(remark), intent };
      pairs.push({ instruction, answer, ...Object.fromEntries(Object.entries(extra).filter(([, value]) => value)) });
      indices.push(step);
    }
    if (!pairs.length) return reply(lesson ? { suggestion: null } : { results: [] });
    // Les anciens clients restent compatibles. Le registre ne conserve ni texte,
    // ni empreinte du texte, ni avis. Un résultat inconnu exige un nouveau geste.
    const attempts = request.headers.get('x-review-attempts');
    if (!lesson && !intent && 'answers' in input && attempts !== null) {
      const ids = attempts.split(',');
      if (ids.length !== input.answers.length || ids.some(id => !/^[a-f0-9-]{36}$/u.test(id))) return reply({},400);
      const keys = indices.map(step => hash(JSON.stringify([child,input.missionId,admission.version,step,
        ids[input.answers.findIndex(a=>a.step===step)]])));
      const claimed = await transaction(state => {
        const claims = state.correctionClaims ??= [];
        if (claims.some(c => keys.includes(c.key))) return false;
        claims.push(...keys.map(key => ({ key, at: Date.now() })));
        return true;
      });
      if (!claimed) return reply({},409);
    }
    if (!quota()) return reply({}, 429);
    // Ni verrou familial ni transaction pendant l'appel réseau.
    const outcome = await startLongReply(owner, request.signal, signal => observed(intent ?? 'relire', async () => {
      const feedback = await correctPractice(pairs, signal);
      const after = await authorize(signal);
      if (!after || after.version !== admission.version || after.updated !== admission.updated) return { body: {}, status: 409 };
      let dropped = 0;
      const results = feedback.flatMap((suggestion, i) => {
        const pair = pairs[i];
        if (!pair || !suggestion || after.steps.get(indices[i]) !== pair.instruction ||
            privateText(pair.answer, after.names, pair.instruction) || identifies(Object.values(suggestion).join(' '), after.names)) {
          dropped++;
          return [];
        }
        // Anciens clients qui sollicitent encore le modèle sur un résultat calculable.
        const rectangle = !lesson && rectangleTask(pair.instruction, pair.instruction);
        const local = rectangle && perimeterFeedback(rectangle, pair.answer);
        const conflict = local && suggestion.status !== local.status && suggestion.status !== 'incertain' &&
          (!intent || (suggestion.status === 'solide' || suggestion.status === 'formulation') !== (local.status === 'solide'));
        if (conflict)
          return [{ step: indices[i], suggestion: { status: 'incertain' as const, excerpt: '', example: '',
            explanation: 'Le calcul et la relecture ne donnent pas le même avis. Ta réponse reste à vérifier.',
            hint: 'Refais le tour avec un adulte en comptant chaque côté.' } }];
        return [{ step: indices[i], suggestion: intent === 'conseil' ? withoutAnswer(suggestion, pair) : suggestion }];
      });
      if (dropped) log({ event: 'avis_ecarte', kind: intent ?? 'relire', count: dropped });
      return { body: lesson ? { suggestion: results[0]?.suggestion ?? null } : { results }, status: 200 };
    }));
    return reply(outcome.body, outcome.status);
  } catch {
    log({ event: 'erreur', kind: 'requete' });
    return reply({}, 503);
  }
}

// Un conseil ne doit pas livrer le corrigé, même si le modèle s'oublie.
function withoutAnswer(suggestion: Suggestion, pair: CorrectionPair): Suggestion {
  if (suggestion.status === 'solide' || !pair.reference) return suggestion;
  const plain = (text: string) => ' ' + text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
  const known = plain([pair.answer, pair.instruction].join(' '));
  const secrets = pair.reference.split(' / ').map(plain).filter(text => text.trim() && !known.includes(text));
  const leaks = (text: string) => secrets.some(secret => plain(text).includes(secret));
  if (!leaks(suggestion.explanation) && !leaks(suggestion.hint)) return suggestion;
  return { ...suggestion,
    explanation: leaks(suggestion.explanation) ? 'Ton idée n’est pas encore complète. Reprends la question mot par mot.' : suggestion.explanation,
    hint: leaks(suggestion.hint) ? 'Cherche dans la leçon ou le document le passage qui répond à la question.' : suggestion.hint };
}

async function observed(kind: string, work: () => Promise<{ body: object; status: number }>) {
  const start = Date.now();
  let status = 503;
  let reason: string | undefined;
  try {
    const outcome = await work();
    status = outcome.status;
    return outcome;
  } catch (e) {
    if (e instanceof AtelierWorkerError) {
      status = e.code === 'busy' ? 429 : 503;
      reason = e.code;
    } else reason = e instanceof Error ? e.name : 'inconnu';
    return { body: {}, status };
  } finally {
    log({ event: 'relecture', kind, status, ms: Date.now() - start, ...(reason && { reason }) });
  }
}
