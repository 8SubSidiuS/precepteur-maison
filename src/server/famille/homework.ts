import { z } from 'zod';
import { sliceRawHomeworkIntoMonoconsigneMission } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import { SlicedHomeworkMissionSchema, SubjectBridgeColorSchema } from '@/ai/schemas/monoconsigne.schema';
import { importedLessonSchema } from '@/shared/agent/schema';
import { homeworkId, homeworkTitle, titleWithPart, type FamilyDirectory, type HomeworkContent, type HomeworkItem } from '@/shared/family-homework';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { familyChildren } from '@/server/agent/service';
import { AgentError, transaction } from '@/server/agent/storage';
import { writeFileAtomically } from '@/server/sync/atomic';
import { isChildKey, readSyncConfig } from '@/server/sync/config';
import { getHomeworkInbox } from '@/server/sync/homework-inbox';
import { familyFile, linkedChild, readFamilyFile } from './child-accounts';
import { completedLessons } from './lesson-completions';
import type { FamilyAccount } from './sharing';

const contentSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('mission'), mission: SlicedHomeworkMissionSchema }),
  z.object({ kind: z.literal('lesson'), lesson: importedLessonSchema }),
]);
const recoveredSchema = z.array(z.object({ content: contentSchema, reviewedBy: z.string().optional() }));
type Recovered = z.infer<typeof recoveredSchema>;
const archivedFile = (child: string) => {
  if (!isChildKey(child)) throw new AgentError('Ce profil d’enfant n’est plus dans la famille.', 404);
  return familyFile('recovered-' + child + '.json');
};
const recovered = (child: string) => readFamilyFile(archivedFile(child), recoveredSchema, []);
export async function directory(account: FamilyAccount | null): Promise<FamilyDirectory> {
  if (!account) return { role: 'local', children: [] };
  const adult = account.kind === 'parent' || account.kind === 'responsible';
  const assigned = account.kind === 'uninvited' ? await linkedChild(account.accountId) : undefined;
  if (!adult && !assigned) return { role: 'unlinked', children: [] };
  const children = (await familyChildren()).filter(child =>
    adult ? account.kind !== 'parent' || account.childKeys.includes(child.key) : child.key === assigned
  ).map(({ key, name }) => ({ key, name }));
  return { role: adult ? account.kind : 'child', children };
}

const contentFromDelivery = (delivery: { mission?: z.infer<typeof SlicedHomeworkMissionSchema>; lesson?: z.infer<typeof importedLessonSchema> } | undefined): HomeworkContent | undefined =>
  delivery?.lesson ? { kind: 'lesson', lesson: delivery.lesson } : delivery?.mission ? { kind: 'mission', mission: delivery.mission } : undefined;

function chapterOf(content?: HomeworkContent) {
  if (content?.kind !== 'lesson' || !content.lesson.part) return {};
  const { subjectBridgeColor, chapterTitle, part } = content.lesson;
  return { chapter: { key: `${subjectBridgeColor}|${chapterTitle}`, part: part.number } };
}

export async function homeworkCatalogue(child: string, role: FamilyDirectory['role'], manage: boolean) {
  const today = localIsoDay(new Date());
  const rows = new Map<string, { item: HomeworkItem; content?: HomeworkContent }>();
  const reserved = new Set<string>();
  await transaction(data => {
    for (const draft of data.drafts) {
      const id = draft.kind === 'lesson' ? 'lecon-agent-' + draft.id : 'mission_agent_' + draft.id;
      reserved.add(id);
      if (draft.child !== child || !['published', 'draft'].includes(draft.status)) continue;
      const delivery = draft.delivery;
      const content = contentFromDelivery(delivery);
      if (draft.status === 'published' && (!content || delivery?.status !== 'published' || delivery.child !== child)) continue;
      if (!manage && (draft.status !== 'published' || !delivery || delivery.release_on > today)) continue;
      const reviewHref = role === 'parent' ? '/famille?' + new URLSearchParams({ child, devoir: draft.id }) :
        '/parents/a-valider/' + encodeURIComponent(draft.id);
      rows.set(id, { item: { id, child, kind: draft.kind, status: draft.status === 'draft' ? 'draft' : 'published',
        title: 'title' in draft.payload ? draft.payload.title : titleWithPart(draft.payload.chapter_title, draft.payload.part),
        ...chapterOf(content),
        ...(!manage && content?.kind === 'mission' && delivery && { deliveryVersion: delivery.version }),
        ...(content?.kind === 'mission' && content.mission.dueOnIso && { dueOnIso: content.mission.dueOnIso }),
        ...(Number.isFinite(draft.created) && { created: new Date(draft.created).toISOString() }),
        ...(manage ? { reviewHref, reviewedBy: draft.review?.reviewedBy, publishedDirectly: draft.review?.direct, release: delivery?.release_on } : {}) }, content });
    }
  }, { write: false });
  const add = (content: HomeworkContent, extra: Partial<HomeworkItem> = {}) => {
    const id = homeworkId(content);
    if (reserved.has(id) || rows.has(id)) return;
    const release = content.kind === 'mission' ? content.mission.releaseOnIso : undefined;
    if (!manage && (extra.status === 'draft' || release && release > today)) return;
    const created = content.kind === 'mission' && Number.isFinite(Date.parse(content.mission.createdAtUtc)) ? content.mission.createdAtUtc : undefined;
    rows.set(id, { item: { id, child, title: homeworkTitle(content), kind: content.kind, status: 'published', release,
      ...chapterOf(content),
      ...(content.kind === 'mission' && content.mission.dueOnIso && { dueOnIso: content.mission.dueOnIso }), ...(created && { created }), ...extra }, content });
  };
  for (const { mission } of await getHomeworkInbox(readSyncConfig().dataDir).listSince(child, 0)) add({ kind: 'mission', mission });
  for (const entry of await recovered(child)) add(entry.content, { recovered: true, status: entry.reviewedBy ? 'published' : 'draft',
    ...(manage ? { reviewedBy: entry.reviewedBy } : {}) });
  return rows;
}

