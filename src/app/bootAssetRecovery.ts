export const ASSET_RECOVERY_ID = 'precepteur-asset-recovery';
const CHUNK_FAILURE_EVENT = 'precepteur:chunk-failure';

// Les frontières React peuvent intercepter une erreur avant qu’elle n’arrive aux écouteurs globaux.
export function signalAssetRecovery(error: unknown) {
  window.dispatchEvent(new CustomEvent(CHUNK_FAILURE_EVENT, { detail: error }));
}

/**
 * S'exécute avant l'hydratation, même si le runtime Next est inaccessible. Le document fournit un
 * hôte vide pour que le panneau n'ajoute aucun enfant dans l'arbre géré par React.
 */
export const BOOT_ASSET_RECOVERY_SCRIPT = String.raw`
(function() {
  if (window.__precepteurAssetRecoveryStarted) return;
  window.__precepteurAssetRecoveryStarted = true;
  var hostId = '${ASSET_RECOVERY_ID}';
  var origin = location.origin;
  var waiting = false;
  var controls;
  var reported = new WeakSet();
  var stylesheet = function(node) {
    return node && node.tagName === 'LINK' && node.relList.contains('stylesheet');
  };

  function isNextChunkUrl(value) {
    try {
      var url = new URL(value, origin);
      return url.origin === origin && /^\/_next\/static\/(?:chunks|css)\/.+\.(?:js|css)$/.test(url.pathname);
    } catch (error) {
      return false;
    }
  }

  function isNextChunkFailure(error) {
    if (!error || typeof error !== 'object') return false;
    if ((error.name === 'ChunkLoadError' || error.code === 'CSS_CHUNK_LOAD_FAILED') &&
        typeof error.request === 'string' && isNextChunkUrl(error.request)) return true;

    // Un import dynamique peut échouer sans propriété request.
    var dynamicImport = /^(?:Failed to fetch dynamically imported module|Importing a module script failed):\s*(\S+)$/;
    var match = error.name === 'TypeError' && typeof error.message === 'string' && dynamicImport.exec(error.message);
    return !!match && isNextChunkUrl(match[1]);
  }

  function update() {
    if (!controls) return;
    var offline = navigator.onLine === false;
    controls.status.textContent = offline
      ? 'La connexion est coupée. La page peut rester ouverte en attendant le retour du réseau.'
      : 'Un fichier de la page n’a pas pu se charger. Une saisie en cours peut être perdue au rechargement.';
    controls.reload.disabled = offline;
  }

  function show() {
    var host = document.getElementById(hostId);
    if (!host) {
      if (!waiting && document.readyState === 'loading') {
        waiting = true;
        document.addEventListener('DOMContentLoaded', function() {
          waiting = false;
          show();
        }, { once: true });
      }
      return;
    }

    var root = host.shadowRoot || host.attachShadow({ mode: 'open' });
    if (!root.firstChild) {
      var style = document.createElement('style');
      style.textContent = ':host{color-scheme:light dark}section{position:fixed;inset:auto 1rem max(1rem,env(safe-area-inset-bottom)) auto;z-index:2147483647;width:min(23rem,calc(100% - 2rem));max-height:calc(100% - 2rem);box-sizing:border-box;overflow:auto;background:Canvas;color:CanvasText;border:1px solid;padding:1rem;border-radius:1rem;box-shadow:0 .25rem 1rem #0004;font:1rem/1.45 system-ui,sans-serif}h2{font-size:1.125rem;margin:0}p{margin:.5rem 0 .75rem}div{display:flex;flex-wrap:wrap;gap:.5rem}button{font:inherit;min-height:44px;padding:.4rem .75rem}';
      var panel = document.createElement('section');
      panel.setAttribute('aria-labelledby', 'recovery-title');
      panel.innerHTML = '<h2 id="recovery-title">La page est incomplète</h2><p role="alert"></p><div><button type="button">Recharger la page</button><button type="button">Fermer le message</button></div>';
      var buttons = panel.querySelectorAll('button');
      controls = { status: panel.querySelector('p'), reload: buttons[0] };
      buttons[0].addEventListener('click', function() {
        if (navigator.onLine !== false) location.reload();
      });
      buttons[1].addEventListener('click', function() {
        panel.hidden = true;
        host.removeAttribute('data-visible');
      });
      root.appendChild(style);
      root.appendChild(panel);
    }
    root.querySelector('section').hidden = false;
    host.setAttribute('data-visible', '');
    update();
  }

  function reportResource(node) {
    if (reported.has(node)) return;
    reported.add(node);
    show();
  }

  window.addEventListener('error', function(event) {
    var node = event.target;
    var url = node && node.tagName === 'SCRIPT' ? node.src : stylesheet(node) ? node.href : '';
    if (url && isNextChunkUrl(url)) reportResource(node);
    else if (isNextChunkFailure(event.error)) show();
  }, true);
  window.addEventListener('unhandledrejection', function(event) {
    if (isNextChunkFailure(event.reason)) show();
  });
  window.addEventListener('${CHUNK_FAILURE_EVENT}', function(event) {
    if (isNextChunkFailure(event.detail)) show();
  });
  window.addEventListener('online', update);
  window.addEventListener('offline', update);

  // React peut placer les ressources en tête avant ce script. Les navigateurs qui renseignent
  // responseStatus permettent aussi de relever les erreurs HTTP déjà passées à ce moment-là.
  document.addEventListener('DOMContentLoaded', function() {
    if (typeof performance.getEntriesByType !== 'function') return;
    var assets = Array.from(document.querySelectorAll('script[src], link[rel~="stylesheet"]'));
    var failures = new Set(performance.getEntriesByType('resource')
      .filter(function(entry) { return entry.responseStatus >= 400 && isNextChunkUrl(entry.name); })
      .map(function(entry) { return entry.name; }));
    assets.forEach(function(node) {
      if (failures.has(node.src || node.href)) reportResource(node);
    });
  }, { once: true });

  // Hors ligne (et sur les navigateurs sans responseStatus), aucune réponse HTTP n'est disponible.
  // À la fin du chargement d'une page, une feuille active de ce document doit avoir sa CSSStyleSheet.
  window.addEventListener('load', function() {
    document.querySelectorAll('link[rel~="stylesheet"]').forEach(function(node) {
      if (!node.sheet && !node.disabled && !node.relList.contains('alternate') &&
          (!node.media || window.matchMedia(node.media).matches) && isNextChunkUrl(node.href)) {
        reportResource(node);
      }
    });
  }, { once: true });
})();
`;
