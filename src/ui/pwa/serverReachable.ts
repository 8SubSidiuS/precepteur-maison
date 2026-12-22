/** Vrai si le serveur répond (n'importe quel statut). HEAD : le service worker ne l'intercepte jamais. */
export async function serverReachable(): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    await fetch('/manifest.json', { method: 'HEAD', cache: 'no-store', signal: controller.signal });
    return true;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}
