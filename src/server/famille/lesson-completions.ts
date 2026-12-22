import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { familyFile } from './child-accounts';
import { readSyncConfig } from '@/server/sync/config';

// The registered family owns this database. Its backup and reset follow the family directory.
export function completedLessons(child: string, add: readonly string[] = []): string[] {
  if (!readSyncConfig().enabled && !add.length) return [];
  const file = familyFile('lesson-completions.sqlite');
  if (!add.length && !existsSync(file)) return [];
  if (add.length) mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: !add.length });
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    if (add.length) {
      db.exec('CREATE TABLE IF NOT EXISTS completed_lesson (child TEXT NOT NULL, lesson TEXT NOT NULL, PRIMARY KEY (child, lesson)) WITHOUT ROWID');
      db.exec('BEGIN IMMEDIATE');
      const insert = db.prepare('INSERT INTO completed_lesson (child, lesson) VALUES (?, ?) ON CONFLICT DO NOTHING');
      for (const lesson of add) insert.run(child, lesson);
      db.exec('COMMIT');
    } else if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'completed_lesson'").get()) {
      // Première écriture en cours sur une base tout juste créée.
      return [];
    }
    return db.prepare('SELECT lesson FROM completed_lesson WHERE child = ? ORDER BY lesson').all(child).map(row => String(row.lesson));
  } finally {
    db.close();
  }
}
