import { isRecord } from './persistedShape';
import { activeChildStorageKey } from './childStorage';
import { unwrittenValue } from './storageHealth';
import { browserLocalStorage, CHILD_STORAGE_KEYS } from './storageKeys';
import { sanitizeDone, type LessonDoneRecords } from './lessonShelf';

export { sanitizeDone, type LessonDoneRecords } from './lessonShelf';
export type ResumePhase = 'carte' | 'ancrage' | 'anglais';
export type LessonResumeRecords = Record<string, ResumePhase>;
export type StartedLessonEvidence = {
  started: ReadonlySet<string>;
  /** Le document permet aussi d'établir qu'un cours est resté intact. */
  complete: boolean;
};

const RESUME_PHASES: readonly ResumePhase[] = ['carte', 'ancrage', 'anglais'];
// Format que le lecteur de réconciliation sait interpréter intégralement.
const SUPPORTED_LESSON_RECORD_VERSION = 1;

/** Ne garde que les reprises qui mènent à un temps connu. */
export function sanitizeResume(value: unknown): LessonResumeRecords {
  const clean: LessonResumeRecords = {};
  if (!isRecord(value)) return clean;
  for (const [lessonId, phase] of Object.entries(value)) {
    if (RESUME_PHASES.includes(phase as ResumePhase)) clean[lessonId] = phase as ResumePhase;
  }
  return clean;
}

const unreadable: StartedLessonEvidence = { started: new Set(), complete: false };

function readLessonEvidence(raw: string | null | undefined): StartedLessonEvidence {
  if (raw === undefined) return unreadable;
  if (raw === null) return { started: new Set(), complete: true };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.state) || parsed.version !== SUPPORTED_LESSON_RECORD_VERSION) return unreadable;
    const { done, resume } = parsed.state;
    const doneIds = Object.keys(sanitizeDone(done));
    const resumeIds = Object.keys(sanitizeResume(resume));
    return {
      started: new Set([...doneIds, ...resumeIds]),
      complete: isRecord(done) && doneIds.length === Object.keys(done).length &&
        isRecord(resume) && resumeIds.length === Object.keys(resume).length,
    };
  } catch {
    // Le document reste intact pour la prochaine relecture.
    return unreadable;
  }
}

/** Lit les signets du profil actif avant même l’hydratation du store des leçons. */
export function readStartedLessonIds(): StartedLessonEvidence {
  const key = activeChildStorageKey(CHILD_STORAGE_KEYS.lecons);
  if (!key) return unreadable;
  const pending = readLessonEvidence(unwrittenValue(key));
  let disk = unreadable;
  try {
    disk = readLessonEvidence(browserLocalStorage()?.getItem(key));
  } catch {
    // Une lecture impossible du disque ne retire pas une preuve locale.
  }
  return {
    started: new Set([...pending.started, ...disk.started]),
    complete: pending.complete && disk.complete,
  };
}
