import { open, rename, rm, unlink } from "node:fs/promises";
import path from "node:path";
import { readSyncConfig } from "@/server/sync/config";
import { safeEqual } from "@/server/sync/pairing";
import { AgentError, hash, secret } from "./storage";

export const PARENT_LOGIN_TICKET_MS = 15 * 60 * 1000;
const REFUSAL = "Ce code de connexion parent est incorrect, expiré ou déjà utilisé. Demandez-en un nouveau.";

export function parentLoginDirectory() {
  const config = readSyncConfig();
  if (!config.enabled || !config.code)
    throw new AgentError("Le partage entre les appareils de la famille n’est pas activé. Demandez à la personne qui a installé Précepteur de l’activer.", 503);
  return path.join(config.dataDir, "agent", `parent-login-${hash(config.code)}`);
}

/** A separate administrative capability, never the code shared with child devices. */
export async function consumeParentLoginCode(candidate: unknown): Promise<number> {
  const code = typeof candidate === "string" && candidate.length <= 128
    ? candidate.trim()
    : "";
  const config = readSyncConfig();
  const directory = parentLoginDirectory();
  if (!/^[A-Za-z0-9_-]{43}$/u.test(code) || safeEqual(hash(code), hash(config.code!)))
    throw new AgentError(REFUSAL, 403);
  const ticket = path.join(directory, `${hash(code)}.json`);
  const claimed = `${ticket}.claimed-${secret()}`;
  try {
    // Each code has its own inode. Only one request can claim it, even in another process.
    await rename(ticket, claimed);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      throw new AgentError(REFUSAL, 403);
    throw new AgentError("La connexion parent est indisponible. Demandez un nouveau code.", 503);
  }
  try {
    const file = await open(claimed, "r");
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > 1024) throw new Error("Invalid ticket");
      const ticket = JSON.parse(await file.readFile("utf8")) as { version?: unknown; expires?: unknown };
      const now = Date.now();
      if (
        ticket?.version !== 1 ||
        typeof ticket.expires !== "number" ||
        !Number.isSafeInteger(ticket.expires) ||
        ticket.expires <= now ||
        ticket.expires > now + PARENT_LOGIN_TICKET_MS
      ) throw new Error("Invalid ticket");
      return ticket.expires;
    } finally {
      await file.close();
    }
  } catch {
    throw new AgentError(REFUSAL, 403);
  } finally {
    // A failed or malformed claim cannot be replayed. Other outstanding codes remain intact.
    await unlink(claimed).catch(() => undefined);
  }
}

export async function clearParentLoginCodes() {
  await rm(parentLoginDirectory(), { recursive: true, force: true });
}
