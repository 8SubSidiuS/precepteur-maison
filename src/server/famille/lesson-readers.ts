import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { hash } from '@/server/agent/storage';
import { readSyncConfig } from '@/server/sync/config';
import { isAccountId } from './porte-assertion';

// Server-managed, per-account reading permissions. Both the recipient and the publication must still match.
const permissions = z.array(z.object({ child: z.string().min(1), lessonId: z.string().min(1) }).strict());

function directory() {
  const { code, enabled, dataDir } = readSyncConfig();
  return enabled && code ? path.join(dataDir, 'agent', 'lesson-readers', hash(code)) : null;
}

export async function publishedLessonPermissions(accountId: string) {
  const root = directory();
  if (!root || !isAccountId(accountId)) return [];
  try {
    return permissions.parse(JSON.parse(await readFile(path.join(root, accountId + '.json'), 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

export async function clearPublishedLessonPermissions() {
  const root = directory();
  if (root) await rm(root, { recursive: true, force: true });
}