export async function readCatalogue(child: string, role: FamilyDirectory['role'], manage: boolean, id: string | null) {
  const rows = await homeworkCatalogue(child, role, manage);
  if (!id) {
    const done = manage ? new Set<string>() : new Set(completedLessons(child));
    return { items: Array.from(rows.values(), ({ item }) =>
      item.kind === 'lesson' && done.has(item.id) ? { ...item, completed: true } : item) };
  }
  const row = rows.get(id);
  if (!row?.content) throw new AgentError('Ce contenu n’est plus disponible. Il a peut-être été retiré.', 404);
  return row;
}

export async function recoverHomework(child: string, raw: unknown) {
  const contents = z.array(contentSchema).max(10).parse(raw);
  const saved = await recovered(child);
  const existing = await homeworkCatalogue(child, 'responsible', true);
  const known = new Set([...existing.keys(), ...saved.map(entry => homeworkId(entry.content))]);
  const unavailable = await transaction(data => new Set(data.drafts.map(d => d.kind === 'lesson' ? 'lecon-agent-' + d.id : 'mission_agent_' + d.id)), { write: false });
  let changed = false;
  for (const content of contents) {
    const id = homeworkId(content);
    if (known.has(id) || unavailable.has(id) || id.startsWith('mission_famille_')) continue;
    if (!id || id.length > 150 || /[\x00-\x1f\/\\]/u.test(id)) throw new AgentError('Identifiant de devoir invalide.');
    saved.push({ content }); known.add(id); changed = true;
  }
  if (changed) await saveRecovered(child, saved);
}

async function saveRecovered(child: string, saved: Recovered) {
  const json = JSON.stringify(saved);
  if (saved.length > 1000 || Buffer.byteLength(json) > 12 * 1024 * 1024) throw new AgentError('Il n’y a plus de place pour garder un autre devoir. Rien n’a été ajouté.', 409);
  await writeFileAtomically(archivedFile(child), json);
}

export async function prepareHomework(child: string, body: Record<string, unknown>) {
  const input = z.object({ requestId: z.string().uuid(), title: z.string().trim().min(1).max(100),
    subject: SubjectBridgeColorSchema, statement: z.string().trim().min(1).max(8000) }).parse(body);
  const id = 'mission_famille_' + input.requestId;
  const saved = await recovered(child);
  const existing = saved.find(entry => homeworkId(entry.content) === id);
  if (existing) {
    if (existing.content.kind !== 'mission' || existing.content.mission.title !== input.title ||
        existing.content.mission.subjectBridgeColor !== input.subject || existing.content.mission.rawStatementText !== input.statement)
      throw new AgentError('Ce devoir a déjà été enregistré avec un autre énoncé. Rechargez la page avant de recommencer.', 409);
    return;
  }
  const mission = sliceRawHomeworkIntoMonoconsigneMission({ rawStatementText: input.statement, title: input.title, subjectBridgeColor: input.subject });
  saved.push({ content: { kind: 'mission', mission: { ...mission, missionId: id, title: input.title, rawStatementText: input.statement } } });
  await saveRecovered(child, saved);
}

export async function approveRecovered(child: string, id: string, reviewer: string) {
  const saved = await recovered(child);
  const entry = saved.find(e => homeworkId(e.content) === id);
  if (!entry) throw new AgentError('Ce devoir n’existe plus. Rechargez la page.', 404);
  if (!entry.reviewedBy) { entry.reviewedBy = reviewer; await saveRecovered(child, saved); }
}
