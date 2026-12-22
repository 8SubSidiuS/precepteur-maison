// A first visit may load a flight asset before the offline service worker
// controls the page. Replay each such URL once when the worker takes over.
const firstVisit = new Set<string>();
export function cacheFlightAssetOnControl(path: string) {
  const workers = navigator.serviceWorker;
  if (!workers || workers.controller) return;
  if (!firstVisit.size) {
    workers.addEventListener(
      'controllerchange',
      () => {
        if (workers.controller) {
          for (const url of firstVisit)
            void fetch(url)
              .then((response) => response.arrayBuffer())
              .catch(() => {});
        }
        firstVisit.clear();
      },
      { once: true },
    );
  }
  firstVisit.add(path);
}
export async function flightAsset(path: string) {
  cacheFlightAssetOnControl(path);
  const response = await fetch(path);
  if (!response.ok) throw Error('Ressource de vol indisponible.');
  return response.arrayBuffer();
}
