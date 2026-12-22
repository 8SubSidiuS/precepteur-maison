import type { z } from 'zod';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { SPATIAL_LESSON_MAPS_6E_CATALOG } from '@/engines/scaffolding-6e/spatial-lesson-map';
import { readSharedLessonIndex } from '@/server/famille/child-state';
import { completedLessons } from '@/server/famille/lesson-completions';
import type { listLessonsSchema } from '@/shared/agent/schema';
import { lessonChapter, orderLessonChapters, type LessonChapter } from '@/shared/lesson-order';
import { classifyLessons, lessonBucket, shelfState } from '@/stores/lessonShelf';
import { declaredChapterId, publishedLessonId, releasedLesson } from './released-lesson';
import { knownDate, publicationDates, publicationInfo } from './publication-info';
import { AgentError, hash, type Draft } from './storage';

export async function readIndex(child: string) {
  try {
    const index = await readSharedLessonIndex(child);
    const done = new Set(completedLessons(child));
    index?.done.forEach(id => done.add(id));
    return { shared: !!index, done, shelf: index?.shelf ?? {}, importedIds: index?.importedIds ?? [] };
  } catch {
    throw new AgentError('La liste des leçons est indisponible. Ouvrez Précepteur sur l’appareil de l’enfant, puis réessayez.', 503);
  }
}

interface LibraryItem {
  lessonId: string;
  source: 'published' | 'catalogue' | 'imported';
  title?: string;
  part?: { number: number; total: number };
  chapterId?: string;
  chapter?: LessonChapter;
  created?: number;
  subject_label?: string;
  draft?: Draft;
}

type Chapter = { basis: 'inferred' | 'declared'; id: string } | { basis: 'ambiguous'; id?: never };

/** Look only at the filtered, visible list. Deleted and out-of-scope parts must
 * never change the grouping, cursors or notices seen by the caller. */
function chapterPage(rows: { lesson: LibraryItem }[], child: string, start: number, limit: number) {
  const chapters = new Map<string, { numbers: Set<number>; total: number; chapter: Chapter }>();
  const groups = rows.map(({ lesson: { chapter, part, chapterId } }) => {
    if (!chapter || !part) return;
    let group = chapters.get(chapter.key);
    if (!group) {
      group = { numbers: new Set<number>(), total: part.total,
        chapter: { basis: chapterId ? 'declared' : 'inferred', id: hash(JSON.stringify([child, chapter.key])) } };
      chapters.set(chapter.key, group);
    }
    if (group.total !== part.total || group.numbers.has(part.number)) group.chapter = { basis: 'ambiguous' };
    group.numbers.add(part.number);
    return group;
  });
  const across = (i: number) => groups[i] === groups[i - 1] ? groups[i]?.chapter.id : undefined;
  let end = Math.min(start + limit, rows.length);
  // limit is a maximum. Move a whole chapter onto the next page if it fits there.
  const next = groups[end];
  if (next && across(end) && next.numbers.size <= limit) {
    while (end > start + 1 && groups[end - 1] === groups[end]) end--;
  }
  return {
    end, before: across(start), after: across(end),
    chapters: groups.slice(start, end).map(group => group?.chapter),
  };
}

