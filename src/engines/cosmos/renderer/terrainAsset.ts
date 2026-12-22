import manifest from '../../../../public/cosmos/manifest.json';
import { flightAsset } from './flightAsset';

// A freshly navigated page can coexist with the previous tab's active worker.
// Ask the page's own installed worker for its verified copy without activating
// it or reloading other open activities.
async function surveyFromPageWorker(path: string, version: string) {
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) throw Error('Version du relief indisponible');
  const deadline = Date.now() + 12000;
  let worker: ServiceWorker | undefined;
  while (!worker && Date.now() < deadline) {
    worker = [registration.waiting, registration.active].find(
      (w): w is ServiceWorker =>
        !!w && w.state !== 'redundant' && new URL(w.scriptURL).searchParams.get('v') === version,
    );
    if (!worker) await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (!worker) throw Error('La nouvelle version du relief est en préparation');
  const recipient = worker;
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const channel = new MessageChannel();
    const finish = () => {
      clearTimeout(timer);
      channel.port1.close();
    };
    const timer = setTimeout(() => {
      finish();
      reject(Error('Délai du téléchargement dépassé'));
    }, 120000);
    channel.port1.onmessage = ({ data }) => {
      finish();
      if (data instanceof ArrayBuffer) resolve(data);
      else reject(Error('Relief vérifié indisponible'));
    };
    try {
      recipient.postMessage({ type: 'READ_COSMOS_TERRAIN', version, path }, [channel.port2]);
    } catch (error) {
      finish();
      reject(error);
    }
  });
}
export async function verifiedTerrainAsset(path: string) {
  const entry = manifest.entries.find((record) => record.path === path);
  if (!entry) throw Error('Relevé de surface absent du manifeste');
  const expectedBytes = entry.bytes,
    expectedHash = entry.sha256;
  async function verified(bytes: ArrayBuffer) {
    if (bytes.byteLength !== expectedBytes) return false;
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('') === expectedHash;
  }
  const version = process.env.NEXT_PUBLIC_SW_VERSION;
  // Use the worker's versioned optional cache, including during first visit:
  // a user can leave the planet before controllerchange handles a second fetch.
  const cache =
    version && navigator.serviceWorker && typeof caches !== 'undefined' && globalThis.crypto?.subtle
      ? await caches.open('precepteur-cosmos-optional-' + version).catch(() => null)
      : null;
  if (cache) {
    const stored = await cache.match(path).catch(() => undefined);
    if (stored) {
      const bytes = await stored.arrayBuffer().catch(() => null);
      if (bytes && (await verified(bytes))) return bytes;
    }
  }
  async function checkDownload(bytes: ArrayBuffer) {
    if (bytes.byteLength !== expectedBytes || (globalThis.crypto?.subtle && !(await verified(bytes)))) {
      throw Error('Empreinte du relief invalide');
    }
    return bytes;
  }
  const bytes = await flightAsset(path)
    .then(checkDownload)
    .catch((error) => {
      const controller = navigator.serviceWorker?.controller;
      if (!version || !controller || new URL(controller.scriptURL).searchParams.get('v') === version)
        throw error;
      // The previous worker may return a successful response with its older terrain.
      return surveyFromPageWorker(path, version).then(checkDownload);
    });
  if (cache) {
    await cache
      .put(path, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } }))
      .catch(() => {});
  }
  return bytes;
}
