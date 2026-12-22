/**
 * Script posé dans le <head> : garde l'invite d'installation du navigateur (`beforeinstallprompt`) dès qu'elle part.
 *
 * Chrome et Edge l'envoient une seule fois, souvent très tôt (dès que le manifeste et le service worker sont jugés bons). L'écouteur
 * de `startPwaRuntime` n'était posé qu'APRÈS l'hydratation de React : une page lente à s'hydrater (tablette ancienne, première visite
 * avec le précache en cours) manquait l'événement, et « Installer » n'apparaissait jamais dans les Réglages. Ce script le range sur
 * `window.__precepteurInstallPrompt` ; `startPwaRuntime` le reprend et garde son propre écouteur pour les envois suivants.
 */
export const INSTALL_PROMPT_KEY = '__precepteurInstallPrompt';

export const BOOT_INSTALL_SCRIPT =
  "(function(){try{" +
  "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window." + INSTALL_PROMPT_KEY + "=e;});" +
  "}catch(e){}})();";
