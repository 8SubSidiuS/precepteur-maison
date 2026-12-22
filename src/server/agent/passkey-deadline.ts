/** Private clock/abort boundary, no authority. A started FS/native operation cannot be rolled back here. */
import { AuthSafetyError } from './auth-safety';

export const PASSKEY_OPERATION_MAX_MS = 5_000;
interface DeadlineOptions { readonly deadlineMs: number; readonly now: () => number; readonly signal: AbortSignal }
function refused(): never { throw new AuthSafetyError('fenced'); }
const time = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

/** Capture before the first await. Re-observation never extends this absolute deadline. */
export function createPasskeyDeadline(options: DeadlineOptions) {
  const clock = options.now, signal = options.signal, requested = options.deadlineMs;
  let previous = clock(), failed = false;
  if (!time(previous) || !time(requested) || requested <= previous || !time(previous + PASSKEY_OPERATION_MAX_MS)) refused();
  const deadlineMs = Math.min(requested, previous + PASSKEY_OPERATION_MAX_MS);
  function guard() {
    const current = clock();
    if (failed || !time(current) || current < previous || current >= deadlineMs || signal.aborted) {
      failed = true; refused();
    }
    previous = current;
  }
  async function run<T>(start: () => Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined, abort: (() => void) | undefined, stopped = false;
    const running = () => { if (stopped) refused(); guard(); };
    try {
      running();
      const timeout = new Promise<never>((_, reject) => {
        const fail = () => { failed = true; stopped = true; reject(new AuthSafetyError('fenced')); };
        abort = fail; signal.addEventListener('abort', fail, { once: true });
        timer = setTimeout(fail, deadlineMs - previous);
      });
      // Both race handlers exist before start's microtask. Synchronous throws,
      // aborts and clock changes cannot orphan an already started promise.
      const operation = Promise.resolve().then(() => { running(); return start(); });
      const result = await Promise.race([timeout, operation]); running(); return result;
    } finally { stopped = true; clearTimeout(timer); if (abort) signal.removeEventListener('abort', abort); }
  }
  guard(); return Object.freeze({ deadlineMs, guard, run });
}
export async function runPasskeyWithinDeadline<T>(start: () => Promise<T>, options: DeadlineOptions): Promise<T> {
  return createPasskeyDeadline(options).run(start);
}
