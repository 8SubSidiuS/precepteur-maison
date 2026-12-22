'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ProjectStorageError, recoverJourneyDraft, saveDraft, type ProjectDraft, type ProjectRecord } from '@/stores/projects';

import { clearJourneyRecovery, keepJourneyRecovery, readJourneyRecovery } from '@/stores/projects/journeyRecovery';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { errorMessage } from '@/shared/errorMessage';

/** Le validateur peut réordonner les propriétés sans modifier le brouillon. */
function draftKey(draft: ProjectDraft): string {
  const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)])) : value;
  return JSON.stringify(canonical(draft));
}

export class ProjectDraftFenceError extends Error {
  readonly code = 'stale-selection';
  constructor() { super('Ton projet a changé entre-temps. Refais ton choix.'); }
}
export interface ProjectDraftFence {
  /** Copies deeply frozen; reads the refs, never a previous React render. */
  read(): Readonly<{ confirmed: ProjectRecord; draft: ProjectDraft }>;
  flush(): Promise<ProjectRecord>;
  transact(operation: (current: ProjectRecord) => Promise<ProjectRecord>): Promise<ProjectRecord>;
}
interface FenceState { mount: number; edit: number; confirmation: number; invalid: boolean }

function freezeView(value: unknown): void {
  if (!value || typeof value !== 'object') return;
  for (const child of Object.values(value)) freezeView(child);
  Object.freeze(value);
}

