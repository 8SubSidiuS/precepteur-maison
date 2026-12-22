import { randomBytes } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { AgentError, hash } from '@/server/agent/storage';
import { writeFileAtomically } from '@/server/sync/atomic';
import { readSyncConfig } from '@/server/sync/config';
import { isAccountId } from './porte-assertion';
import { familyAccountById } from './sharing';

export function familyFile(name: string) {
  const { code, dataDir } = readSyncConfig();
  if (!code) throw new AgentError('Le partage entre appareils est éteint. Il faut demander à la personne qui a installé Précepteur.', 503);
  return path.join(dataDir, 'agent', 'lesson-readers', hash(code), name);
}

export async function readFamilyFile<T>(file: string, schema: z.ZodType<T>, fallback: T): Promise<T> {
  try { return schema.parse(JSON.parse(await readFile(file, 'utf8'))); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fallback; throw error; }
}

const schema = z.object({
  links: z.array(z.object({ child: z.string(), account: z.string().uuid() })),
  requests: z.array(z.object({ digest: z.string(), account: z.string().uuid(), expires: z.number() })),
});
const read = () => readFamilyFile(familyFile('child-accounts.json'), schema, { links: [], requests: [] });
const save = (data: z.infer<typeof schema>) => writeFileAtomically(familyFile('child-accounts.json'), JSON.stringify(data));
export async function linkedChild(accountId: string) { return isAccountId(accountId) && readSyncConfig().enabled ? (await read()).links.find(link => link.account === accountId)?.child : undefined; }
export async function childrenWithAccounts() { return (await read()).links.map(link => link.child); }

// Mutations are serialized with family reset, grant revocation and all other account changes.
export async function requestChildLink(account: string) {
  const data = await read();
  if (data.links.some(link => link.account === account)) throw new AgentError('Ce compte est déjà relié à un enfant de la famille.', 409);
  data.requests = data.requests.filter(r => r.expires > Date.now() && r.account !== account);
  if (data.requests.length >= 100) throw new AgentError('Trop de codes ont été demandés. Il faut attendre dix minutes avant d’en demander un autre.', 429);
  const code = randomBytes(6).toString('hex').toUpperCase();
  data.requests.push({ digest: hash(code), account, expires: Date.now() + 600000 });
  await save(data);
  return { code };
}
export async function linkChild(child: string, code: string) {
  const data = await read();
  const proof = data.requests.find(r => r.digest === hash(code.trim().toUpperCase()) && r.expires > Date.now());
  if (!proof || (await familyAccountById(proof.account))?.kind !== 'uninvited')
    throw new AgentError('Ce code n’est pas le bon, ou il a expiré. Demandez à l’enfant d’en afficher un nouveau.', 400);
  if (data.links.some(l => l.child === child || l.account === proof.account)) throw new AgentError('Cet enfant a déjà un compte relié, ou ce compte est déjà relié à un autre enfant. Touchez d’abord « Dissocier le compte enfant », puis recommencez.', 409);
  data.links.push({ child, account: proof.account });
  data.requests = data.requests.filter(r => r.account !== proof.account);
  await save(data);
}
export async function unlinkChild(child: string) {
  const data = await read();
  for (const link of data.links.filter(l => l.child === child)) {
    // Retiring the account also retires its earlier individual lesson permissions.
    const { removeDevice } = await import('../reminders/store');
    await removeDevice(link.account, 'child');
    await rm(familyFile(link.account + '.json'), { force: true });
  }
  data.links = data.links.filter(l => l.child !== child);
  await save(data);
}
