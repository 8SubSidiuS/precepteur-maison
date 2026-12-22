'use client';

/**
 * Mémoire locale des leçons : celles déjà faites (affichage « Déjà faite ») et l'endroit où l'enfant
 * s'est arrêté s'il quitte une leçon en pause (on ne perd jamais sa progression).
 * Elle retient aussi les leçons rangées par un parent (`shelf`) : archivées (hors de la liste, à ressortir) ou supprimées de cet
 * appareil (pour de bon : une leçon de la famille relue par le compte ne revient pas).
 * Persistée dans le navigateur, une mémoire par enfant ; le store pédagogique du Précepteur n'est pas modifié.
 */

import { isIsoDateTime } from '@/stores/backupFormat';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { childJSONStorage, registerChildStore } from '@/stores/childStorage';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { sanitizeShelf, shelfState, type ShelvedLesson } from '@/stores/lessonShelf';
import { sanitizeDone, sanitizeResume, type LessonDoneRecords, type LessonResumeRecords, type ResumePhase } from '@/stores/lessonProgressRecords';
import { retryDeferredLessonReconciliation } from '@/stores/usePrecepteurStore';
import type { PuzzleBoard } from './data';
import type { FogStats } from './FogLoop';
import { fogStats, practiceBookmarkSchema, type PracticeBookmark } from './practiceBookmark';
import type { TrapStats } from './TrapLoop';

export { shelfState, type ShelvedLesson } from '@/stores/lessonShelf';
export type { ResumePhase } from '@/stores/lessonProgressRecords';

export interface MapBookmark {
  revision: string;
  selected: number;
  visited: number[];
  tried?: number[];
}

export interface PuzzleBookmark {
  practice?: { revision: string; fog: FogStats };
  revision: string;
  index: number;
  mode: 'ready' | 'build';
  board: PuzzleBoard;
}

export interface RoleAnswer {
  text: string;
  screen: 'write' | 'compare' | 'solved';
  sawModel: boolean;
  hadFeedback?: boolean;
  hintLevel: number;
}

export const emptyRoleAnswer: RoleAnswer = { text: '', screen: 'write', sawModel: false, hintLevel: 0 };

export interface RoleBookmark {
  revision: string;
  fog: FogStats;
  trap: TrapStats;
  standing: boolean;
  answer: RoleAnswer;
}

