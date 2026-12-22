import { COSMOS_LIVE_MANIFEST_URL, fetchActiveServerManifestFingerprint } from './cosmosOffline';

const BUILD_ID = /^[a-zA-Z0-9._-]{1,40}$/u;

/** Le HEAD passe hors cache du worker et évite de télécharger le manifeste à chaque retour. */
export async function fetchServerBuild(): Promise<string | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(COSMOS_LIVE_MANIFEST_URL, {
      method: 'HEAD', cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: controller.signal,
    });
    if (!response.ok || !response.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return null;
    const advertised = response.headers.get('x-precepteur-build');
    if (advertised !== null) return BUILD_ID.test(advertised) ? advertised : null;
    // Une version antérieure remise en service publie son identifiant dans le corps JSON.
    const manifest = await fetchActiveServerManifestFingerprint();
    return manifest && BUILD_ID.test(manifest.buildId) ? manifest.buildId : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
