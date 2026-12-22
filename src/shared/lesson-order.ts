/** Le chapitre d'une leçon découpée en parties : ses parties se suivent dans l'ordre, quel que soit le tri. */
export type LessonChapter = { key: string; part: number };

/** Le chapitre d'une leçon en plusieurs parties, pour que ses parties se suivent dans les tris. */
export function lessonChapter(lesson: {
  chapterTitle: string; subjectBridgeColor?: string; lessonSubject?: string; subjectLabel?: string;
  part?: { number: number };
}, chapterId?: string): LessonChapter | undefined {
  if (!lesson.part) return;
  // Plusieurs langues et matières utilisent la même couleur grise.
  const subject = lesson.subjectBridgeColor === 'GRIS_AUTRE'
    ? [lesson.lessonSubject, lesson.subjectLabel] : lesson.subjectBridgeColor;
  const { number } = lesson.part;
  const title = lesson.chapterTitle.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  const key = JSON.stringify([subject, chapterId ? 'id' : 'title', chapterId?.toLowerCase() ?? title]);
  return { key, part: number };
}

/** Dans le cartable et le MCP, classer les chapitres par date d’ajout avant de paginer. */
export function orderLessonChapters<T>(
  items: readonly T[], created: (item: T) => number | undefined, chapter: (item: T) => LessonChapter | undefined,
): T[] {
  // Trier les chapitres puis leurs parties. Une égalité d'horodatage avec une autre fiche
  // ne doit pas séparer les parties d'un chapitre reçu dans le désordre.
  type Group = { latest?: number; entries: T[] };
  const chapters = new Map<string, Group>();
  const groups: Group[] = [];
  for (const item of items) {
    const key = chapter(item)?.key;
    let group = key !== undefined ? chapters.get(key) : undefined;
    if (!group) {
      group = { entries: [] };
      groups.push(group);
      if (key !== undefined) chapters.set(key, group);
    }
    group.entries.push(item);
    const time = created(item);
    if (time !== undefined && (group.latest === undefined || time > group.latest)) group.latest = time;
  }
  return groups.sort((a, b) => a.latest === b.latest ? 0 : (b.latest ?? -Infinity) - (a.latest ?? -Infinity))
    .flatMap(group => group.entries.sort((a, b) => (chapter(a)?.part ?? 0) - (chapter(b)?.part ?? 0)));
}
