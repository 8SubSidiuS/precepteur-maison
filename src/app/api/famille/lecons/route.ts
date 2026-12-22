import { localIsoDay } from '@/engines/daily-life/day-clock';
import { withAgentLifecycle } from '@/server/agent/lifecycle';
import { familyChildren } from '@/server/agent/service';
import { declaredChapterId, releasedLesson } from '@/server/agent/released-lesson';
import { transaction } from '@/server/agent/storage';
import { lessonAccess } from '@/server/famille/lesson-access';
import { completedLessons } from '@/server/famille/lesson-completions';
import { publishedLessonPermissions } from '@/server/famille/lesson-readers';
import { memberNameKey } from '@/server/sync/family';
import { jsonNoStore } from '@/server/sync/http';
import { lessonContentsLabel } from '@/shared/lesson-contents';
import { coversOf } from '@/shared/lesson-covers';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return withAgentLifecycle(async () => {
    const { account, pupil, scope } = await lessonAccess(request);
    const permissions = !pupil && account?.kind === 'uninvited' ? await publishedLessonPermissions(account.accountId) : [];
    if (scope instanceof Response && !permissions.length) return scope;
    const query = new URL(request.url).searchParams;
    const allowedChildren = scope instanceof Response || (!pupil && query.get('compte') === '1') ? [] : scope;
    const id = query.get('id'), key = query.get('child'), name = query.get('name');
    const children = (await familyChildren()).filter(child =>
      (!key || child.key === key) &&
      (!name || memberNameKey(child.name) === memberNameKey(name)));
    const names = new Map(children.map(child => [child.key, child.name]));
    const done = new Map(children.filter(c => allowedChildren === null || allowedChildren.includes(c.key))
      .map(c => [c.key, new Set(completedLessons(c.key))]));
    const today = localIsoDay(new Date());
    const lessons = await transaction(data => {
      const released = data.drafts.flatMap(draft => {
        const lesson = releasedLesson(draft, today);
        return lesson && names.has(draft.child) ? [{ draft, lesson }] : [];
      });
      // Les parties d'un chapitre reçoivent des couvertures différentes, choisies parmi toutes les leçons de l'enfant.
      const covers = new Map([...new Set(released.map(({ draft }) => draft.child))].flatMap(child =>
        [...coversOf(released.filter(entry => entry.draft.child === child).map(entry => entry.lesson))]));
      return released.flatMap(({ draft, lesson }) => {
      if (id && lesson.lessonId !== id) return [];
      if (allowedChildren !== null && !allowedChildren.includes(draft.child) &&
          !permissions.some(grant => grant.child === draft.child && grant.lessonId === lesson.lessonId)) return [];
      return [{ id: lesson.lessonId, title: lesson.chapterTitle, subjectBridgeColor: lesson.subjectBridgeColor,
        ...(Array.isArray(lesson.stopovers) && { contentsLabel: lessonContentsLabel(lesson.stopovers) }),
        ...(lesson.lessonSubject ? { lessonSubject: lesson.lessonSubject, subjectLabel: lesson.subjectLabel } : {}),
        ...(lesson.coverTheme ? { coverTheme: lesson.coverTheme } : {}), child: names.get(draft.child),
        ...(lesson.part && { part: lesson.part, chapterId: declaredChapterId(draft) }), ...(covers.has(lesson.lessonId) && { cover: covers.get(lesson.lessonId) }),
        // À côté de la leçon, pas dedans : son schéma est strict, une version plus ancienne de l'application la refuserait.
        ...(Number.isFinite(draft.created) && { createdAt: new Date(draft.created).toISOString() }),
        ...(done.has(draft.child) && { childKey: draft.child, completed: done.get(draft.child)!.has(lesson.lessonId) }),
        ...(id || key || name ? { lesson } : {}) }];
      });
    }, { write: false });
    return jsonNoStore({ lessons });
  });
}