export function useProjectDraft(initial: ProjectRecord) {
  const [resume] = useState(() => readJourneyRecovery(initial));
  const startingRecord = resume?.confirmed ?? initial;
  const startingDraft = resume?.draft ?? initial.draft;
  const [record, setRecord] = useState(startingRecord);
  const [draft, setDraft] = useState(startingDraft);
  const [status, setStatus] = useState<'saved' | 'editing' | 'saving' | 'error'>(resume ? 'editing' : 'saved');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const confirmed = useRef(startingRecord), latest = useRef(startingDraft), alive = useRef(true);
  const recoveryToken = useRef(resume?.token ?? null);
  const secured = useRef<ProjectDraft | null>(null);
  const needsSave = useCallback(() => latest.current !== secured.current && draftKey(latest.current) !== draftKey(confirmed.current.draft), []);
  const markRecovered = useCallback(() => {
    secured.current = latest.current;
    clearJourneyRecovery(confirmed.current, recoveryToken.current);
    recoveryToken.current = null;
  }, []);
  const editGeneration = useRef(0);
  const mountGeneration = useRef(0), confirmationGeneration = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const assertFence = useCallback((fence: FenceState, confirmation = fence.confirmation) => {
    if (fence.invalid || !alive.current || fence.mount !== mountGeneration.current
      || fence.edit !== editGeneration.current || confirmation !== confirmationGeneration.current) {
      fence.invalid = true; throw new ProjectDraftFenceError();
    }
  }, []);
  const edit = useCallback((value: ProjectDraft | ((current: ProjectDraft) => ProjectDraft), alreadyConfirmed = false) => {
    const next = typeof value === 'function' ? value(latest.current) : value;
    // A caller's acknowledgement after an await must not replace a later edit
    // (or a more recent transaction). Transactions adopt their own clean draft.
    if (alreadyConfirmed) {
      if (draftKey(next) !== draftKey(confirmed.current.draft)
        || draftKey(latest.current) !== draftKey(next)) return;
    } else editGeneration.current += 1;
    latest.current = next;
    if (alive.current) { setDraft(next); setStatus(alreadyConfirmed ? 'saved' : 'editing'); }
  }, []);
  // Ownership belongs to this one queued task. Ordinary transactions called
  // during its await never inherit the fence, including an automatic flush.
  const enqueue = useCallback((operation: (current: ProjectRecord) => Promise<ProjectRecord>,
    fence?: FenceState, finish?: (next: ProjectRecord) => void) => {
    if (fence) {
      try { assertFence(fence); } catch (error) { return Promise.reject(error); }
    }
    if (alive.current) setStatus('saving');
    const task = chain.current.then(async () => {
      if (fence) assertFence(fence);
      const previousConfirmation = confirmationGeneration.current;
      const current = confirmed.current, generation = editGeneration.current;
      const wasClean = draftKey(latest.current) === draftKey(current.draft);
      const next = await operation(current);
      confirmed.current = next;
      confirmationGeneration.current += 1;
      // Keep the queue's source current even after unmount. A cleanup flush
      // queued behind this transaction must see its committed draft, not the old one.
      if (wasClean && editGeneration.current === generation) latest.current = next.draft;
      if (alive.current) { setRecord(next); setDraft(latest.current); setConflict(false); setError(''); setStatus(draftKey(latest.current) === draftKey(next.draft) ? 'saved' : 'editing'); }
      // A fence flush must include the storage's final enrichment, not just
      // the inner transaction. A late edit still prevents its adoption.
      finish?.(next);
      if (fence) {
        assertFence(fence, previousConfirmation + 1);
        fence.confirmation = confirmationGeneration.current;
      }
      return next;
    }).catch((e: unknown) => {
      if (fence) fence.invalid = true;
      if (alive.current) {
        if (fence && e instanceof ProjectDraftFenceError) setStatus(draftKey(latest.current) === draftKey(confirmed.current.draft) ? 'saved' : 'editing');
        else if (confirmed.current.kind === 'journey' && e instanceof ProjectStorageError && e.code === 'invalid' && !needsSave()) { setStatus('saved'); setError(''); }
        else { setConflict(e instanceof ProjectStorageError && e.code === 'conflict'); setStatus('error'); setError(errorMessage(e, 'L’enregistrement n’a pas marché. Ta dernière sauvegarde est gardée.')); }
      }
      throw e;
    });
    chain.current = task.catch(() => undefined);
    return task;
  }, [assertFence, needsSave]);
  const transact = useCallback((operation: (current: ProjectRecord) => Promise<ProjectRecord>) => enqueue(operation), [enqueue]);
  const flushTask = useCallback((fence?: FenceState) => {
    let snapshot: ProjectDraft | undefined, generation: number | undefined;
    const normalize = (next: ProjectRecord) => {
      // Le stockage peut enrichir les métadonnées (exemples déjà rencontrés).
      // Adopter sa réponse évite une boucle d'autosauvegarde, sans écraser une frappe plus récente.
      if (snapshot && editGeneration.current === generation && draftKey(latest.current) === draftKey(snapshot)) {
        latest.current = next.draft;
        clearJourneyRecovery(next, recoveryToken.current);
        recoveryToken.current = null;
        if (alive.current) { setDraft(next.draft); setStatus('saved'); }
      }
      return next;
    };
    const task = enqueue(current => {
      // Capture when this write reaches the head of the queue. Earlier
      // transactions may still replace the confirmed draft before then.
      snapshot = latest.current; generation = editGeneration.current;
      return draftKey(current.draft) === draftKey(snapshot) ? Promise.resolve(current)
        : saveDraft(current.ownerId, current.id, snapshot, current.revision);
    }, fence, fence ? normalize : undefined);
    // Preserve the existing ordinary flush's post-transaction normalization.
    return fence ? task : task.then(normalize);
  }, [enqueue]);
  const flush = useCallback(() => flushTask(), [flushTask]);
  const beginFence = useCallback((): ProjectDraftFence => {
    const fence: FenceState = { mount: mountGeneration.current, edit: editGeneration.current,
      confirmation: confirmationGeneration.current, invalid: false };
    assertFence(fence);
    return Object.freeze({
      read() {
        assertFence(fence);
        const view = structuredClone({ confirmed: confirmed.current, draft: latest.current });
        freezeView(view); return view;
      },
      flush: () => flushTask(fence),
      transact: (operation: (current: ProjectRecord) => Promise<ProjectRecord>) => enqueue(operation, fence),
    });
  }, [assertFence, enqueue, flushTask]);
  useEffect(() => {
    if (draftKey(draft) === draftKey(confirmed.current.draft)) {
      // Revenir à la valeur enregistrée avant le délai annule la dernière modification.
      setStatus(previous => previous === 'editing' ? 'saved' : previous);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      // A checkpoint may already be saving this draft. Wait outside the queue
      // and recheck its result before scheduling another ordinary transaction.
      // Even an empty ordinary transaction would invalidate its owner's fence.
      void chain.current.then(() => {
        if (cancelled || !alive.current
          || draftKey(latest.current) === draftKey(confirmed.current.draft)) return;
        return flush();
      }).catch(() => undefined);
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [draft, flush, record.revision]);
  useEffect(() => {
    alive.current = true;
    mountGeneration.current += 1;
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (needsSave()) { e.preventDefault(); e.returnValue = ''; }
    };
    window.addEventListener('beforeunload', beforeUnload);
    const keepForReturn = () => {
      if (confirmed.current.kind === 'journey' && needsSave()
        && useFamilyStore.getState().profiles.some(profile => profile.id === confirmed.current.ownerId)) {
        const backup = keepJourneyRecovery(confirmed.current, latest.current, recoveryToken.current);
        recoveryToken.current = backup.token;
        return backup.persisted;
      }
    };
    window.addEventListener('pagehide', keepForReturn);
    return () => {
      alive.current = false;
      mountGeneration.current += 1;
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('pagehide', keepForReturn);
      if (latest.current === secured.current) return;
      const hasLatestBackup = keepForReturn();
      void flush().catch(async error => {
        if (error instanceof ProjectStorageError && (error.code === 'deleted' || error.code === 'not-found')) {
          clearJourneyRecovery(confirmed.current, recoveryToken.current);
        }
        if (!alive.current && !hasLatestBackup && confirmed.current.kind === 'journey'
          && error instanceof ProjectStorageError && error.code === 'conflict') {
          await recoverJourneyDraft(confirmed.current.ownerId, confirmed.current, latest.current);
          clearJourneyRecovery(confirmed.current, recoveryToken.current);
        }
      }).catch(() => undefined);
    };
  }, [flush, needsSave]);
  return { record, draft, edit, transact, flush, beginFence, status, error, conflict, needsSave, markRecovered };
}
