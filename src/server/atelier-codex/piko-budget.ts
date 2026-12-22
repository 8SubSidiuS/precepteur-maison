import type { Brief, LevelResponse } from '@/shared/piko-level';
import { takeRateLimit } from '@/server/rate-limit';
import type { Idea, proposalSchema } from '@/shared/piko';
import type { z } from 'zod';

type Proposal = z.infer<typeof proposalSchema> | LevelResponse;
const minute = 60_000;

/** One family per app process. This fast gate complements the persistent shared daily quota. */
export class PikoBudget {
  private cache = new Map<string, { expires: number; reply: Proposal }>();
  private next = 0;
  private failures = 0;
  private pending = 0;

  // Never queue a burst of reads behind the family lifecycle lock.
  enter(request: Request, write: boolean) {
    const rate = takeRateLimit(write ? 'piko-ideas' : 'piko-access', request,
      { limit: write ? 8 : 24, windowMs: minute });
    if (!rate.allowed) return { wait: rate.retryAfterS };
    if (this.pending >= 4) return { wait: 10 };
    this.pending++;
    return { leave: () => { this.pending--; } };
  }

  inspect(grant: string, idea: Idea | Brief, now = Date.now()) {
    // Random grant IDs are rotated on every new parental consent.
    const key = 'goal' in idea ? [grant, 'level', idea.goal, idea.count, idea.challenge].join('/')
      : [grant, 'reaction', idea.trigger, idea.move, idea.effect].join('/');
    const cached = this.cache.get(key);
    if (cached && cached.expires > now) return { key, reply: cached.reply, wait: 0 };
    return { key, wait: Math.max(0, Math.ceil((this.next - now) / 1000)) };
  }

  /** Free sentences are never used as a cache key, so nothing the child wrote stays in memory. */
  delay(now = Date.now()) { return { wait: Math.max(0, Math.ceil((this.next - now) / 1000)) }; }

  start(now = Date.now()) { this.next = now + 12_000; }

  failed(now = Date.now()) {
    this.failures = Math.min(5, this.failures + 1);
    // No background probe or automatic retry. Only a new explicit gesture can restart the worker.
    this.next = now + Math.min(300, 30 * 2 ** (this.failures - 1)) * 1000;
  }

  succeeded() { this.failures = 0; }

  remember(key: string, reply: Proposal, now = Date.now()) {
    this.failures = 0;
    for (const [k, item] of this.cache) if (now >= item.expires || k === key) this.cache.delete(k);
    if (this.cache.size >= 32) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, { reply, expires: now + 24 * 60 * minute });
  }
}

declare global {
  var __precepteurPikoBudget: PikoBudget | undefined;
}

export const pikoBudget = () => globalThis.__precepteurPikoBudget ??= new PikoBudget();
