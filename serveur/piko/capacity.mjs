import { readFile, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';

const MiB = 1024 ** 2;
const free = disk => disk.bavail * disk.bsize;

// Linux host figures, not the memory ceiling of the small worker itself.
// Do not use os.freemem(): the kernel can reclaim file cache.
export function capacity(meminfo, loadavg, session, work) {
  const availableKiB = Number(meminfo.match(/^MemAvailable:\s+(\d+)\s+kB$/m)?.[1]);
  const load = Number.parseFloat(loadavg);
  return availableKiB >= 1024 ** 2 && load >= 0 && load < 9 &&
    free(session) >= 2048 * MiB && free(work) >= 8 * MiB;
}

export async function canStart() {
  if (!process.env.CODEX_HOME) return false;
  try {
    const [memory, load, session, work] = await Promise.all([
      readFile('/proc/meminfo', 'utf8'), readFile('/proc/loadavg', 'utf8'),
      statfs(process.env.CODEX_HOME), statfs(tmpdir()),
    ]);
    return capacity(memory, load, session, work);
  } catch { return false; }
}
