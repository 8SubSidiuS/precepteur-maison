import path from "node:path";
import { readSyncConfig } from "@/server/sync/config";
import { hash } from "./storage";

declare global {
  var __precepteurAgentLifecycle: Map<string, Promise<unknown>> | undefined;
  var __precepteurAgentFamilyGenerations: Map<string, number> | undefined;
}

function familyContextKey() {
  const config = readSyncConfig();
  return `${path.resolve(config.dataDir)}:${hash(config.code ?? "disabled")}`;
}

/** Capture synchronously before reading a request body that may arrive after a family reset. */
export function agentFamilyGeneration() {
  return (
    globalThis.__precepteurAgentFamilyGenerations?.get(familyContextKey()) ?? 0
  );
}

/** Call under the lifecycle lock at both boundaries of a family reset, including failed resets. */
export function advanceAgentFamilyGeneration() {
  const generations = (globalThis.__precepteurAgentFamilyGenerations ??=
    new Map());
  const key = familyContextKey();
  generations.set(key, (generations.get(key) ?? 0) + 1);
}

/** Serialize authenticated agent actions with family deletion. Parse network bodies before entering. */
export function withAgentLifecycle<T>(run: () => Promise<T>): Promise<T> {
  const key = familyContextKey();
  const queues = (globalThis.__precepteurAgentLifecycle ??= new Map());
  const task = (queues.get(key) ?? Promise.resolve()).then(run);
  const tail = task.catch(() => undefined);
  queues.set(key, tail);
  void tail.finally(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });
  return task;
}