interface LessonProgressState {
  /** Leçon → nombre de fois terminée et dernière date (AAAA-MM-JJ). */
  done: LessonDoneRecords;
  /** Date d’origine des leçons reçues, conservée avec ce profil pour la lecture hors ligne. */
  createdAt: Record<string, string>;
  /** Leçon → temps où reprendre (absent = pas en cours). */
  resume: LessonResumeRecords;
  maps: Record<string, MapBookmark>;
  puzzles: Record<string, PuzzleBookmark>;
  roles: Record<string, RoleBookmark>;
  practice: Record<string, PracticeBookmark>;
  resumeExamIds: Record<string, string>;
  /** Leçon → rangée par un parent (absente : dans la liste). */
  shelf: Record<string, ShelvedLesson>;
  /** Archive ces leçons (une leçon supprimée le reste). */
  archiveLessons: (lessonIds: string[]) => void;
  /** Remet des leçons archivées dans la liste (une leçon supprimée ne revient pas). */
  restoreLessons: (lessonIds: string[]) => void;
  /** Supprime ces leçons de cet appareil, avec leur point de reprise ; ce qui a été fait (« Déjà faite ») reste. */
  deleteLessons: (lessonIds: string[]) => void;
  saveMap: (lessonId: string, bookmark: MapBookmark) => void;
  savePuzzle: (lessonId: string, bookmark: PuzzleBookmark) => void;
  saveRole: (lessonId: string, previous: RoleBookmark | undefined, next: RoleBookmark, fromPractice?: PracticeBookmark) => boolean;
  savePractice: (lessonId: string, previous: PracticeBookmark | undefined, previousRole: RoleBookmark | undefined, next: PracticeBookmark) => boolean;
  markDone: (lessonId: string) => void;
  setResume: (lessonId: string, phase: ResumePhase | null, examId?: string) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function sanitizeMaps(value: unknown): LessonProgressState['maps'] {
  const clean: LessonProgressState['maps'] = {};
  if (!isRecord(value)) return clean;
  for (const [id, entry] of Object.entries(value)) {
    if (!isRecord(entry)) continue;
    const { revision, selected, visited } = entry;
    if (typeof revision !== 'string' || !isIndex(selected) || !Array.isArray(visited) ||
        !visited.every(isIndex) || !visited.includes(selected) || !visited.includes(0)) continue;
    const tried = Array.isArray(entry.tried) ? entry.tried.filter(index => isIndex(index) && visited.includes(index)) : [];
    clean[id] = { revision, selected, visited: [...new Set(visited)], ...(tried.length > 0 && { tried: [...new Set(tried)] }) };
  }
  return clean;
}

function sanitizePuzzles(value: unknown, resume: LessonProgressState['resume']): LessonProgressState['puzzles'] {
  if (!isRecord(value)) return {};
  const clean: LessonProgressState['puzzles'] = {};
  const isBrick = (brick: unknown): brick is number | null => brick === null || isIndex(brick);
  for (const [id, entry] of Object.entries(value)) {
    if (resume[id] !== 'anglais' || !isRecord(entry)) continue;
    const { revision, index, mode, board } = entry;
    if (typeof revision !== 'string' || !isIndex(index) || (mode !== 'ready' && mode !== 'build') || !isRecord(board)) continue;
    const { slots, held } = board;
    if (!Array.isArray(slots) || !slots.every(isBrick) || !isBrick(held)) continue;
    const practice = entry.practice;
    const puzzle: PuzzleBookmark = { revision, index, mode, board: { slots, held } };
    if (isRecord(practice) && typeof practice.revision === 'string') {
      const saved = fogStats.safeParse(practice.fog);
      if (saved.success) puzzle.practice = { revision: practice.revision, fog: saved.data };
    }
    clean[id] = puzzle;
  }
  return clean;
}

function sanitizePractice(value: unknown, resume: LessonResumeRecords): LessonProgressState['practice'] {
  const clean: LessonProgressState['practice'] = {};
  if (!isRecord(value)) return clean;
  for (const [id, entry] of Object.entries(value)) {
    if (resume[id] !== 'ancrage') continue;
    const result = practiceBookmarkSchema.safeParse(entry);
    if (result.success) clean[id] = result.data;
  }
  return clean;
}

function without<T>(records: Record<string, T>, ids: ReadonlySet<string>): Record<string, T> {
  if (!Object.keys(records).some(id => ids.has(id))) return records;
  return Object.fromEntries(Object.entries(records).filter(([id]) => !ids.has(id)));
}

function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function sanitizeRoles(value: unknown, resume: LessonResumeRecords): LessonProgressState['roles'] {
  const clean: LessonProgressState['roles'] = {};
  if (!isRecord(value)) return clean;
  for (const [id, entry] of Object.entries(value)) {
    if (resume[id] !== 'ancrage' || !isRecord(entry)) continue;
    const { revision, standing, fog, trap, answer } = entry;
    if (typeof revision !== 'string' || typeof standing !== 'boolean' || !isRecord(fog) || !isRecord(trap) || !isRecord(answer)) continue;
    if (!isIndex(fog.found) || !isIndex(fog.shown) || !isIndex(trap.total) || !isIndex(trap.firstTry) || trap.firstTry > trap.total) continue;
    const { screen, text, sawModel, hintLevel } = answer;
    if ((screen !== 'write' && screen !== 'compare' && screen !== 'solved') || typeof text !== 'string' ||
        typeof sawModel !== 'boolean' || !isIndex(hintLevel) || hintLevel > 3 || (screen !== 'write' && !text.trim())) continue;
    const parsedFog = fogStats.safeParse(fog);
    clean[id] = { revision, standing, fog: parsedFog.success ? parsedFog.data : { found: fog.found, shown: fog.shown }, trap: { total: trap.total, firstTry: trap.firstTry },
      answer: { screen, text, hintLevel, sawModel: sawModel || hintLevel === 3, ...(answer.hadFeedback === true && {hadFeedback:true}) } };
  }
  return clean;
}

export const useLessonProgress = create<LessonProgressState>()(
  persist(
    (set, get) => ({
      done: {},
      createdAt: {},
      resume: {},
      maps: {},
      puzzles: {},
      roles: {},
      practice: {},
      resumeExamIds: {},
      shelf: {},
      archiveLessons: (lessonIds) => set((state) => {
        const day = today();
        const shelf = { ...state.shelf };
        for (const id of lessonIds) if (shelfState(shelf, id) !== 'deleted') shelf[id] = { state: 'archived', day };
        return { shelf };
      }),
      restoreLessons: (lessonIds) => set((state) => {
        const shelf = { ...state.shelf };
        for (const id of lessonIds) if (shelfState(shelf, id) === 'archived') delete shelf[id];
        return { shelf };
      }),
      deleteLessons: (lessonIds) => set((state) => {
        const day = today();
        const ids = new Set(lessonIds);
        const shelf = { ...state.shelf };
        for (const id of ids) shelf[id] = { state: 'deleted', day };
        return {
          shelf,
          createdAt: without(state.createdAt, ids),
          resume: without(state.resume, ids),
          maps: without(state.maps, ids),
          puzzles: without(state.puzzles, ids),
          roles: without(state.roles, ids),
          practice: without(state.practice, ids),
          resumeExamIds: without(state.resumeExamIds, ids),
        };
      }),
      saveMap: (lessonId, bookmark) => set((state) => {
        if (state.resume[lessonId] === 'ancrage' && (state.roles[lessonId] || state.practice[lessonId])) return state;
        return {
          maps: { ...state.maps, [lessonId]: bookmark },
          resume: { ...state.resume, [lessonId]: 'carte' },
        };
      }),
      savePuzzle: (lessonId, bookmark) => set((state) => state.resume[lessonId] === 'anglais'
        ? { puzzles: { ...state.puzzles, [lessonId]: bookmark } }
        : state),
      savePractice: (id, previous, previousRole, next) => {
        const state = get();
        if (state.resume[id] !== 'ancrage' || state.practice[id] !== previous || state.roles[id] !== previousRole ||
            (previousRole && previousRole.revision === next.revision)) return false;
        const { [id]: _oldRole, ...roles } = state.roles;
        set({ practice: { ...state.practice, [id]: next }, ...(previousRole && { roles }) });
        return true;
      },
      saveRole: (id, previous, next, fromPractice) => {
        const state = get();
        if (state.resume[id] !== 'ancrage' || state.roles[id] !== previous || state.practice[id] !== fromPractice) return false;
        const { [id]: _finished, ...practice } = state.practice;
        set({ roles: { ...state.roles, [id]: next }, ...(fromPractice && { practice }) });
        return true;
      },
      markDone: (lessonId) =>
        set((state) => {
          const { [lessonId]: _finished, ...resume } = state.resume;
          const { [lessonId]: _map, ...maps } = state.maps;
          const { [lessonId]: _puzzle, ...puzzles } = state.puzzles;
          const { [lessonId]: _role, ...roles } = state.roles;
          const { [lessonId]: _practice, ...practice } = state.practice;
          const { [lessonId]: _exam, ...resumeExamIds } = state.resumeExamIds;
          return {
            done: {
              ...state.done,
              [lessonId]: { count: (state.done[lessonId]?.count ?? 0) + 1, lastDay: today() },
            },
            resume,
            maps,
            puzzles,
            roles,
            practice,
            resumeExamIds,
          };
        }),
      setResume: (lessonId, phase, examId) =>
        set((state) => {
          const keepMap = phase === 'carte' || !(lessonId in state.maps);
          const keepPuzzle = phase === 'anglais' || !(lessonId in state.puzzles);
          const keepRole = phase === 'ancrage' || !(lessonId in state.roles);
          const keepPractice = phase === 'ancrage' || !(lessonId in state.practice);
          const nextExamId = phase === null ? undefined : examId;
          const { [lessonId]: previousExamId, ...otherExams } = state.resumeExamIds;
          if (keepMap && keepPuzzle && keepRole && keepPractice && (state.resume[lessonId] ?? null) === phase && previousExamId === nextExamId) return state;
          const resumeExamIds = nextExamId === undefined ? otherExams : { ...otherExams, [lessonId]: nextExamId };
          const maps = keepMap ? state.maps : { ...state.maps };
          if (!keepMap) delete maps[lessonId];
          const puzzles = keepPuzzle ? state.puzzles : { ...state.puzzles };
          if (!keepPuzzle) delete puzzles[lessonId];
          const roles = keepRole ? state.roles : { ...state.roles };
          if (!keepRole) delete roles[lessonId];
          const practice = keepPractice ? state.practice : { ...state.practice };
          if (!keepPractice) delete practice[lessonId];
          if (phase === null) {
            const { [lessonId]: _removed, ...resume } = state.resume;
            return { resume, maps, puzzles, roles, practice, resumeExamIds };
          }
          return { resume: { ...state.resume, [lessonId]: phase }, maps, puzzles, roles, practice, resumeExamIds };
        }),
    }),
    {
      name: CHILD_STORAGE_KEYS.lecons,
      version: 1,
      storage: childJSONStorage<LessonProgressState>(),
      merge: (persisted, current) => {
        // Rien d'enregistré (ou pas un objet) : on garde l'état en mémoire, comme le ferait la fusion par défaut.
        if (!isRecord(persisted)) return current;
        const saved = persisted as Partial<LessonProgressState>;
        const resume = sanitizeResume(saved.resume);
        const resumeExamIds = isRecord(saved.resumeExamIds)
          ? Object.fromEntries(Object.entries(saved.resumeExamIds).filter(([id, examId]) =>
              Object.hasOwn(resume, id) && typeof examId === 'string'))
          : {};
        return { ...current, done: sanitizeDone(saved.done), resume, maps: sanitizeMaps(saved.maps),
          puzzles: sanitizePuzzles(saved.puzzles, resume), roles: sanitizeRoles(saved.roles, resume), practice: sanitizePractice(saved.practice, resume), resumeExamIds,
          createdAt: isRecord(saved.createdAt)
            ? Object.fromEntries(Object.entries(saved.createdAt).filter(([, date]) => isIsoDateTime(date)))
            : {},
          shelf: sanitizeShelf(saved.shelf) };
      },
    }
  )
);

useLessonProgress.subscribe((state, previous) => {
  if (state.done !== previous.done || state.resume !== previous.resume) retryDeferredLessonReconciliation();
});
useLessonProgress.persist.onFinishHydration(retryDeferredLessonReconciliation);
registerChildStore(useLessonProgress);
