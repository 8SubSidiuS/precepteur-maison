/**
 * Diffusion en direct, dans le processus Node, des devoirs qui viennent d'arriver : chaque flux
 * SSE ouvert (`/api/sync-events`) s'abonne aux devoirs de son enfant. Un seul processus suffit
 * (déploiement Docker « standalone ») ; un appareil qui se reconnecte rattrape le reste par la
 * boîte d'arrivée.
 */

import { EventEmitter } from 'node:events';
import type { HomeworkInboxEntry } from './homework-inbox';

declare global {
  var __precepteurSyncBus: EventEmitter | undefined;
}

function bus(): EventEmitter {
  if (!globalThis.__precepteurSyncBus) {
    globalThis.__precepteurSyncBus = new EventEmitter();
    // Un flux par appareil ouvert : on relève la limite d'avertissement de Node.
    globalThis.__precepteurSyncBus.setMaxListeners(200);
  }
  return globalThis.__precepteurSyncBus;
}

const channel = (childKey: string) => `homework:${childKey}`;

export function publishHomework(entry: HomeworkInboxEntry): void {
  bus().emit(channel(entry.childKey), entry);
}

export function subscribeHomework(childKey: string, listener: (entry: HomeworkInboxEntry) => void): () => void {
  bus().on(channel(childKey), listener);
  return () => {
    bus().off(channel(childKey), listener);
  };
}

const deviceChannel = (deviceId: string) => `device:${deviceId}`;

/** Un appareil a été révoqué ou ses clés ont changé : ses flux ouverts revérifient leurs droits. */
export function publishDeviceChanged(deviceId: string): void {
  bus().emit(deviceChannel(deviceId));
}

export function subscribeDeviceChanged(deviceId: string, listener: () => void): () => void {
  bus().on(deviceChannel(deviceId), listener);
  return () => {
    bus().off(deviceChannel(deviceId), listener);
  };
}