export async function lessonLibrary(drafts: Draft[], query: z.infer<typeof listLessonsSchema>, sharedIndex?: Awaited<ReturnType<typeof readIndex>>, today = localIsoDay(new Date())) {
  const { child, shelf, limit, cursor = 0 } = query;
  const index = sharedIndex ?? await readIndex(child);
  const items: LibraryItem[] = [];
  for (const draft of drafts) {
    if (draft.child !== child) continue;
    const lesson = releasedLesson(draft, today);
    if (!lesson) continue;
    const chapterId = declaredChapterId(draft);
    items.push({ lessonId: lesson.lessonId, title: lesson.chapterTitle, source: 'published',
      chapter: lessonChapter(lesson, chapterId), chapterId, created: knownDate(draft.created), draft,
      subject_label: lesson.subjectLabel, part: lesson.part });
  }
  for (const lesson of Object.values(SPATIAL_LESSON_MAPS_6E_CATALOG)) {
    items.push({ lessonId: lesson.lessonId, title: lesson.chapterTitle, source: 'catalogue' });
  }
  // Une fiche peut rester sur l'appareil après expiration de la publication.
  // Seul son classement est partagé, jamais le titre ou l'identifiant d'un import privé.
  for (const lessonId of index.importedIds) items.push({ lessonId, source: 'imported' });
  const { entries, counts } = classifyLessons(items, index.shelf, index.done);
  const catalogue = entries.filter(row => row.status === 'active' && row.lesson.source === 'catalogue').length;
  const active_breakdown = { catalogue, other: counts.active - catalogue };
  const matches = orderLessonChapters(
    entries.filter(row => shelf === 'all' || row.status === shelf),
    row => row.lesson.created, row => row.lesson.chapter,
  );
  const { end, before, after, chapters } = chapterPage(matches, child, cursor, limit);
  const page = matches.slice(cursor, end);
  const lessons = page.map(({ lesson, status }, i) => {
    const { draft, part, chapterId } = lesson;
    const updated = knownDate(draft?.updated);
    return {
      source: lesson.source, shelf_status: status,
      ...(lesson.source !== 'imported' && { lesson_id: lesson.lessonId, title: lesson.title }),
      ...(draft && {
        draft_id: draft.id, version: draft.version, subject_label: lesson.subject_label,
        ...(lesson.created !== undefined && { created_at: new Date(lesson.created).toISOString() }),
        ...(updated !== undefined && { updated_at: new Date(updated).toISOString() }),
        release_on: draft.delivery?.release_on, ...publicationInfo(draft, today),
        ...(draft.lastRevision && { last_revision: {
          from_version: draft.lastRevision.from_version, release_changed: draft.lastRevision.release_changed,
        } }),
      }),
      ...(part && { part: { number: part.number, total: part.total, ...(chapterId && { chapter_id: chapterId }) },
        chapter: chapters[i] }),
    };
  });
  const shortened = end < Math.min(cursor + limit, matches.length);
  const shelf_note = [
    'availability concerne le serveur. shelf_status indique où chercher dans « Mes leçons ».',
    counts.active > 0 && 'active inclut les leçons libres à découvrir. Seul l’appareil sait si l’enfant en a commencé une.',
    counts.completed > 0 && 'Pour completed, cocher « Afficher les leçons terminées ».',
    counts.archived > 0 && 'Une fiche archived peut rester disponible sur le serveur. Elle se trouve dans « Leçons archivées », hors de la liste à faire.',
  ].filter(Boolean).join(' ');
  const parent_summary = [
    !index.shared && 'Compte provisoire : l’appareil de l’enfant n’a pas encore envoyé sa liste de leçons.',
    'Leçons actives (' + counts.active + '), dont ' + catalogue + ' du catalogue libre, terminées (' + counts.completed + '), archivées (' + counts.archived + ').',
    before && 'Le premier chapitre commence sur une page précédente.',
    after && 'Le dernier chapitre continue sur la page suivante.',
    shortened && 'La page suivante commence par un chapitre gardé entier.',
    chapters.some(c => c?.basis === 'ambiguous') && 'Le regroupement de certaines leçons est ambigu. Vérifiez les parties avant de les associer.',
  ].filter(Boolean).join(' ');
  return {
    child, shelf, counts, active_breakdown, lessons, shared_state_available: index.shared, parent_summary, shelf_note,
    order: 'Chapitres par date d’ajout décroissante (created_at de la partie la plus récente), parties dans l’ordre. Fiches sans date connue à la fin.',
    ...(page.some(row => row.lesson.draft) && { dates: publicationDates,
      receipt_note: 'receipt_confirmed indique si au moins un appareil a confirmé la réception de cette version. Sans accusé, la réception reste inconnue. Un accusé ne prouve pas la lecture.' }),
    ...(chapters.some(Boolean) && { grouping: 'chapter.id sert à rapprocher les parties. Pour chapter.basis, declared indique un lien explicite par part.chapter_id, inferred un rapprochement incertain par matière et titre, ambiguous une numérotation incompatible.' }),
    ...(shortened && { pagination: 'Page raccourcie pour garder un chapitre entier. Reprendre next_cursor dans cursor avec les mêmes filtres.' }),
    ...(before && { continued_from_previous_page: before }),
    ...(after && { continues_on_next_page: after }),
    ...(!index.shared && { notice: 'L’appareil de l’enfant n’a pas encore envoyé sa liste de leçons. Compte provisoire des seules leçons connues du serveur.' }),
    ...(end < matches.length && { next_cursor: end }),
  };
}

/** Un index par enfant, valable uniquement pendant cette lecture de l'historique. */
export async function visibleDrafts(drafts: Draft[], candidates: Draft[], shareStatus: boolean,
  indexes = new Map<string, Awaited<ReturnType<typeof readIndex>>>(), today = localIsoDay(new Date())) {
  const byId = new Map(drafts.map(draft => [draft.id, draft]));
  const visible = [];
  for (const draft of candidates) {
    const original = draft.appliedTo ?? draft.revisionOf;
    if (draft.kind !== 'lesson' || (!draft.delivery && !original)) {
      visible.push({ draft, shelfStatus: undefined });
      continue;
    }
    const target = original ? byId.get(original.draft_id) : draft;
    const lessonId = target?.child === draft.child ? target.delivery?.lesson?.lessonId : undefined;
    const id = lessonId ?? publishedLessonId(original?.draft_id ?? draft.id);
    let index = indexes.get(draft.child);
    if (!index) {
      index = await readIndex(draft.child);
      indexes.set(draft.child, index);
    }
    if (shelfState(index.shelf, id) === 'deleted') continue;
    let shelfStatus;
    if (shareStatus && draft.status === 'published') {
      if (releasedLesson(draft, today)) shelfStatus = lessonBucket(index.shelf, index.done, id);
      else shelfStatus = draft.delivery && draft.delivery.release_on > today ? 'scheduled' : 'unavailable';
    }
    visible.push({ draft, shelfStatus });
  }
  return visible;
}
