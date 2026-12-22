/*
 * Précepteur : service worker écrit à la main (aucune dépendance).
 *
 * But : l'application s'ouvre même si le Wi-Fi coupe à 17 h 30. Toute la progression est déjà
 * locale (localStorage) ; il suffit de garder la coquille (pages, scripts, polices) sur l'appareil.
 *
 * COUPE-CIRCUIT (si le worker pose problème en production), en 3 lignes :
 *  1. Ajouter TOUT EN HAUT de ce fichier la ligne `self.__PRECEPTEUR_SW_KILL = true;` et redéployer.
 *  2. Au lancement suivant, chaque navigateur installe cette version, qui se met en place aussitôt,
 *     vide les caches `precepteur-*`, se désinscrit et recharge les pages ; l'application ne se
 *     réenregistre plus pour ce build (repère `precepteur-killed-<version>`, voir pwaStore.ts).
 *  3. Retirer la ligne quand tous les appareils sont passés (le build suivant se réenregistre).
 *
 * Règles (chacune a son test dans src/ui/pwa/__tests__/sw.test.ts) :
 *  - Les navigations vers une page demandent d'abord la réponse du serveur, y compris
 *    quand Chrome redémarre avec une application installée. Une invite Basic revient
 *    au navigateur. Les données de navigation de Next (RSC) restent au navigateur.
 *    Seul un échec du transport permet d'ouvrir la copie ou une page de secours.
 *  - Les pages privées de la famille et de l'assistant sont demandées sans cache.
 *    En cas de panne, seul le chemin rejoint la page « Pas de réseau ».
 *    OAuth et MCP restent entièrement à la charge du navigateur.
 *  - /api/* (dont le flux SSE de synchronisation), POST, requêtes partielles (sauf les sons de Cap, voir plus bas) :
 *    jamais interceptés, jamais en cache, en ligne ou non.
 *  - /_next/static/*, polices, icônes : cache d'abord (nom de fichier haché). Ce sont des
 *    sous-ressources demandées après une navigation authentifiée.
 *  - Voix enregistrées : les fichiers /audio/fr/<empreinte>.mp3 sont en cache d'abord, dans un cache à part SANS
 *    version du worker (`precepteur-audio-<génération>`) : un déploiement ne les re-télécharge pas. Le nom est
 *    l'empreinte de la PHRASE, pas celle du son : si la voix change (champ `voix` du manifeste), le cache repart
 *    de zéro. La page les pré-charge au repos, en ligne, pour que tout marche hors ligne (audioPrecache.ts).
 *    Leur liste, /audio/fr/manifest.json, change à chaque génération : réseau d'abord, dernière copie gardée en
 *    secours (et copie à l'installation) ; chaque lecture réussie retire du cache les voix qui n'y figurent plus
 *    (jamais rien si la liste est illisible ou vide).
 *  - Sons de Cap : les fichiers /audio/cap/<nom>.mp3 sont joués par une balise audio (`new Audio(url)`), dont le navigateur
 *    demande le corps par morceaux (en-tête « Range »). Ils sont gardés à l'installation, dans le cache de la version
 *    (cache d'abord, jamais périmés après un déploiement : leurs noms ne portent pas d'empreinte), et une requête partielle
 *    est servie depuis la copie entière en réponse 206 (Content-Range) : sans cela, ni le cache ni Safari ne jouaient
 *    le son hors ligne. C'est la SEULE requête partielle prise en charge : toute autre reste au navigateur.
 *  - Les copies de pages se renouvellent SANS intercepter la navigation : la page signale chaque
 *    navigation réussie (message CACHE_PAGE) ; le worker relit la page et la garde. Une seule
 *    condition : réponse 200 de même origine, HTML, sans redirection. Un 401 (ou un 404, un 5xx)
 *    n'est jamais gardé. Les identifiants ne sont jamais lus ni stockés : ils restent dans le cache
 *    d'authentification du navigateur.
 *  - Version : lue dans `sw.js?v=<version>` (voir src/ui/pwa/registration.ts). Un changement de
 *    version installe un nouveau worker qui ATTEND : il ne s'active qu'au lancement suivant, ou
 *    quand un parent clique « Mettre à jour » (message SKIP_WAITING). Jamais d'interruption.
 *  - Précache : une panne passagère (réseau coupé en route, 5xx) sur une page, un script ou un style qui manque fait ÉCHOUER
 *    l'installation, qui sera retentée au lancement suivant : un worker « prêt » ne garde jamais une coquille trouée. Un refus
 *    durable (401, 404 : une route qui n'existe pas, une adresse que la page cite à tort) est ignoré, comme avant.
 *    La page vérifie ensuite que le worker garde bien la coquille (message CHECK_READY) avant de dire « Prêt », et la
 *    répare au besoin (message REPAIR : le navigateur peut vider un cache de lui-même, sous la pression du stockage).
 *  - À l'activation, tout cache `precepteur-*` d'une autre version est supprimé, SAUF le cache des voix
 *    enregistrées (`precepteur-audio-<génération>`), qui traverse les versions : un déploiement ne
 *    re-télécharge pas les ~33 Mo de mp3 (1 359 fichiers, voir /audio/fr/manifest.json). Voir « Voix enregistrées » plus bas.
 *    Sont aussi épargnés les caches d'un worker de la même inscription qui s'installe ou qui attend (`installing`, `waiting`) :
 *    en activant la version qui était en attente, on supprimait les caches de la plus récente en train de se remplir.
 *
 * Le fichier fonctionne aussi comme module Node (module.exports) pour les tests : les écouteurs
 * ne sont posés que dans un vrai ServiceWorkerGlobalScope.
 */
'use strict';

(function () {
  var CACHE_PREFIX = 'precepteur-';
  var OFFLINE_PATH = '/hors-ligne';
  var ATELIER_RUNTIME_PATH = '/atelier-codex/sandbox.js';

  /** Routes sans paramètre gardées à l'installation : espace enfant, accueil, Espace Parents. */
  var STATIC_PAGES = [
    '/hors-ligne',
    '/',
    '/bienvenue',
    '/missions',
    '/lecons',
    '/dojo',
    '/outils',
    '/copie',
    '/hors-piste',
    '/hors-piste/carnet',
    '/hors-piste/coffre',
    '/hors-piste/detective',
    '/hors-piste/studio',
    '/hors-piste/studio/programmer',
    '/hors-piste/studio/coder',
    '/hors-piste/studio/piko',
    '/hors-piste/studio/donnees',
    '/hors-piste/studio/microbit',
    '/hors-piste/studio/projets',
    '/moi/projets',
    '/hors-piste/studio/double-tamis',
    '/moi',
    '/moi/carnet',
    '/moi/cartable',
    '/moi/compagnon',
    '/moi/confort',
    '/moi/exploits',
    '/moi/parents',
    '/moi/passions',
    '/moi/rappels',
    '/parents',
    '/parents/controles',
    '/parents/copies',
    '/parents/devoirs',
    '/parents/devoirs/preparer',
    '/parents/guide',
    '/parents/journal',
    '/parents/rappels',
    '/parents/labo',
    '/parents/labo/delegation',
    '/parents/labo/mascotte',
    '/parents/reglages',
    '/parents/relire-selection',
  ];

  /**
   * Routes à paramètre (`/missions/<id>`…). Leur HTML ne dépend de l'identifiant qu'à quatre
   * endroits des données de Next : il suffit de garder UNE page modèle par famille et de remplacer
   * l'identifiant. Ainsi un devoir créé sans réseau s'ouvre quand même. Vérifié sur le build : le
   * HTML modèle, identifiant remplacé, est identique octet pour octet à celui du serveur.
   */
  var DYNAMIC_FAMILIES = ['/missions/', '/lecons/', '/dojo/', '/moi/cartable/', '/hors-piste/detective/', '/hors-piste/studio/programmer/', '/hors-piste/studio/donnees/', '/hors-piste/studio/microbit/', '/hors-piste/studio/projets/', '/hors-piste/studio/'];
  var TEMPLATE_ID = 'zz-modele-hors-ligne';
  /** Caractères non réservés d'une URL : l'identifiant s'écrit pareil partout (jamais de %xx à recoder). */
  var SAFE_ID = /^[A-Za-z0-9._~-]{1,80}$/;
  var TEMPLATE_PAGES = DYNAMIC_FAMILIES.map(function (family) {
    return family + TEMPLATE_ID;
  });
  var PRECACHE_PAGES = STATIC_PAGES.concat(TEMPLATE_PAGES);
  /** Sans la page hors-ligne, le worker ne sert à rien : son installation échoue (et sera retentée). */
  var REQUIRED_PAGES = ['/hors-ligne'];
  var AUDIO_MANIFEST_PATH = '/audio/fr/manifest.json';
  /**
   * Sons de Cap (`public/audio/cap/<nom>.mp3`, catalogue `audio/sons-cap.json`). La liste est celle des fichiers du dossier :
   * un test (sw.test.ts) la compare au dossier et à `CAP_SOUND_FILES` (src/ui/mascotte/sounds.ts).
   */
  var CAP_AUDIO_PATH = /^\/audio\/cap\/[a-z0-9][a-z0-9-]{0,39}\.mp3$/;
  var ENGLISH_CATALOGUE_AUDIO_PATH = /^\/audio\/en\/[0-9a-f]{64}\.mp3$/;
  var CAP_SOUNDS = [];
  var PRECACHE_FILES = [
    { path: '/manifest.json', kind: 'manifest', cache: 'pages' },
    { path: '/icon.svg', kind: 'asset', cache: 'static' },
    // Liste des voix enregistrées : petite, et nécessaire pour savoir quels fichiers jouer hors ligne.
    { path: AUDIO_MANIFEST_PATH, kind: 'audio-manifest', cache: 'static' },
  ].concat(
    CAP_SOUNDS.map(function (name) {
      // Petits fichiers (5 à 10 Ko) : gardés dès l'installation, pour que Cap fasse ses bruits même si le premier son
      // est demandé Wi-Fi coupé.
      return { path: '/audio/cap/' + name + '.mp3', kind: 'asset', cache: 'static' };
    })
  );

  var MAX_PAGE_ENTRIES = 80;
  var PROTECTED_PAGE_PATHS = PRECACHE_PAGES.concat(PRECACHE_FILES.filter(function (file) {
    return file.cache === 'pages';
  }).map(function (file) { return file.path; }));
  var MAX_PRECACHED_ASSETS = 250;
  var ASSET_CONCURRENCY = 6;
  /** Une même page n'est pas relue plus d'une fois par minute (navigations rapprochées). */
  var REFRESH_MIN_INTERVAL_MS = 60000;
  var MAX_RECENT_PAGES = 200;

  var PAINTING_PATH = /^\/illustrations\/(?:gouache-v1|observatoire-v1)\/[a-z-]+\.webp$/;
  var FONT_PATH = /\.(?:woff2?|ttf|otf)$/i;
  var ICON_PATH = /^\/(?:icon|apple-icon|apple-touch-icon|favicon|android-chrome)[^/]*\.(?:svg|png|ico|webp)$|^\/icons\//i;
  // Voix enregistrées : le nom est l'empreinte de la PHRASE (voir scripts/audio/cle.mjs), pas celle du son.
  // Leur liste (`/audio/fr/manifest.json`) change à chaque génération : réseau d'abord, cache en secours.
  var AUDIO_DIR = '/audio/fr/';
  var AUDIO_PATH = /^\/audio\/fr\/[0-9a-f]{16}\.mp3$/;
  var AUDIO_FILE = /^[0-9a-f]{16}\.mp3$/;
  var AUDIO_KEY = /^[0-9a-f]{16}$/;
  /** Repère rangé dans le cache audio : la voix (champ `voix` du manifeste) qui a produit les fichiers gardés. */
  var AUDIO_VOICE_MARKER = AUDIO_DIR + 'voix.txt';
  /**
   * Cache des voix : SANS version du worker (un déploiement ne le vide pas), mais avec une « génération ».
   * Le nom d'un fichier est l'empreinte de la phrase, pas celle de l'audio : si des fichiers sont refaits sous
   * les mêmes noms sans changer de voix (prononciation corrigée), augmenter ce numéro suffit à repartir de zéro
   * (l'ancien cache est supprimé à l'activation). Un changement de voix, lui, est repéré tout seul.
   */
  var AUDIO_GENERATION = 1;
  var AUDIO_CACHE = CACHE_PREFIX + 'audio-' + AUDIO_GENERATION;

  // Observatoire cosmique : noyau scientifique vérifié par empreinte de manifeste + ressources à la demande.
  // Découplé de STATIC_PAGES : une panne ou lenteur sur `/observatoire` ou `/cosmos/*` ne bloque jamais la coque globale.
  var COSMOS_LESSON_PAGES = ['/observatoire'];
  var COSMOS_BUILD_MANIFEST_PATH = '/cosmos/build-manifest.json';
  var COSMOS_BUILD_MANIFEST_SCHEMA = 'cosmos-build-manifest/1.0';
  var COSMOS_DEFAULT_LESSON = 'lunation-core';
  var COSMOS_COMMIT_MARKER = '/__cosmos_kernel_commit__';
  var COSMOS_POINTER_MARKER = '/__cosmos_active_pointer__';
  var COSMOS_PACK_COMMIT_MARKER = '/__cosmos_pack_commit__';
  var COSMOS_PACK_POINTER_PREFIX = '/__cosmos_pack_pointer__/';
  var COSMOS_PACK_ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
  var COSMOS_KERNEL_PATH = /^\/cosmos\/(?:manifest\.json|ephemeris\/[A-Za-z0-9._-]+\.(?:json|bin))$/;
  var COSMOS_PACK_ENTRY_PATH = /^\/cosmos\/(?:ephemeris|datasets|stars|models)\/[A-Za-z0-9._-]+\.(?:json|bin)$/;
  var COSMOS_SCIENTIFIC_PATH = /^\/cosmos\/(?:ephemeris|datasets|stars|models)\/[A-Za-z0-9._/-]+\.(?:json|bin)$/;
  var COSMOS_OPTIONAL_PATH = /^\/cosmos\/(?:textures|portraits|datasets|stars|models|ephemeris)\/[A-Za-z0-9._/-]+\.(?:webp|png|jpe?g|avif|ktx2|bin|json)$/;
  var COSMOS_HD_TEXTURE_PATH = /(?:^|\/)textures\/|\.(?:webp|png|jpe?g|avif|ktx2)$/i;
  var COSMOS_SHA256_RE = /^[0-9a-f]{64}$/;
  var COSMOS_ALLOWED_FORMATS = {
    json: true,
    binary: true,
    javascript: true,
    css: true,
    woff2: true,
    woff: true,
    ttf: true,
    otf: true,
    wasm: true,
    html: true,
  };

  function isCosmosLessonPath(pathname) {
    return COSMOS_LESSON_PAGES.indexOf(pathname) !== -1;
  }

  function noop() {}

  // ---------------------------------------------------------------- versions et noms de caches

  /** `?v=abc123` de l'adresse du script, nettoyé ; « dev » si absent. */
  function versionFromUrl(href) {
    try {
      var raw = new URL(href).searchParams.get('v') || '';
      var clean = raw.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40);
      return clean || 'dev';
    } catch (error) {
      return 'dev';
    }
  }

  function cacheNames(version) {
    return { pages: CACHE_PREFIX + 'pages-' + version, static: CACHE_PREFIX + 'static-' + version, audio: AUDIO_CACHE };
  }

  /**
   * Caches versionnés propres à l'Observatoire cosmique :
   * - `meta` : pointeur atomique vers le `manifestFingerprint` actif pour cette version ;
   * - `kernel` : cache isolé par `(version, fingerprint)` contenant HTML + chunks + noyau scientifique ;
   * - `optional` : ressources facultatives chargées à la demande.
   */
  function cosmosCacheNames(version, fingerprint) {
    var fp = typeof fingerprint === 'string' && COSMOS_SHA256_RE.test(fingerprint) ? fingerprint.slice(0, 12) : '';
    var prefix = CACHE_PREFIX + 'cosmos-kernel-' + version;
    return {
      meta: CACHE_PREFIX + 'cosmos-meta-' + version,
      kernel: fp ? prefix + '-' + fp : prefix,
      kernelPrefix: prefix,
      optional: CACHE_PREFIX + 'cosmos-optional-' + version,
    };
  }

  function isCosmosKernelCacheForVersion(cacheName, version) {
    var prefix = CACHE_PREFIX + 'cosmos-kernel-' + version;
    return cacheName === prefix || cacheName.indexOf(prefix + '-') === 0;
  }

  function sanitizeCosmosPackId(packId) {
    if (typeof packId !== 'string') return '';
    var trimmed = packId.trim();
    return COSMOS_PACK_ID_RE.test(trimmed) ? trimmed : '';
  }

  function cosmosPackCacheName(version, packId, packFingerprint) {
    var safePack = sanitizeCosmosPackId(packId) || 'pack';
    var fp = typeof packFingerprint === 'string' && COSMOS_SHA256_RE.test(packFingerprint) ? packFingerprint.slice(0, 12) : '';
    var prefix = CACHE_PREFIX + 'cosmos-pack-' + version + '-' + safePack;
    return fp ? prefix + '-' + fp : prefix;
  }

  function isCosmosPackCacheForVersion(cacheName, version, packId) {
    if (packId) {
      var safePack = sanitizeCosmosPackId(packId);
      if (!safePack) return false;
      var packPrefix = CACHE_PREFIX + 'cosmos-pack-' + version + '-' + safePack;
      return cacheName === packPrefix || cacheName.indexOf(packPrefix + '-') === 0;
    }
    var prefix = CACHE_PREFIX + 'cosmos-pack-' + version + '-';
    return cacheName.indexOf(prefix) === 0;
  }

  /**
   * Caches à supprimer : ceux de Précepteur qui ne sont pas de la version courante. Le cache des voix en est
   * exclu (il survit aux déploiements) ; un cache des voix d'une AUTRE génération, lui, est supprimé.
   */
  function staleCaches(allNames, version, alsoKeep) {
    var current = cacheNames(version);
    var currentCosmos = cosmosCacheNames(version);
    var keptVersions = [version].concat(alsoKeep || []);
    var spared = {};
    (alsoKeep || []).forEach(function (other) {
      var names = cacheNames(other);
      var cosmos = cosmosCacheNames(other);
      spared[names.pages] = true;
      spared[names.static] = true;
      spared[cosmos.meta] = true;
      spared[cosmos.optional] = true;
    });
    return allNames.filter(function (name) {
      if (name.indexOf(CACHE_PREFIX) !== 0) return false;
      if (
        name === current.pages ||
        name === current.static ||
        name === current.audio ||
        name === currentCosmos.meta ||
        name === currentCosmos.optional ||
        spared[name]
      ) {
        return false;
      }
      for (var i = 0; i < keptVersions.length; i += 1) {
        if (isCosmosKernelCacheForVersion(name, keptVersions[i]) || isCosmosPackCacheForVersion(name, keptVersions[i])) return false;
      }
      return true;
    });
  }

  /** Versions des workers de l'inscription qui ne sont pas encore actifs : leurs caches sont en cours de remplissage ou prêts. */
  function pendingVersions(registration, version) {
    var versions = [];
    ['installing', 'waiting'].forEach(function (slot) {
      var worker = registration && registration[slot];
      if (!worker || !worker.scriptURL) return;
      var other = versionFromUrl(worker.scriptURL);
      if (other !== version && versions.indexOf(other) === -1) versions.push(other);
    });
    return versions;
  }

  /** Repère laissé par le coupe-circuit : la page, qui le voit, ne réenregistre pas le worker. */
  function killMarkerName(version) {
    return CACHE_PREFIX + 'killed-' + version;
  }

  // ---------------------------------------------------------------- quelle requête, quel traitement

  /**
   * Classe une requête : `ignore` (le navigateur la traite seul), `static` / `asset` / `audio` (cache d'abord),
   * `audio-manifest` (réseau d'abord, cache en secours),
   * `navigation` / `private-navigation` (réseau d'abord), `manifest` (copie hors ligne),
   * `cosmos-navigation` (page de l'Observatoire ou de ses points d'entrée, copie en cas de panne réseau).
   * Les données de navigation de Next (RSC) sont `ignore` : hors ligne, leur échec natif suffit,
   * Next ouvre alors la page par une vraie navigation, que le worker sert depuis sa copie.
   * `request` : { method, url, mode, headers: { get } } ; `origin` : celle du service worker.
   */
  function sensitiveAgentPath(path) {
    return /^\/(?:mcp(?:\/|$)|a2a(?:\/|$)|oauth(?:\/|$)|\.well-known(?:\/|$)|(?:famille|devoirs-famille|lecons-famille)(?:\/|$)|parents\/(?:a-valider|reglages\/(?:agent|atelier-codex)|famille)(?:\/|$))/.test(path);
  }

  /**
   * Pages de l'Espace Parents où l'on relit les cours de l'assistant : jamais gardées ni lues par le worker, mais ce sont des
   * pages de la navigation de l'application. Hors ligne, elles ont la page « Pas de réseau » (sans rien de leur contenu), pas
   * l'erreur du navigateur, d'où l'on ne revient pas dans une application installée.
   */
  function privateParentPage(path) {
    return /^\/(?:(?:famille|devoirs-famille|lecons-famille)(?:\/|$)|parents\/(?:a-valider|reglages\/(?:agent|atelier-codex)|famille)(?:\/|$))/.test(path);
  }

  function classifyRequest(request, origin) {
    function ignore(reason) {
      return { kind: 'ignore', reason: reason };
    }
    if (request.method !== 'GET') return ignore('method');
    var url;
    try {
      url = new URL(request.url);
    } catch (error) {
      return ignore('url');
    }
    if (url.origin !== origin) return ignore('cross-origin');
    var path = url.pathname;
    if (sensitiveAgentPath(path)) {
      return request.mode === 'navigate' && privateParentPage(path) ? { kind: 'private-navigation' } : ignore('agent-private');
    }
    // Synchronisation, voix, ingestion, tâche de nuit : jamais en cache, jamais interceptées.
    if (path === '/api' || path.indexOf('/api/') === 0) return ignore('api');
    // Les jeux scientifiques passent par leur vérification même avec un en-tête Range ou Accept atypique.
    if (COSMOS_KERNEL_PATH.test(path)) return { kind: 'cosmos-kernel' };
    if (COSMOS_SCIENTIFIC_PATH.test(path)) return { kind: 'cosmos-optional' };
    var accept = request.headers.get('accept') || '';
    if (accept.indexOf('text/event-stream') !== -1) return ignore('event-stream');
    // Les MP3 publics joués avec une balise audio se relisent par plages depuis leur copie entière.
    var range = request.headers.get('range');
    var publicAudio = CAP_AUDIO_PATH.test(path) || ENGLISH_CATALOGUE_AUDIO_PATH.test(path);
    if (range && !publicAudio) return ignore('range');
    if (path === '/sw.js') return ignore('service-worker');
    if (path === ATELIER_RUNTIME_PATH && /^\?v=[A-Za-z0-9._-]{1,40}$/.test(url.search)) return { kind: 'atelier-runtime' };
    if (publicAudio) return range ? { kind: 'asset', range: range } : { kind: 'asset' };
    if (path.indexOf('/_next/static/') === 0) return { kind: 'static' };
    if (AUDIO_PATH.test(path)) return { kind: 'audio' };
    if (PAINTING_PATH.test(path) || FONT_PATH.test(path) || ICON_PATH.test(path)) return { kind: 'asset' };
    if (path === AUDIO_MANIFEST_PATH) return { kind: 'audio-manifest' };
    if (path === COSMOS_BUILD_MANIFEST_PATH) {
      // Un contrôle en ligne (`?live=1`, `cache: 'no-store'` ou en-tête dédié) interroge toujours le serveur actif.
      if (url.searchParams.has('live') || request.cache === 'no-store' || request.headers.get('x-cosmos-live-check') === '1') {
        return ignore('cosmos-live-manifest');
      }
      return { kind: 'cosmos-manifest' };
    }
    if (path.indexOf('/cosmos/') === 0) {
      if (path.indexOf('..') !== -1) return ignore('cosmos-unsafe');
      if (COSMOS_OPTIONAL_PATH.test(path)) return { kind: 'cosmos-optional' };
      return ignore('other');
    }
    if (path === '/manifest.json' || path === '/manifest.webmanifest') return { kind: 'manifest' };
    if (request.mode === 'navigate') {
      if (path === '/' || path === '/hors-piste' || path === '/outils' || path === OFFLINE_PATH || isCosmosLessonPath(path)) return { kind: 'cosmos-navigation' };
      if (path.indexOf('/missions/') === 0 && dynamicTemplate(path)) return { kind: 'mission-navigation' };
      return { kind: 'navigation' };
    }
    if (request.headers.get('rsc') === '1' || url.searchParams.has('_rsc')) return ignore('rsc');
    return ignore('other');
  }

  /**
   * Le worker répond-il à cette requête ? 'cache-first' (sous-ressources de Next), 'network-first'
   * (liste des voix enregistrées : réseau d'abord, copie gardée en secours), 'navigation-network-first'
   * (réponse HTTP, sinon copie publique ou écran de secours pour une page privée), 'offline'
   * (manifeste gardé sur l'appareil) ou 'none' (le navigateur s'en charge,
   * authentification comprise). `onLine` est `navigator.onLine` ; seul `false` compte.
   */
  function interceptionFor(kind, onLine) {
    if (
      kind === 'static' ||
      kind === 'atelier-runtime' ||
      kind === 'asset' ||
      kind === 'audio' ||
      kind === 'cosmos-manifest' ||
      kind === 'cosmos-kernel' ||
      kind === 'cosmos-optional'
    ) {
      return 'cache-first';
    }
    if (kind === 'audio-manifest') return 'network-first';
    if (kind === 'cosmos-navigation' || kind === 'mission-navigation') return 'navigation-network-first';
    // Au redémarrage de Chrome, laisser passer la première navigation sans répondre
    // peut livrer un 401 au document sans ouvrir la boîte de connexion. Comme pour
    // l'accueil, rendre explicitement la main au navigateur en cas de défi Basic.
    if (kind === 'navigation' || kind === 'private-navigation') return 'navigation-network-first';
    if (kind === 'manifest' && onLine === false) return 'offline';
    return 'none';
  }

  /** Les seuls faits d'une réponse utiles à la décision (testables sans réseau). */
  function describeResponse(response) {
    return {
      status: response.status,
      type: response.type,
      redirected: Boolean(response.redirected),
      contentType: response.headers.get('content-type') || '',
      vary: response.headers.get('vary') || '',
    };
  }

  /**
   * Une réponse peut-elle entrer en cache ? Seulement un 200 « basic » (même origine), sans
   * redirection, de la bonne nature : un 401 d'authentification, un 404, un 5xx, une réponse
   * opaque ou une page de portail captif prise pour un script ne sont jamais gardés.
   */
  function isCacheableResponse(kind, info) {
    if (!info || info.status !== 200) return false;
    if (info.type !== 'basic' && info.type !== 'default') return false;
    if (info.redirected) return false;
    if (/(^|,)\s*\*/.test(info.vary)) return false;
    var type = info.contentType.toLowerCase();
    if (kind === 'navigation') return type.indexOf('text/html') !== -1;
    if (kind === 'atelier-runtime') return /^(?:application|text)\/javascript(?:;|$)/.test(type);
    if (kind === 'rsc') return type.indexOf('text/x-component') !== -1;
    if (kind === 'manifest' || kind === 'audio-manifest' || kind === 'cosmos-manifest') return type.indexOf('json') !== -1;
    // static, asset, audio, cosmos-kernel, cosmos-optional : jamais de HTML (portail captif, page d'erreur).
    return type.indexOf('text/html') === -1;
  }

  /**
   * Route à paramètre sans copie : la page modèle de sa famille et l'identifiant demandé, ou null
   * (identifiant avec caractères réservés, sous-chemin, route qui a sa propre page).
   */
  function dynamicTemplate(pathname) {
    if (STATIC_PAGES.indexOf(pathname) !== -1) return null;
    for (var i = 0; i < DYNAMIC_FAMILIES.length; i += 1) {
      var family = DYNAMIC_FAMILIES[i];
      if (pathname.indexOf(family) !== 0) continue;
      var id = pathname.slice(family.length);
      if (id === TEMPLATE_ID || !SAFE_ID.test(id)) return null;
      return { path: family + TEMPLATE_ID, id: id };
    }
    return null;
  }

  /** HTML d'une route à paramètre, tiré de la page modèle : même contenu que celui du serveur. */
  function pageFromTemplate(cache, pathname) {
    var template = dynamicTemplate(pathname);
    if (!template) return Promise.resolve(null);
    return cache.match(template.path, { ignoreVary: true }).then(function (modelPage) {
      if (!modelPage) return null;
      return modelPage.text().then(function (html) {
        return new Response(html.split(TEMPLATE_ID).join(template.id), {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      });
    });
  }

  /** Le chemin d'un `?retour=` (chemin de l'application seulement), ou « / » : jamais une autre adresse. */
  function safeReturn(raw) {
    return typeof raw === 'string' && raw.charAt(0) === '/' && raw.charAt(1) !== '/' ? raw.split('?')[0] : '/';
  }

  /** Adresse de la page hors-ligne, qui sait où revenir. */
  function offlineLocation(origin, requestUrl) {
    var url = new URL(requestUrl);
    return origin + OFFLINE_PATH + '?retour=' + encodeURIComponent(url.pathname + url.search);
  }

  // ---------------------------------------------------------------- découverte des fichiers statiques

  var STATIC_FILE = '[A-Za-z0-9_\\-.%~/()@\\[\\]]+?\\.(?:js|css|woff2?|ttf|otf|png|svg|ico|webp|avif|jpe?g)';

  /** Adresses `/_next/static/...` citées dans une page HTML (balises et données de Next). */
  function extractStaticUrls(text) {
    var found = [];
    var seen = {};
    function add(path) {
      if (!seen[path]) {
        seen[path] = true;
        found.push(path);
      }
    }
    var absolute = new RegExp('/_next/(static/' + STATIC_FILE + ')', 'g');
    var match;
    while ((match = absolute.exec(text)) !== null) add('/_next/' + match[1]);
    // Données de Next : "static/chunks/…js" sans le préfixe /_next/.
    var relative = new RegExp('["\'](static/(?:chunks|css|media)/' + STATIC_FILE + ')["\']', 'g');
    while ((match = relative.exec(text)) !== null) add('/_next/' + match[1]);
    return found;
  }

  /** Polices et images citées par une feuille de style. */
  function extractFontUrls(css) {
    var found = [];
    var seen = {};
    var pattern = /url\(\s*["']?(\/_next\/static\/[^"')\s]+)["']?\s*\)/g;
    var match;
    while ((match = pattern.exec(css)) !== null) {
      if (!seen[match[1]]) {
        seen[match[1]] = true;
        found.push(match[1]);
      }
    }
    return found;
  }

  // ---------------------------------------------------------------- taille du cache des pages

  /**
   * Adresses à supprimer pour revenir à `max` entrées : les plus anciennes d'abord, jamais la
   * coquille préchargée (`protectedPaths`, sans paramètres).
   */
  function trimPlan(urls, max, protectedPaths) {
    var excess = urls.length - max;
    var victims = [];
    for (var i = 0; i < urls.length && victims.length < excess; i += 1) {
      var parsed;
      try {
        parsed = new URL(urls[i]);
      } catch (error) {
        parsed = null;
      }
      var keep = parsed && parsed.search === '' && protectedPaths.indexOf(parsed.pathname) !== -1;
      if (!keep) victims.push(urls[i]);
    }
    return victims;
  }

  function trimCache(cache, max) {
    return cache
      .keys()
      .then(function (keys) {
        var victims = trimPlan(
          keys.map(function (request) {
            return request.url;
          }),
          max,
          PROTECTED_PAGE_PATHS
        );
        return Promise.all(
          victims.map(function (url) {
            return cache.delete(url);
          })
        );
      })
      .catch(noop);
  }

  // ---------------------------------------------------------------- stratégies

  /**
   * Cache d'abord (fichiers au nom haché, polices, icônes, voix). Pour les fichiers de Next, le cache est
   * celui de la version courante : il se renouvelle avec chaque nouvelle version. Les voix ont le leur.
   */
  function cacheFirst(deps, cache, request, kind) {
    return cache.match(request, { ignoreVary: true }).then(function (hit) {
      if (hit) return hit;
      return deps.fetch(request).then(function (response) {
        if (isCacheableResponse(kind, describeResponse(response))) {
          deps.waitUntil(cache.put(request, response.clone()).catch(noop));
        }
        return response;
      });
    });
  }

  /**
   * Plage d'octets demandée (« bytes=0- », « bytes=100-199 », « bytes=-50 ») sur un fichier de `size` octets : { start, end }
   * (fin comprise), `null` si l'en-tête n'est pas une plage simple (plusieurs plages, unité inconnue : le fichier entier
   * est alors rendu, ce que la norme permet) ou 'unsatisfiable' si elle tombe hors du fichier.
   */
  function parseByteRange(header, size) {
    var match = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(header || '');
    if (!match || (match[1] === '' && match[2] === '')) return null;
    var start;
    var end;
    if (match[1] === '') {
      // « les n derniers octets »
      var last = parseInt(match[2], 10);
      if (!(last > 0)) return 'unsatisfiable';
      start = Math.max(0, size - last);
      end = size - 1;
    } else {
      start = parseInt(match[1], 10);
      end = match[2] === '' ? size - 1 : Math.min(parseInt(match[2], 10), size - 1);
    }
    if (!(start < size) || end < start) return 'unsatisfiable';
    return { start: start, end: end };
  }

  /** Réponse 206 (Content-Range) tirée d'un fichier entier ; un fichier qui n'est pas un 200 est rendu tel quel. */
  function rangeResponse(whole, header) {
    if (whole.status !== 200) return Promise.resolve(whole);
    var type = whole.headers.get('content-type') || 'audio/mpeg';
    return whole.arrayBuffer().then(function (buffer) {
      var total = buffer.byteLength;
      var range = parseByteRange(header, total);
      if (range === null) {
        return new Response(buffer, {
          status: 200,
          headers: { 'Content-Type': type, 'Content-Length': String(total), 'Accept-Ranges': 'bytes' },
        });
      }
      if (range === 'unsatisfiable') {
        return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + total } });
      }
      var part = buffer.slice(range.start, range.end + 1);
      return new Response(part, {
        status: 206,
        headers: {
          'Content-Type': type,
          'Content-Length': String(part.byteLength),
          'Content-Range': 'bytes ' + range.start + '-' + range.end + '/' + total,
          'Accept-Ranges': 'bytes',
        },
      });
    });
  }

  /**
   * Requête PARTIELLE d'un MP3 public (la balise audio demande « Range: bytes=0- » puis la suite). Le fichier entier vient
   * du cache, sinon du réseau SANS « Range » (puis il est gardé : une réponse 206 ne peut pas entrer en cache), et la plage
   * demandée en est tirée. Sans copie ni réseau, une erreur réseau franche : Cap reste silencieux.
   */
  function cacheFirstRange(deps, cache, request, kind, rangeHeader) {
    return cache
      .match(request.url, { ignoreVary: true })
      .then(function (hit) {
        if (hit) return hit;
        return deps.fetch(request.url, { credentials: 'same-origin' }).then(function (response) {
          if (isCacheableResponse(kind, describeResponse(response))) {
            deps.waitUntil(cache.put(request.url, response.clone()).catch(noop));
          }
          return response;
        });
      })
      .then(function (whole) {
        return rangeResponse(whole, rangeHeader);
      })
      .catch(function () {
        return Response.error();
      });
  }

  /**
   * Réseau d'abord, copie gardée en secours (liste des voix enregistrées : elle change à chaque génération,
   * mais sans réseau la dernière copie suffit). Une réponse inutilisable (401, 5xx, page de portail
   * captif) ne remplace jamais la copie : elle ne sert que s'il n'y a rien d'autre à rendre.
   */
  function networkFirst(deps, cache, request, kind) {
    function fromCache() {
      return cache.match(request, { ignoreVary: true, ignoreSearch: true });
    }
    return deps.fetch(request).then(
      async function (response) {
        if (await canKeepFile(kind, response)) {
          deps.waitUntil(cache.put(request, response.clone()).catch(noop));
          // Une réponse fraîche et utilisable (jamais la copie de secours) : l'appelant peut s'en servir (ménage des voix).
          if (deps.fresh) deps.fresh(response.clone());
          return response;
        }
        return fromCache().then(function (cached) {
          return cached || response;
        });
      },
      function () {
        return fromCache().then(function (cached) {
          return cached || Response.error();
        });
      }
    );
  }

  /** Une page de l'Espace Parents (la page « Pas de réseau » parle alors au parent, pas à l'enfant). */
  function isParentPath(path) {
    return path === '/parents' || path.indexOf('/parents/') === 0;
  }

  /**
   * Dernier recours : une page minimale, sans script de Next, avec des couleurs système. `forParent` : la page demandée est une
   * page de l'Espace Parents (ou on y retournait) : le texte s'adresse à un adulte, comme la page « Pas de réseau » de l'application.
   */
  function offlineFallbackResponse(forParent) {
    var html =
      '<!doctype html><html lang="fr"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<meta name="color-scheme" content="light dark"><title>Pas de réseau</title>' +
      '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:1.5rem;' +
      'font:1.1rem/1.5 system-ui,sans-serif;background:Canvas;color:CanvasText;text-align:center}' +
      'main{max-width:30rem}button{font:inherit;padding:.8rem 1.6rem;border-radius:.8rem;' +
      'border:2px solid currentColor;background:Canvas;color:CanvasText;cursor:pointer}</style></head>' +
      '<body><main><h1>Pas de réseau pour l’instant</h1>' +
      '<p>' + (forParent ? 'Ce que vous avez enregistré reste sur cet appareil.' : 'Ton travail est gardé sur cet appareil.') + '</p>' +
      '<p><button type="button" onclick="location.reload()">Réessayer</button></p></main></body></html>';
    return new Response(html, {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  /**
   * Navigation sans réseau : la copie gardée de la page, sinon
   * la page modèle de sa famille de routes, sinon la page hors-ligne qui sait où revenir.
   */
  function offlineNavigation(deps, cache, request, version) {
    var url = new URL(request.url);
    var onOfflinePage = url.pathname === OFFLINE_PATH;
    var cosmosPageLookup =
      isCosmosLessonPath(url.pathname) && deps && deps.caches
        ? resolveActiveCosmosKernelCacheName(deps, version).then(function (kernelCacheName) {
            if (!kernelCacheName) return null;
            return deps.caches.open(kernelCacheName).then(function (kernelCache) {
              return kernelCache.match(url.pathname, { ignoreVary: true, ignoreSearch: true });
            });
          })
        : Promise.resolve(null);
    return cosmosPageLookup
      .then(function (cosmosHit) {
        if (cosmosHit) return cosmosHit;
        if (isCosmosLessonPath(url.pathname)) return null;
        return cache
          .match(request, { ignoreVary: true, ignoreSearch: onOfflinePage })
          .then(function (exact) {
            // Une page rouverte avec d'autres paramètres reprend la copie de la même page.
            return exact || cache.match(request, { ignoreVary: true, ignoreSearch: true });
          });
      })
      .then(function (cached) {
        if (cached) return cached;
        // La page « Pas de réseau » elle-même sait où l'on retournait (`?retour=`) : pour un parent, le texte d'un adulte.
        var forParent = isParentPath(onOfflinePage ? safeReturn(url.searchParams.get('retour')) : url.pathname);
        if (onOfflinePage) return offlineFallbackResponse(forParent);
        return pageFromTemplate(cache, url.pathname).then(function (fromModel) {
          if (fromModel) return fromModel;
          return cache.match(OFFLINE_PATH, { ignoreSearch: true, ignoreVary: true }).then(function (offline) {
            if (!offline) return offlineFallbackResponse(forParent);
            return Response.redirect(offlineLocation(deps.origin, request.url), 302);
          });
        });
      });
  }

  /**
   * Page privée de l'assistant, hors ligne : la page « Pas de réseau » qui sait où revenir (le chemin seul, jamais les
   * paramètres de l'adresse ni une copie de la page, qui ne doit pas exister).
   */
  function offlinePrivatePage(deps, cache, request) {
    var path = new URL(request.url).pathname;
    return cache.match(OFFLINE_PATH, { ignoreSearch: true, ignoreVary: true }).then(function (offline) {
      if (!offline) return offlineFallbackResponse(isParentPath(path));
      return Response.redirect(offlineLocation(deps.origin, deps.origin + path), 302);
    });
  }

  /** Manifeste hors ligne : sa copie, sinon une erreur réseau franche (le navigateur garde l'ancien). */
  function offlineManifest(cache, request) {
    return cache.match(request, { ignoreVary: true, ignoreSearch: true }).then(function (cached) {
      return cached || Response.error();
    });
  }

  // ---------------------------------------------------------------- copies de pages (sans intercepter)

  /**
   * Chemin (avec paramètres) d'une page signalée par la page elle-même, ou null si ce n'est pas
   * une page de l'application : autre origine, API, fichiers de Next, worker, manifeste, polices.
   */
  function parsePagePath(raw, origin) {
    if (typeof raw !== 'string' || raw.length === 0 || raw.length > 300) return null;
    if (raw.charAt(0) !== '/' || raw.charAt(1) === '/' || /[\\\u0000-\u001f]/.test(raw)) return null;
    var url;
    try {
      url = new URL(raw, origin);
    } catch (error) {
      return null;
    }
    if (url.origin !== origin) return null;
    var path = url.pathname;
    if (sensitiveAgentPath(path)) return null;
    if (path === '/api' || path.indexOf('/api/') === 0 || path.indexOf('/_next/') === 0) return null;
    if (path === '/sw.js' || path === ATELIER_RUNTIME_PATH || path === '/manifest.json' || path === OFFLINE_PATH) return null;
    if (path.indexOf('/audio/') === 0) return null;
    if (path === '/cosmos' || path.indexOf('/cosmos/') === 0) return null;
    if (PAINTING_PATH.test(path) || FONT_PATH.test(path) || ICON_PATH.test(path) || AUDIO_PATH.test(path)) return null;
    return path + url.search;
  }

  /**
   * La page vient de s'afficher avec succès : on la relit et on la garde pour le hors-ligne. Le
   * worker n'est pas sur le chemin de la navigation (aucune interception) ; la relecture est une
   * requête à part, qui part avec les identifiants déjà acceptés par le navigateur. Seule une
   * réponse 200 de même origine, HTML, sans redirection est gardée : jamais un 401.
   * `deps.recent` : mémoire des relectures récentes (au plus une par page et par minute).
   */
  function refreshPage(deps, cache, raw) {
    var path = parsePagePath(raw, deps.origin);
    if (!path) return Promise.resolve(false);
    // Les pages de leçons Cosmos ont leur propre installation vérifiée (taille, empreinte, scripts) :
    // `CACHE_PAGE` ne doit jamais y injecter un HTML non vérifié.
    if (isCosmosLessonPath(new URL(path, deps.origin).pathname)) return Promise.resolve(false);
    var recent = deps.recent || {};
    var now = deps.now ? deps.now() : Date.now();
    if (recent[path] !== undefined && now - recent[path] < REFRESH_MIN_INTERVAL_MS) return Promise.resolve(false);
    if (Object.keys(recent).length >= MAX_RECENT_PAGES) {
      Object.keys(recent).forEach(function (key) {
        delete recent[key];
      });
    }
    recent[path] = now;
    return deps.fetch(path, { cache: 'reload', credentials: 'same-origin' }).then(
      function (response) {
        if (!isCacheableResponse('navigation', describeResponse(response))) return false;
        return cache
          .put(path, response)
          .then(function () {
            return trimCache(cache, MAX_PAGE_ENTRIES);
          })
          .then(function () {
            return true;
          });
      },
      function () {
        return false;
      }
    );
  }

  // ---------------------------------------------------------------- voix enregistrées (cache stable)

  /**
   * Fichiers du manifeste des voix (`{ version: 1, voix, fichiers: { <clé>: '<clé>.mp3' } }`), sous forme d'ensemble
   * de noms de fichiers sûrs (16 caractères hexadécimaux + .mp3, comme `adopt` dans audioClips.ts), ou null si le
   * manifeste est illisible : dans ce cas on ne touche à rien.
   */
  function audioFilesOf(manifest) {
    if (!manifest || manifest.version !== 1 || !manifest.fichiers || typeof manifest.fichiers !== 'object' || Array.isArray(manifest.fichiers)) return null;
    var wanted = {};
    var keys = Object.keys(manifest.fichiers);
    keys.forEach(function (key) {
      var file = manifest.fichiers[key];
      if (AUDIO_KEY.test(key) && typeof file === 'string' && AUDIO_FILE.test(file)) wanted[file] = true;
    });
    return keys.length > 0 && Object.keys(wanted).length === 0 ? null : wanted;
  }

  async function canKeepFile(kind, response) {
    if (!isCacheableResponse(kind, describeResponse(response))) return false;
    if (kind !== 'audio-manifest') return true;
    try {
      return audioFilesOf(await response.clone().json()) !== null;
    } catch {
      return false;
    }
  }

  /** Nom de fichier d'une entrée du cache des voix, ou null (autre entrée : repère, intrus). */
  function audioFileOfUrl(url) {
    try {
      var path = new URL(url).pathname;
      return AUDIO_PATH.test(path) ? path.slice(AUDIO_DIR.length) : null;
    } catch (error) {
      return null;
    }
  }

  /** Entrées de voix du cache : { <nom de fichier>: <adresse> }. */
  function cachedAudio(cache) {
    return cache.keys().then(function (keys) {
      var present = {};
      keys.forEach(function (request) {
        var file = audioFileOfUrl(request.url);
        if (file) present[file] = request.url;
      });
      return present;
    });
  }

  function readVoiceMarker(cache) {
    return cache.match(AUDIO_VOICE_MARKER).then(
      function (response) {
        return response ? response.text() : null;
      },
      function () {
        return null;
      }
    );
  }

  /**
   * Aligne le cache sur le manifeste : vide tout si la voix a changé (mêmes noms, autre son), retire les fichiers
   * absents du manifeste, note la voix. Renvoie l'ensemble des fichiers voulus déjà gardés.
   */
  function alignAudioCache(cache, wanted, voice, report) {
    return readVoiceMarker(cache)
      .then(function (previousVoice) {
        if (previousVoice === null || voice === '' || previousVoice === voice) return null;
        return cachedAudio(cache).then(function (present) {
          return Promise.all(
            Object.keys(present).map(function (file) {
              return cache.delete(present[file]);
            })
          );
        });
      })
      .then(function () {
        return cachedAudio(cache);
      })
      .then(function (present) {
        var kept = {};
        var victims = [];
        Object.keys(present).forEach(function (file) {
          if (wanted[file]) kept[file] = true;
          else victims.push(file);
        });
        report.pruned = victims.length;
        report.cached = Object.keys(kept).length;
        return Promise.all(
          victims.map(function (file) {
            return cache.delete(present[file]);
          })
        ).then(function () {
          if (voice === '') return kept;
          return cache.put(AUDIO_VOICE_MARKER, new Response(voice)).then(
            function () {
              return kept;
            },
            function () {
              return kept;
            }
          );
        });
      });
  }

  /**
   * La liste des voix vient d'être lue sur le serveur (`response`, déjà jugée utilisable) : met le cache des voix en
   * phase avec elle. Voix changée (champ `voix`) : tout repart de zéro. Fichiers qui n'y figurent plus : retirés.
   * Ne télécharge RIEN (c'est la page qui pré-charge, au repos : audioPrecache.ts) et ne supprime rien si la liste est
   * illisible ou vide. Renvoie un bilan { skipped, wanted, cached, pruned }.
   */
  function pruneAudio(deps, response) {
    var report = { skipped: null, wanted: 0, cached: 0, pruned: 0 };
    return response
      .json()
      .then(
        function (manifest) {
          var wanted = audioFilesOf(manifest);
          if (wanted === null) {
            report.skipped = 'manifeste';
            return report;
          }
          var names = Object.keys(wanted);
          if (names.length === 0) {
            report.skipped = 'manifeste vide';
            return report;
          }
          report.wanted = names.length;
          var voice = typeof manifest.voix === 'string' ? manifest.voix : '';
          return deps.caches.open(AUDIO_CACHE).then(function (cache) {
            return alignAudioCache(cache, wanted, voice, report).then(function () {
              return report;
            });
          });
        },
        function () {
          report.skipped = 'manifeste';
          return report;
        }
      )
      .catch(function () {
        report.skipped = report.skipped || 'erreur';
        return report;
      });
  }

  // ---------------------------------------------------------------- coupe-circuit

  /**
   * Version « coupe-circuit » du worker : vide les caches `precepteur-*`, laisse un repère pour que
   * l'application ne se réenregistre pas pour ce build, se désinscrit puis recharge les pages.
   * Chaque étape est tolérante : un échec n'empêche pas les suivantes.
   */
  function runKillSwitch(deps, version) {
    return deps.caches
      .keys()
      .then(function (names) {
        return Promise.all(
          names
            .filter(function (name) {
              return name.indexOf(CACHE_PREFIX) === 0;
            })
            .map(function (name) {
              return deps.caches.delete(name);
            })
        );
      })
      .catch(noop)
      .then(function () {
        return deps.caches.open(killMarkerName(version)).then(function (marker) {
          return marker.put('/coupe-circuit', new Response('1'));
        });
      })
      .catch(noop)
      .then(function () {
        return deps.registration.unregister();
      })
      .catch(noop)
      .then(function () {
        return deps.clients.matchAll({ type: 'window', includeUncontrolled: true });
      })
      .then(function (windows) {
        return Promise.all(
          windows.map(function (client) {
            return Promise.resolve(client.navigate(client.url)).catch(noop);
          })
        );
      })
      .catch(noop);
  }

  // ---------------------------------------------------------------- installation

  function pool(items, size, worker) {
    var index = 0;
    function next() {
      if (index >= items.length) return Promise.resolve();
      var item = items[index];
      index += 1;
      return Promise.resolve(worker(item))
        .catch(noop)
        .then(next);
    }
    var runners = [];
    for (var i = 0; i < Math.min(size, items.length); i += 1) runners.push(next());
    return Promise.all(runners);
  }

  /**
   * Précache : pages de la coquille puis fichiers statiques qu'elles citent. Les identifiants de
   * l'authentification Basic sont déjà dans le navigateur (la page vient de se charger) : on
   * demande sans options particulières. Une page facultative qui échoue (401, 404…) est ignorée ;
   * la page hors-ligne, elle, est obligatoire.
   */
  function precache(deps, version) {
    var names = cacheNames(version);
    return Promise.all([deps.caches.open(names.pages), deps.caches.open(names.static)]).then(function (opened) {
      var pages = opened[0];
      var statics = opened[1];
      var texts = [];

      function fetchFresh(path) {
        return deps.fetch(path, { cache: 'reload', credentials: 'same-origin' });
      }

      // Une page obligatoire manquante fait échouer toute l'installation ; les autres sont facultatives... sauf si leur absence vient d'une
      // panne passagère (réseau coupé, 5xx) : un trou qui se reboucherait au prochain essai ne s'installe pas. Un refus durable
      // (401, 404) est ignoré. `holes` : les adresses manquantes pour cette raison.
      var requiredFailure = null;
      var holes = [];
      function keepPage(path) {
        var required = REQUIRED_PAGES.indexOf(path) !== -1;
        return fetchFresh(path).then(
          function (response) {
            if (!isCacheableResponse('navigation', describeResponse(response))) {
              if (required) requiredFailure = new Error('précache : ' + path + ' a répondu ' + response.status);
              else if (isTransientStatus(response.status)) holes.push(path);
              return null;
            }
            return response
              .clone()
              .text()
              .then(function (text) {
                if (required) texts.unshift(text);
                else texts.push(text);
                return pages.put(path, response);
              })
              .catch(function (error) {
                // Le cache refuse d'écrire (stockage plein) : une page obligatoire non rangée ne doit pas laisser
                // installer un worker sans page hors-ligne ; une page facultative est simplement ignorée.
                if (required) requiredFailure = error;
                return null;
              });
          },
          function (error) {
            if (required) requiredFailure = error;
            else holes.push(path);
            return null;
          }
        );
      }
      var pageJobs = [pool(PRECACHE_PAGES, ASSET_CONCURRENCY, keepPage)];

      var versionedRuntime = { path: ATELIER_RUNTIME_PATH + '?v=' + encodeURIComponent(version), kind: 'atelier-runtime', cache: 'static' };
      var fileJobs = PRECACHE_FILES.concat(versionedRuntime).map(function (file) {
        return fetchFresh(file.path)
          .then(async function (response) {
            if (!(await canKeepFile(file.kind, response))) {
              if (isTransientStatus(response.status)) holes.push(file.path);
              return null;
            }
            return (file.cache === 'pages' ? pages : statics).put(file.path, response);
          })
          .catch(function () {
            holes.push(file.path);
          });
      });

      return Promise.all(pageJobs.concat(fileJobs)).then(function () {
        if (requiredFailure) throw requiredFailure;
        var queue = [];
        var queued = {};
        function enqueue(paths) {
          paths.forEach(function (path) {
            if (!queued[path] && queue.length < MAX_PRECACHED_ASSETS) {
              queued[path] = true;
              queue.push(path);
            }
          });
        }
        texts.forEach(function (text) {
          enqueue(extractStaticUrls(text));
        });

        // Un fichier haché déjà gardé par une version précédente est repris tel quel, sans réseau.
        function keepAsset(path) {
          return deps.caches
            .match(path, { ignoreVary: true })
            .then(function (previous) {
              var source = previous ? Promise.resolve(previous) : fetchFresh(path);
              return source.then(function (response) {
                if (!isCacheableResponse('static', describeResponse(response))) {
                  if (isTransientStatus(response.status)) holes.push(path);
                  return null;
                }
                var isCss = /\.css$/i.test(path);
                var copy = isCss ? response.clone() : null;
                return statics.put(path, response).then(function () {
                  if (!isCss) return null;
                  return copy.text().then(function (css) {
                    enqueue(extractFontUrls(css));
                  });
                });
              });
            })
            .catch(function () {
              holes.push(path);
              return null;
            });
        }

        // Les feuilles de style d'abord : elles révèlent les polices, traitées dans la même file.
        var cssFirst = queue.filter(function (path) {
          return /\.css$/i.test(path);
        });
        return pool(cssFirst, ASSET_CONCURRENCY, keepAsset)
          .then(function () {
            var rest = queue.filter(function (path) {
              return cssFirst.indexOf(path) === -1;
            });
            return pool(rest, ASSET_CONCURRENCY, keepAsset);
          })
          .then(function () {
            // Des trous : l'installation échoue, le navigateur la retentera (l'ancienne version, s'il y en a une, reste en service).
            if (holes.length > 0) {
              throw new Error('précache incomplet : ' + holes.length + ' fichier(s) manquent, dont ' + holes.slice(0, 3).join(', '));
            }
            // Le noyau de l'Observatoire cosmique est totalement découplé du précache global :
            // aucune requête vers `/observatoire` ou `/cosmos/*` ne retarde ni ne fait échouer l'installation de Précepteur.
            return { holes: holes };
          });
      });
    });
  }

  /** Une panne qui passera d'elle-même (délai dépassé, trop de requêtes, serveur en difficulté), par opposition à un refus durable. */
  function isTransientStatus(status) {
    return status >= 500 || status === 408 || status === 425 || status === 429;
  }

  // ---------------------------------------------------------------- Observatoire cosmique (noyau vérifié par empreinte + ressources à la demande)

  function isCosmosTexturePath(path) {
    return typeof path === 'string' && COSMOS_HD_TEXTURE_PATH.test(path);
  }

  /** Extrait toutes les URL `/_next/static/...` (balises et flux Flight échappé) citées dans un HTML Cosmos. */
  function extractCosmosHtmlStaticUrls(htmlText) {
    var found = [];
    var seen = {};
    var pattern = /(?:\/_next\/)?(static\/(?:chunks|css|media)\/[A-Za-z0-9_\-.%~/()@\[\]]+?\.(?:js|css|woff2?|ttf|otf|wasm))/g;
    var match;
    while ((match = pattern.exec(htmlText)) !== null) {
      var url = '/_next/' + match[1];
      if (!seen[url]) {
        seen[url] = true;
        found.push(url);
      }
    }
    return found;
  }

  /** Empreinte SHA-256 hexadécimale minuscule d'un ArrayBuffer (navigateur SW et Node 22). */
  function sha256Hex(buffer, deps) {
    var subtle = (deps && deps.subtle) || (typeof crypto !== 'undefined' && crypto && crypto.subtle);
    if (!subtle || typeof subtle.digest !== 'function') {
      return Promise.reject(new Error('cosmos : crypto.subtle indisponible pour vérifier SHA-256'));
    }
    return Promise.resolve(subtle.digest('SHA-256', buffer)).then(function (hashBuffer) {
      var bytes = new Uint8Array(hashBuffer);
      var hex = '';
      for (var i = 0; i < bytes.length; i += 1) {
        hex += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
      }
      return hex;
    });
  }

  function decodeUtf8Strict(buffer) {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    }
    var bytes = new Uint8Array(buffer);
    var out = '';
    for (var i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
    return out;
  }

  function validateCosmosEntryDescriptor(entry, pathMode) {
    if (!entry || typeof entry !== 'object') return 'entry-invalid';
    if (typeof entry.path !== 'string' || entry.path.charAt(0) !== '/' || entry.path.indexOf('..') !== -1) return 'path-invalid';
    if (isCosmosTexturePath(entry.path)) return 'hd-texture-forbidden';
    if (pathMode === true && !COSMOS_KERNEL_PATH.test(entry.path)) return 'kernel-path-invalid';
    if (pathMode === 'pack' && !COSMOS_PACK_ENTRY_PATH.test(entry.path)) return 'pack-path-invalid';
    if (typeof entry.size !== 'number' || !isFinite(entry.size) || entry.size <= 0 || Math.floor(entry.size) !== entry.size) {
      return 'size-descriptor-invalid';
    }
    if (typeof entry.sha256 !== 'string' || !COSMOS_SHA256_RE.test(entry.sha256)) return 'sha256-descriptor-invalid';
    if (typeof entry.format !== 'string' || !COSMOS_ALLOWED_FORMATS[entry.format]) return 'format-descriptor-invalid';
    return null;
  }

  function validateCosmosPageSpecDescriptor(spec) {
    if (!spec || typeof spec !== 'object') return 'page-spec-invalid';
    if (typeof spec.path !== 'string' || spec.path.charAt(0) !== '/' || spec.path.indexOf('..') !== -1) return 'page-spec-path-invalid';
    if (spec.size !== undefined && (typeof spec.size !== 'number' || !isFinite(spec.size) || spec.size <= 0 || Math.floor(spec.size) !== spec.size)) {
      return 'page-spec-size-invalid';
    }
    if (spec.sha256 !== undefined && (typeof spec.sha256 !== 'string' || !COSMOS_SHA256_RE.test(spec.sha256))) {
      return 'page-spec-sha256-invalid';
    }
    if (spec.requiredScripts !== undefined && !Array.isArray(spec.requiredScripts)) {
      return 'page-spec-scripts-invalid';
    }
    return null;
  }

  /** Valide la structure, le buildId, le manifestFingerprint et l'absence de texture HD dans un manifeste dérivé. */
  function validateCosmosManifest(manifest, expectedVersion) {
    if (!manifest || typeof manifest !== 'object') return { ok: false, reason: 'manifest-invalid' };
    if (manifest.schemaVersion !== COSMOS_BUILD_MANIFEST_SCHEMA) return { ok: false, reason: 'schema-mismatch' };
    if (typeof manifest.buildId !== 'string' || manifest.buildId.length === 0) return { ok: false, reason: 'build-id-missing' };
    if (expectedVersion && expectedVersion !== 'dev' && manifest.buildId !== expectedVersion) {
      return { ok: false, reason: 'build-id-mismatch' };
    }
    if (manifest.manifestFingerprint !== undefined) {
      if (typeof manifest.manifestFingerprint !== 'string' || !COSMOS_SHA256_RE.test(manifest.manifestFingerprint)) {
        return { ok: false, reason: 'manifest-fingerprint-invalid' };
      }
    }
    if (!manifest.lessons || typeof manifest.lessons !== 'object') return { ok: false, reason: 'lessons-missing' };
    var lessonIds = Object.keys(manifest.lessons);
    if (lessonIds.length === 0) return { ok: false, reason: 'lessons-empty' };
    for (var i = 0; i < lessonIds.length; i += 1) {
      var lesson = manifest.lessons[lessonIds[i]];
      if (!lesson || !Array.isArray(lesson.requiredPages) || !Array.isArray(lesson.requiredAssets) || !Array.isArray(lesson.requiredKernel)) {
        return { ok: false, reason: 'lesson-invalid' };
      }
      if (lesson.requiredPageSpecs !== undefined) {
        if (!Array.isArray(lesson.requiredPageSpecs)) return { ok: false, reason: 'page-specs-invalid' };
        for (var p = 0; p < lesson.requiredPageSpecs.length; p += 1) {
          var pErr = validateCosmosPageSpecDescriptor(lesson.requiredPageSpecs[p]);
          if (pErr) return { ok: false, reason: pErr };
        }
      }
      for (var k = 0; k < lesson.requiredKernel.length; k += 1) {
        var kErr = validateCosmosEntryDescriptor(lesson.requiredKernel[k], true);
        if (kErr) return { ok: false, reason: kErr };
      }
      for (var a = 0; a < lesson.requiredAssets.length; a += 1) {
        var aErr = validateCosmosEntryDescriptor(lesson.requiredAssets[a], false);
        if (aErr) return { ok: false, reason: aErr };
      }
    }
    if (manifest.scientificEntries !== undefined) {
      if (!Array.isArray(manifest.scientificEntries)) return { ok: false, reason: 'scientific-entries-invalid' };
      for (var e = 0; e < manifest.scientificEntries.length; e += 1) {
        var scientific = manifest.scientificEntries[e];
        var scienceErr = validateCosmosEntryDescriptor(scientific);
        if (scienceErr) return { ok: false, reason: scienceErr };
        if (!COSMOS_SCIENTIFIC_PATH.test(scientific.path)) return { ok: false, reason: 'scientific-path-invalid' };
      }
    }
    if (manifest.packs !== undefined) {
      if (!manifest.packs || typeof manifest.packs !== 'object' || Array.isArray(manifest.packs)) {
        return { ok: false, reason: 'packs-invalid' };
      }
      var packIds = Object.keys(manifest.packs);
      for (var pi = 0; pi < packIds.length; pi += 1) {
        var packId = packIds[pi];
        if (!COSMOS_PACK_ID_RE.test(packId)) return { ok: false, reason: 'pack-id-invalid' };
        var pack = manifest.packs[packId];
        if (!pack || typeof pack !== 'object' || !Array.isArray(pack.requiredEntries) || pack.requiredEntries.length === 0) {
          return { ok: false, reason: 'pack-invalid' };
        }
        if (pack.fingerprint !== undefined && (typeof pack.fingerprint !== 'string' || !COSMOS_SHA256_RE.test(pack.fingerprint))) {
          return { ok: false, reason: 'pack-fingerprint-invalid' };
        }
        for (var pe = 0; pe < pack.requiredEntries.length; pe += 1) {
          var peErr = validateCosmosEntryDescriptor(pack.requiredEntries[pe], 'pack');
          if (peErr) return { ok: false, reason: peErr };
        }
      }
    }
    return { ok: true, reason: null };
  }

  /**
   * Vrai uniquement quand la réponse n'est pas compressée (`content-encoding` absent ou `identity`)
   * et que `Content-Length` diffère du nombre d'octets reçus (HTTP 200 tronqué).
   * Pour une réponse `gzip`/`br`, `arrayBuffer()` rend le corps décompressé tandis que `Content-Length`
   * porte la taille compressée : la vérification repose alors sur `entry.size` + `entry.sha256` + format.
   */
  function isUncompressedLengthMismatch(response, byteLength) {
    if (!response || !response.headers || typeof response.headers.get !== 'function') return false;
    var encoding = (response.headers.get('content-encoding') || '').trim().toLowerCase();
    if (encoding !== '' && encoding !== 'identity') return false;
    var declaredLen = response.headers.get('content-length');
    if (declaredLen === null || declaredLen === '') return false;
    var parsedLen = parseInt(declaredLen, 10);
    return isFinite(parsedLen) && byteLength !== parsedLen;
  }

  /**
   * Contrôle complet d'une page HTML requise (`/observatoire`) :
   * rejette `<!doctype html>` (15 octets), HTML vide, HTML sans scripts de démarrage, taille ou SHA-256
   * divergents, scripts requis manquants ou incompatibilité avec `requiredAssets`.
   */
  function verifyCosmosPageResponse(pageSpec, response, buffer, manifest, lessonId, deps) {
    var info = describeResponse(response);
    if (!isCacheableResponse('navigation', info)) {
      return Promise.resolve({ ok: false, reason: 'page-unusable-response' });
    }
    if (isUncompressedLengthMismatch(response, buffer.byteLength)) {
      return Promise.resolve({ ok: false, reason: 'page-truncated-response' });
    }
    if (buffer.byteLength === 0) {
      return Promise.resolve({ ok: false, reason: 'page-empty' });
    }
    var html;
    try {
      html = decodeUtf8Strict(buffer);
    } catch (error) {
      return Promise.resolve({ ok: false, reason: 'page-invalid-utf8' });
    }
    var lowerHtml = html.toLowerCase();
    if (lowerHtml.indexOf('<html') === -1 || lowerHtml.indexOf('</html>') === -1) {
      return Promise.resolve({ ok: false, reason: 'page-invalid-html' });
    }
    var htmlUrls = extractCosmosHtmlStaticUrls(html);
    var htmlScripts = htmlUrls.filter(function (u) {
      return /\.js$/i.test(u);
    });
    if (htmlScripts.length === 0) {
      return Promise.resolve({ ok: false, reason: 'page-missing-scripts' });
    }
    if (pageSpec && typeof pageSpec.size === 'number' && pageSpec.size > 0 && buffer.byteLength !== pageSpec.size) {
      return Promise.resolve({ ok: false, reason: 'page-size-mismatch' });
    }
    if (pageSpec && Array.isArray(pageSpec.requiredScripts) && pageSpec.requiredScripts.length > 0) {
      for (var s = 0; s < pageSpec.requiredScripts.length; s += 1) {
        if (htmlScripts.indexOf(pageSpec.requiredScripts[s]) === -1) {
          return Promise.resolve({ ok: false, reason: 'page-missing-required-script' });
        }
      }
    }
    var lesson = manifest && manifest.lessons && manifest.lessons[lessonId || COSMOS_DEFAULT_LESSON];
    if (lesson && Array.isArray(lesson.requiredAssets) && lesson.requiredAssets.length > 0) {
      var assetMap = {};
      for (var a = 0; a < lesson.requiredAssets.length; a += 1) {
        assetMap[lesson.requiredAssets[a].path] = true;
      }
      for (var h = 0; h < htmlUrls.length; h += 1) {
        if (!assetMap[htmlUrls[h]]) {
          return Promise.resolve({ ok: false, reason: 'page-manifest-mismatch' });
        }
      }
    }
    var checkHash =
      pageSpec && typeof pageSpec.sha256 === 'string' && COSMOS_SHA256_RE.test(pageSpec.sha256)
        ? sha256Hex(buffer, deps).then(function (digest) {
            return digest === pageSpec.sha256;
          })
        : Promise.resolve(true);

    return checkHash.then(function (hashOk) {
      if (!hashOk) return { ok: false, reason: 'page-hash-mismatch' };
      return {
        ok: true,
        reason: null,
        response: new Response(buffer, {
          status: 200,
          headers: {
            'Content-Type': info.contentType || 'text/html; charset=utf-8',
            'Content-Length': String(buffer.byteLength),
          },
        }),
      };
    });
  }

  /**
   * Contrôle taille exacte, empreinte SHA-256 et format d'une ressource du noyau avant écriture ou validation.
   * Retourne `{ ok: true, response }` (construite depuis les octets vérifiés) ou `{ ok: false, reason }`.
   */
  function verifyCosmosEntryBytes(entry, response, buffer, deps) {
    var info = describeResponse(response);
    var responseKind = entry.format === 'json' ? 'cosmos-manifest' : 'cosmos-kernel';
    if (!isCacheableResponse(responseKind, info)) {
      return Promise.resolve({ ok: false, reason: 'unusable-response' });
    }
    if (isUncompressedLengthMismatch(response, buffer.byteLength)) {
      return Promise.resolve({ ok: false, reason: 'truncated-response' });
    }
    if (buffer.byteLength !== entry.size) {
      return Promise.resolve({ ok: false, reason: 'size-mismatch' });
    }
    return sha256Hex(buffer, deps).then(function (digest) {
      if (digest !== entry.sha256) {
        return { ok: false, reason: 'hash-mismatch' };
      }
      if (entry.format === 'json') {
        var doc;
        try {
          doc = JSON.parse(decodeUtf8Strict(buffer));
        } catch (error) {
          return { ok: false, reason: 'invalid-json' };
        }
        if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
          return { ok: false, reason: 'invalid-json-object' };
        }
        if (entry.schemaVersion && doc.schemaVersion !== entry.schemaVersion) {
          return { ok: false, reason: 'schema-mismatch' };
        }
        if (entry.kind === 'ephemeris') {
          if (
            !doc.bodies ||
            typeof doc.bodies !== 'object' ||
            Object.keys(doc.bodies).length === 0 ||
            !doc.earthOrientation ||
            !Array.isArray(doc.earthOrientation.samples) ||
            doc.earthOrientation.samples.length === 0
          ) {
            return { ok: false, reason: 'invalid-ephemeris-format' };
          }
        } else if (entry.kind === 'manifest') {
          if (!Array.isArray(doc.entries)) {
            return { ok: false, reason: 'invalid-manifest-format' };
          }
        }
      } else if (entry.format === 'binary') {
        if (buffer.byteLength <= 0) return { ok: false, reason: 'empty-binary' };
      } else if (!COSMOS_ALLOWED_FORMATS[entry.format]) {
        return { ok: false, reason: 'unsupported-format' };
      }

      var contentType = info.contentType || (entry.format === 'json' ? 'application/json; charset=utf-8' : 'application/octet-stream');
      return {
        ok: true,
        reason: null,
        response: new Response(buffer, {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Content-Length': String(buffer.byteLength),
          },
        }),
      };
    });
  }

  function readCosmosCommitRecord(cache) {
    return cache.match(COSMOS_COMMIT_MARKER, { ignoreVary: true }).then(
      function (hit) {
        if (!hit) return null;
        return hit.json().then(
          function (doc) {
            return doc && doc.ok === true ? doc : null;
          },
          function () {
            return null;
          }
        );
      },
      function () {
        return null;
      }
    );
  }

  function hasCosmosCommitMarker(cache) {
    return readCosmosCommitRecord(cache).then(function (record) {
      return Boolean(record);
    });
  }

  /** Lit le pointeur atomique vers le cache noyau actif pour `version` sans créer de cache vide. */
  function readActiveCosmosPointer(deps, version) {
    if (!deps || !deps.caches || typeof deps.caches.keys !== 'function' || !version) return Promise.resolve(null);
    var metaName = cosmosCacheNames(version).meta;
    return deps.caches.keys().then(function (allNames) {
      if (allNames.indexOf(metaName) === -1) return null;
      return deps.caches.open(metaName).then(function (metaCache) {
        return metaCache.match(COSMOS_POINTER_MARKER, { ignoreVary: true }).then(function (hit) {
          if (!hit) return null;
          return hit.json().then(
            function (doc) {
              return doc && typeof doc.cacheName === 'string' && allNames.indexOf(doc.cacheName) !== -1 ? doc : null;
            },
            function () {
              return null;
            }
          );
        });
      });
    });
  }

  /** Nom du cache noyau Cosmos actif pour `version` (via pointeur atomique, ou repli legacy), ou null. */
  function resolveActiveCosmosKernelCacheName(deps, version) {
    if (!deps || !deps.caches || typeof deps.caches.keys !== 'function' || !version) return Promise.resolve(null);
    return readActiveCosmosPointer(deps, version).then(function (pointer) {
      if (pointer && pointer.cacheName) return pointer.cacheName;
      var legacyName = cosmosCacheNames(version).kernelPrefix;
      return deps.caches.keys().then(function (allNames) {
        if (allNames.indexOf(legacyName) !== -1) return legacyName;
        return null;
      });
    });
  }

  function lessonPageSpecsOf(lesson) {
    if (Array.isArray(lesson.requiredPageSpecs) && lesson.requiredPageSpecs.length > 0) {
      return lesson.requiredPageSpecs;
    }
    return (lesson.requiredPages || []).map(function (pagePath) {
      return { path: pagePath };
    });
  }

  // Les téléchargements peuvent se chevaucher. Seule la publication (écriture, pointeur et
  // nettoyage) est sérialisée. Un ancien téléchargement lent ne remplace pas un succès plus récent.
  var cosmosPublications = new WeakMap();

  function reserveCosmosPublication(cacheStorage, version) {
    var versions = cosmosPublications.get(cacheStorage);
    if (!versions) {
      versions = new Map();
      cosmosPublications.set(cacheStorage, versions);
    }
    var state = versions.get(version);
    if (!state) {
      state = { requested: 0, published: 0, pending: Promise.resolve() };
      versions.set(version, state);
    }
    var sequence = ++state.requested;
    return function publish(write) {
      var result = state.pending.then(function () {
        if (sequence < state.published) return { installed: false, skipped: 'superseded' };
        return write().then(function (installed) {
          if (!installed || installed.installed !== false) {
            state.published = sequence;
          }
          return installed;
        });
      });
      state.pending = result.catch(noop);
      return result;
    };
  }

  /**
   * Installe et vérifie de façon atomique le noyau hors ligne de l'Observatoire cosmique pour `version`,
   * dans un cache isolé par `(version, manifestFingerprint)`.
   * - Aucune texture HD n'est demandée.
   * - Page HTML (`/observatoire`), chunks statiques et fichiers scientifiques passent TOUS leur vérification
   *   complète (taille + SHA-256 + format/scripts) AVANT écriture.
   * - En cas de bascule entre deux artefacts de même `BUILD_ID` et d'empreintes différentes, le nouvel artefact
   *   est préparé dans son propre cache, puis le pointeur bascule atomiquement et l'ancien cache est purgé.
   * - En cas d'échec (503, HTML vide, 200 tronqué, SHA-256, QuotaExceededError), le cache partiel est supprimé
   *   et toute version / empreinte complète précédente reste 100 % intacte.
   */
  function installCosmosKernel(deps, version, lessonId, expectedFingerprint) {
    var publish = reserveCosmosPublication(deps.caches, version);
    var targetLesson = lessonId || COSMOS_DEFAULT_LESSON;

    function fetchFresh(path) {
      return deps.fetch(path, { cache: 'reload', credentials: 'same-origin' });
    }

    return fetchFresh(COSMOS_BUILD_MANIFEST_PATH).then(function (manifestResp) {
      var manifestInfo = describeResponse(manifestResp);
      if (manifestInfo.status === 404 || manifestInfo.status === 401) {
        throw new Error('cosmos : manifeste de build indisponible (' + manifestInfo.status + ')');
      }
      if (!isCacheableResponse('cosmos-manifest', manifestInfo)) {
        throw new Error('cosmos : manifeste de build inutilisable (' + manifestInfo.status + ')');
      }
      return manifestResp.arrayBuffer().then(function (manifestBuf) {
        if (isUncompressedLengthMismatch(manifestResp, manifestBuf.byteLength)) {
          throw new Error('cosmos : manifeste de build tronqué');
        }
        var manifest;
        try {
          manifest = JSON.parse(decodeUtf8Strict(manifestBuf));
        } catch (error) {
          throw new Error('cosmos : manifeste de build JSON invalide');
        }
        var validManifest = validateCosmosManifest(manifest, version);
        if (!validManifest.ok) {
          throw new Error('cosmos : manifeste de build invalide (' + validManifest.reason + ')');
        }
        if (expectedFingerprint && manifest.manifestFingerprint !== expectedFingerprint) {
          throw new Error('cosmos : empreinte du serveur différente de celle demandée (manifest-fingerprint-mismatch)');
        }
        var lesson = manifest.lessons[targetLesson];
        if (!lesson) {
          throw new Error('cosmos : leçon inconnue dans le manifeste (' + targetLesson + ')');
        }

        var targetNames = cosmosCacheNames(version, manifest.manifestFingerprint);
        var targetCacheName = targetNames.kernel;
        var pageSpecs = lessonPageSpecsOf(lesson);

        return readActiveCosmosPointer(deps, version).then(function (prevPointer) {
          var sameTargetCommitted = Boolean(prevPointer && prevPointer.cacheName === targetCacheName);
          var existingTargetCachePromise = sameTargetCommitted ? deps.caches.open(targetCacheName) : Promise.resolve(null);

          // Phase 1 : télécharger et vérifier toutes les entrées requises EN MÉMOIRE avant toute écriture de commit.
          var verifiedKernel = [];
          var verifiedAssets = [];
          var verifiedPages = [];

          return existingTargetCachePromise.then(function (existingTargetCache) {
            var kernelChecks = Promise.all(
              lesson.requiredKernel.map(function (entry) {
                if (isCosmosTexturePath(entry.path)) {
                  return Promise.reject(new Error('cosmos : texture HD interdite pendant l’installation du noyau (' + entry.path + ')'));
                }
                return fetchFresh(entry.path).then(function (resp) {
                  return resp.arrayBuffer().then(function (buf) {
                    return verifyCosmosEntryBytes(entry, resp, buf, deps).then(function (check) {
                      if (!check.ok) {
                        throw new Error('cosmos : échec de vérification pour ' + entry.path + ' (' + check.reason + ')');
                      }
                      verifiedKernel.push({ path: entry.path, response: check.response });
                    });
                  });
                });
              })
            );

            var pageChecks = Promise.all(
              pageSpecs.map(function (pageSpec) {
                var pagePath = pageSpec.path;
                var checkExisting = existingTargetCache
                  ? existingTargetCache.match(pagePath, { ignoreVary: true }).then(function (cached) {
                      if (!cached) return { ok: false };
                      return cached.arrayBuffer().then(function (buf) {
                        return verifyCosmosPageResponse(pageSpec, cached, buf, manifest, targetLesson, deps);
                      });
                    })
                  : Promise.resolve({ ok: false });

                return checkExisting.then(function (existingCheck) {
                  if (existingCheck.ok) {
                    verifiedPages.push({ path: pagePath, response: existingCheck.response });
                    return null;
                  }
                  // Jamais réutiliser une page invalide (`<!doctype html>`) : recharger depuis le serveur et vérifier AVANT cache.
                  return fetchFresh(pagePath).then(function (resp) {
                    return resp.arrayBuffer().then(function (buf) {
                      return verifyCosmosPageResponse(pageSpec, resp, buf, manifest, targetLesson, deps).then(function (check) {
                        if (!check.ok) {
                          throw new Error('cosmos : page requise invalide ' + pagePath + ' (' + check.reason + ')');
                        }
                        verifiedPages.push({ path: pagePath, response: check.response });
                      });
                    });
                  });
                });
              })
            );

            var assetChecks = Promise.all(
              lesson.requiredAssets.map(function (entry) {
                if (isCosmosTexturePath(entry.path)) {
                  return Promise.reject(new Error('cosmos : texture HD interdite dans requiredAssets (' + entry.path + ')'));
                }
                return deps.caches.match(entry.path, { ignoreVary: true }).then(function (cached) {
                  var tryCached = cached
                    ? cached.arrayBuffer().then(function (buf) {
                        return verifyCosmosEntryBytes(entry, cached, buf, deps);
                      })
                    : Promise.resolve({ ok: false });
                  return tryCached.then(function (cachedCheck) {
                    if (cachedCheck.ok) {
                      verifiedAssets.push({ path: entry.path, response: cachedCheck.response });
                      return null;
                    }
                    return fetchFresh(entry.path).then(function (resp) {
                      return resp.arrayBuffer().then(function (buf) {
                        return verifyCosmosEntryBytes(entry, resp, buf, deps).then(function (check) {
                          if (!check.ok) {
                            throw new Error('cosmos : dépendance invalide ' + entry.path + ' (' + check.reason + ')');
                          }
                          verifiedAssets.push({ path: entry.path, response: check.response });
                        });
                      });
                    });
                  });
                });
              })
            );

            function writeVerifiedKernel(targetAlreadyActive) {
              // Phase 2 : écriture atomique dans le cache propre à cette empreinte, puis bascule du pointeur et nettoyage de l'ancienne empreinte.
              return deps.caches.open(targetCacheName).then(function (kernelCache) {
                var manifestCopy = new Response(manifestBuf, {
                  status: 200,
                  headers: {
                    'Content-Type': 'application/json; charset=utf-8',
                    'Content-Length': String(manifestBuf.byteLength),
                  },
                });
                var commitPayload = JSON.stringify({
                  ok: true,
                  version: version,
                  buildId: manifest.buildId,
                  manifestFingerprint: manifest.manifestFingerprint || null,
                  datasetVersion: manifest.version,
                  lessonId: targetLesson,
                  kernelCount: lesson.requiredKernel.length,
                  assetCount: lesson.requiredAssets.length,
                  pageCount: pageSpecs.length,
                });
                var commitResponse = new Response(commitPayload, {
                  status: 200,
                  headers: { 'Content-Type': 'application/json; charset=utf-8' },
                });

                return Promise.all(
                  verifiedPages.map(function (item) {
                    return kernelCache.put(item.path, item.response);
                  })
                )
                  .then(function () {
                    return Promise.all(
                      verifiedAssets.map(function (item) {
                        return kernelCache.put(item.path, item.response);
                      })
                    );
                  })
                  .then(function () {
                    return Promise.all(
                      verifiedKernel.map(function (item) {
                        return kernelCache.put(item.path, item.response);
                      })
                    );
                  })
                  .then(function () {
                    return kernelCache.put(COSMOS_BUILD_MANIFEST_PATH, manifestCopy);
                  })
                  .then(function () {
                    return kernelCache.put(COSMOS_COMMIT_MARKER, commitResponse);
                  })
                  .then(function () {
                    return deps.caches.open(targetNames.meta).then(function (metaCache) {
                      var pointerPayload = JSON.stringify({
                        version: version,
                        buildId: manifest.buildId,
                        manifestFingerprint: manifest.manifestFingerprint || null,
                        datasetVersion: manifest.version,
                        lessonId: targetLesson,
                        cacheName: targetCacheName,
                      });
                      return metaCache.put(
                        COSMOS_POINTER_MARKER,
                        new Response(pointerPayload, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } })
                      ).then(function () {
                        return persistValidatedCosmosManifest(deps, version, manifestBuf);
                      });
                    });
                  })
                  .then(function () {
                    // Purge propre des anciens caches d'empreintes remplacées pour cette version (zéro mélange entre artefacts).
                    return deps.caches.keys().then(function (allNames) {
                      var superseded = allNames.filter(function (name) {
                        return isCosmosKernelCacheForVersion(name, version) && name !== targetCacheName;
                      });
                      return Promise.all(
                        superseded.map(function (name) {
                          return deps.caches.delete(name);
                        })
                      );
                    }).catch(noop);
                  })
                  .then(function () {
                    // Réassocie hors réseau les packs scientifiques déjà vérifiés (ex. `eclipses-j2` d'un build précédent)
                    // dont la taille, le SHA-256 et le schéma correspondent exactement au nouveau manifeste.
                    return adoptVerifiedPacksForManifest(deps, version, manifest, manifestBuf).catch(function () {
                      return [];
                    });
                  })
                  .then(function (adoptedPacks) {
                    return {
                      installed: true,
                      skipped: null,
                      lessonId: targetLesson,
                      version: version,
                      datasetVersion: manifest.version,
                      buildId: manifest.buildId,
                      manifestFingerprint: manifest.manifestFingerprint || null,
                      cacheName: targetCacheName,
                      adoptedPacks: adoptedPacks || [],
                    };
                  })
                  .catch(function (writeError) {
                    if (!targetAlreadyActive) {
                      return deps.caches.delete(targetCacheName).catch(noop).then(function () {
                        throw writeError;
                      });
                    }
                    throw writeError;
                  });
              });
            }

            return Promise.all([kernelChecks, pageChecks, assetChecks]).then(function () {
              return publish(function () {
                return readActiveCosmosPointer(deps, version).then(function (current) {
                  return writeVerifiedKernel(current && current.cacheName === targetCacheName);
                });
              });
            });
          });
        });
      });
    });
  }

  /** Vérifie intégralement un cache noyau Cosmos donné (commit, manifeste, HTML, assets émis et fichiers scientifiques). */
  function verifySingleCosmosKernelCache(deps, version, kernelCacheName, targetLesson) {
    if (!kernelCacheName) {
      return Promise.resolve({
        ok: false,
        manifest: null,
        commitRecord: null,
        missing: [COSMOS_BUILD_MANIFEST_PATH],
        invalid: [],
      });
    }
    return deps.caches.open(kernelCacheName).then(function (kernelCache) {
      return Promise.all([
        readCosmosCommitRecord(kernelCache),
        kernelCache.match(COSMOS_BUILD_MANIFEST_PATH, { ignoreVary: true }),
      ]).then(function (meta) {
        var commitRecord = meta[0];
        var manifestHit = meta[1];
        if (!commitRecord || !manifestHit) {
          return {
            ok: false,
            manifest: null,
            commitRecord: commitRecord,
            missing: [COSMOS_BUILD_MANIFEST_PATH],
            invalid: [],
          };
        }
        return manifestHit.arrayBuffer().then(function (manifestBuf) {
          var manifest;
          try {
            manifest = JSON.parse(decodeUtf8Strict(manifestBuf));
          } catch (error) {
            return { ok: false, manifest: null, commitRecord: commitRecord, missing: [], invalid: [COSMOS_BUILD_MANIFEST_PATH] };
          }
          var validManifest = validateCosmosManifest(manifest, version);
          var commitFpOk =
            !commitRecord.manifestFingerprint ||
            !manifest.manifestFingerprint ||
            commitRecord.manifestFingerprint === manifest.manifestFingerprint;
          if (!validManifest.ok || !manifest.lessons[targetLesson] || commitRecord.buildId !== manifest.buildId || !commitFpOk) {
            return { ok: false, manifest: manifest, commitRecord: commitRecord, missing: [], invalid: [COSMOS_BUILD_MANIFEST_PATH] };
          }

          var lesson = manifest.lessons[targetLesson];
          var pageSpecs = lessonPageSpecsOf(lesson);
          var missing = [];
          var invalid = [];

          var checkPages = Promise.all(
            pageSpecs.map(function (pageSpec) {
              return kernelCache.match(pageSpec.path, { ignoreVary: true }).then(function (hit) {
                if (!hit) {
                  missing.push(pageSpec.path);
                  return null;
                }
                return hit.arrayBuffer().then(function (buf) {
                  return verifyCosmosPageResponse(pageSpec, hit, buf, manifest, targetLesson, deps).then(function (check) {
                    if (!check.ok) invalid.push(pageSpec.path);
                  });
                });
              });
            })
          );

          var checkAssets = Promise.all(
            lesson.requiredAssets.map(function (entry) {
              return kernelCache.match(entry.path, { ignoreVary: true }).then(function (hit) {
                if (!hit) {
                  missing.push(entry.path);
                  return null;
                }
                return hit.arrayBuffer().then(function (buf) {
                  return verifyCosmosEntryBytes(entry, hit, buf, deps).then(function (check) {
                    if (!check.ok) invalid.push(entry.path);
                  });
                });
              });
            })
          );

          var checkKernel = Promise.all(
            lesson.requiredKernel.map(function (entry) {
              return kernelCache.match(entry.path, { ignoreVary: true }).then(function (hit) {
                if (!hit) {
                  missing.push(entry.path);
                  return null;
                }
                return hit.arrayBuffer().then(function (buf) {
                  return verifyCosmosEntryBytes(entry, hit, buf, deps).then(function (check) {
                    if (!check.ok) invalid.push(entry.path);
                  });
                });
              });
            })
          );

          return Promise.all([checkPages, checkAssets, checkKernel]).then(function () {
            return {
              ok: missing.length === 0 && invalid.length === 0,
              manifest: manifest,
              commitRecord: commitRecord,
              missing: missing,
              invalid: invalid,
            };
          });
        });
      });
    });
  }

  /**
   * Contrôle de disponibilité propre à une leçon de l'Observatoire cosmique (indépendant de `SHELL_PAGES`).
   * Vérifie le pointeur actif, le HTML `/observatoire` (taille, SHA-256, scripts requis), tous les chunks émis
   * et chaque fichier scientifique. En cas d'écart d'empreinte (`expectedManifestFingerprint`), renvoie de façon
   * univoque `ok: false, reason: 'manifest-fingerprint-mismatch', previousUsable, committedFingerprint, expectedFingerprint`.
   */
  function cosmosReadiness(deps, version, lessonId, expectedManifestFingerprint) {
    var targetLesson = lessonId || COSMOS_DEFAULT_LESSON;
    var cosmosNames = cosmosCacheNames(version);

    return deps.caches.keys().then(function (allCacheNames) {
      var hasOptional = allCacheNames.indexOf(cosmosNames.optional) !== -1;
      var optionalListPromise = hasOptional
        ? deps.caches.open(cosmosNames.optional).then(function (optionalCache) {
            return optionalCache.keys().then(function (keys) {
              return keys.map(function (req) {
                try {
                  var u = new URL(req.url);
                  return u.pathname + u.search;
                } catch (error) {
                  return req.url;
                }
              });
            });
          })
        : Promise.resolve([]);

      return Promise.all([resolveActiveCosmosKernelCacheName(deps, version), optionalListPromise]).then(function (resolved) {
        var kernelCacheName = resolved[0];
        var optionalCached = resolved[1];

        return verifySingleCosmosKernelCache(deps, version, kernelCacheName, targetLesson).then(function (check) {
          var manifest = check.manifest;
          var committedFp =
            (manifest && typeof manifest.manifestFingerprint === 'string' && manifest.manifestFingerprint) ||
            (check.commitRecord && typeof check.commitRecord.manifestFingerprint === 'string' && check.commitRecord.manifestFingerprint) ||
            null;
          var expectedFp = expectedManifestFingerprint || null;

          if (expectedFp && committedFp && committedFp !== expectedFp) {
            var invalidWithManifest = check.invalid.indexOf(COSMOS_BUILD_MANIFEST_PATH) === -1
              ? check.invalid.concat([COSMOS_BUILD_MANIFEST_PATH])
              : check.invalid;
            return {
              ok: false,
              reason: 'manifest-fingerprint-mismatch',
              previousUsable: Boolean(check.ok && committedFp),
              committedFingerprint: committedFp,
              expectedFingerprint: expectedFp,
              manifestFingerprint: committedFp,
              lessonId: targetLesson,
              version: version,
              datasetVersion: manifest && typeof manifest.version === 'string' ? manifest.version : null,
              buildId: manifest && typeof manifest.buildId === 'string' ? manifest.buildId : null,
              missing: check.missing.slice(0, 10),
              invalid: invalidWithManifest.slice(0, 10),
              optionalCached: optionalCached,
            };
          }

          return {
            ok: check.ok,
            reason: check.ok ? null : 'incomplete',
            previousUsable: false,
            committedFingerprint: committedFp,
            expectedFingerprint: expectedFp || committedFp,
            manifestFingerprint: committedFp,
            lessonId: targetLesson,
            version: version,
            datasetVersion: manifest && typeof manifest.version === 'string' ? manifest.version : null,
            buildId: manifest && typeof manifest.buildId === 'string' ? manifest.buildId : null,
            missing: check.missing.slice(0, 10),
            invalid: check.invalid.slice(0, 10),
            optionalCached: optionalCached,
          };
        });
      });
    });
  }

  /** Lit le pointeur atomique vers le cache d'un pack scientifique vérifié (ex. `eclipses-j2`) sans créer de cache vide. */
  function readCosmosPackPointer(deps, version, packId) {
    var safePack = sanitizeCosmosPackId(packId);
    if (!deps || !deps.caches || typeof deps.caches.keys !== 'function' || !version || !safePack) return Promise.resolve(null);
    var metaName = cosmosCacheNames(version).meta;
    return deps.caches.keys().then(function (allNames) {
      if (allNames.indexOf(metaName) === -1) return null;
      return deps.caches.open(metaName).then(function (metaCache) {
        return metaCache.match(COSMOS_PACK_POINTER_PREFIX + safePack, { ignoreVary: true }).then(function (hit) {
          if (!hit) return null;
          return hit.json().then(
            function (doc) {
              return doc && doc.version === version && doc.packId === safePack &&
                doc.cacheName === cosmosPackCacheName(version, safePack, doc.packFingerprint) &&
                allNames.indexOf(doc.cacheName) !== -1 ? doc : null;
            },
            function () {
              return null;
            }
          );
        });
      });
    });
  }

  /** Persiste le dernier `build-manifest.json` validé dans `precepteur-cosmos-meta-<version>` pour les contrôles hors ligne. */
  function persistValidatedCosmosManifest(deps, version, manifestBuf) {
    if (!deps || !deps.caches || !version || !manifestBuf) return Promise.resolve();
    var metaName = cosmosCacheNames(version).meta;
    return deps.caches.open(metaName).then(function (metaCache) {
      return metaCache.put(COSMOS_BUILD_MANIFEST_PATH, cosmosManifestResponse(manifestBuf));
    }).catch(noop);
  }

  function cosmosManifestResponse(buf) {
    return new Response(buf.slice(0), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': String(buf.byteLength),
      },
    });
  }

  function readCosmosManifestResponse(response, version) {
    if (!response || !isCacheableResponse('cosmos-manifest', describeResponse(response))) return Promise.resolve(null);
    return response.arrayBuffer().then(function (buf) {
      if (isUncompressedLengthMismatch(response, buf.byteLength)) return null;
      var manifest = JSON.parse(decodeUtf8Strict(buf));
      if (!validateCosmosManifest(manifest, version).ok) return null;
      return { manifest: manifest, manifestBuf: buf };
    }).catch(function () {
      return null;
    });
  }

  /** Lit un manifeste de build validé déjà en cache (noyau actif, méta ou cache de pack) sans jamais créer de cache vide. */
  function readCachedCosmosManifest(deps, version, preferredPackId) {
    if (!deps || !deps.caches || typeof deps.caches.keys !== 'function' || !version) return Promise.resolve(null);
    function readFromCache(cacheName) {
      if (!cacheName) return Promise.resolve(null);
      return deps.caches.open(cacheName).then(function (cache) {
        return cache.match(COSMOS_BUILD_MANIFEST_PATH, { ignoreVary: true }).then(function (hit) {
          return readCosmosManifestResponse(hit, version);
        });
      });
    }
    var metaName = cosmosCacheNames(version).meta;
    return Promise.all([resolveActiveCosmosKernelCacheName(deps, version), deps.caches.keys()]).then(function (init) {
      var allNames = init[1];
      var candidates = [init[0]];
      if (allNames.indexOf(metaName) !== -1) candidates.push(metaName);
      var preferred = preferredPackId ? readCosmosPackPointer(deps, version, preferredPackId) : Promise.resolve(null);
      return preferred.then(function (pointer) {
        if (pointer) candidates.push(pointer.cacheName);
        var packCaches = allNames.filter(function (name) {
          return isCosmosPackCacheForVersion(name, version, preferredPackId || undefined);
        });
        var ordered = Array.from(new Set(candidates.concat(packCaches)));
        function next(index) {
          if (index === ordered.length) return Promise.resolve(null);
          return readFromCache(ordered[index]).then(function (found) {
            return found || next(index + 1);
          });
        }
        return next(0);
      });
    });
  }

  function findKernelEntryInManifest(manifest, pathname) {
    if (!manifest || !manifest.lessons || typeof manifest.lessons !== 'object') return null;
    var lessonIds = Object.keys(manifest.lessons);
    for (var i = 0; i < lessonIds.length; i += 1) {
      var lesson = manifest.lessons[lessonIds[i]];
      if (!lesson || !Array.isArray(lesson.requiredKernel)) continue;
      for (var j = 0; j < lesson.requiredKernel.length; j += 1) {
        var entry = lesson.requiredKernel[j];
        if (entry && entry.path === pathname) return entry;
      }
    }
    return null;
  }

  /** Lit le cache source d'une migration et exige un marqueur complet cohérent avec son manifeste. */
  function readVerifiedCosmosPackSource(deps, cacheName, packId) {
    return deps.caches.open(cacheName).then(function (cache) {
      return readCosmosPackCommitRecord(cache).then(function (record) {
        if (!record || !record.version || !sanitizeCosmosPackId(record.packId) ||
            (packId && record.packId !== packId) ||
            cacheName !== cosmosPackCacheName(record.version, record.packId, record.packFingerprint)) {
          return null;
        }
        return verifySingleCosmosPackCache(deps, record.version, cacheName, record.packId).then(function (check) {
          return check.ok ? { cache: cache, pack: check.pack } : null;
        });
      });
    });
  }

  function sameCosmosEntry(source, target) {
    return source.path === target.path && source.id === target.id && source.kind === target.kind &&
      source.version === target.version && source.size === target.size && source.sha256 === target.sha256 &&
      source.format === target.format && source.schemaVersion === target.schemaVersion;
  }

  function sameCosmosPackEntries(source, target) {
    if (source.requiredEntries.length !== target.requiredEntries.length) return false;
    return target.requiredEntries.every(function (entry) {
      return source.requiredEntries.some(function (candidate) { return sameCosmosEntry(candidate, entry); });
    });
  }

  function readPriorCosmosPackSources(deps, packId, targetCacheName) {
    return deps.caches.keys().then(function (allNames) {
      return Promise.all(allNames.filter(function (name) {
        return name !== targetCacheName && name.indexOf(CACHE_PREFIX + 'cosmos-pack-') === 0;
      }).reverse().map(function (name) {
        return readVerifiedCosmosPackSource(deps, name, packId).catch(function () { return null; });
      }));
    }).then(function (sources) { return sources.filter(Boolean); });
  }

  function reuseVerifiedCosmosPackEntry(deps, sources, entry) {
    var source = sources.find(function (candidate) {
      return candidate.pack.requiredEntries.some(function (descriptor) { return sameCosmosEntry(descriptor, entry); });
    });
    if (!source) return Promise.resolve(null);
    return source.cache.match(entry.path, { ignoreVary: true }).then(function (response) {
      return readVerifiedCosmosEntry(deps, entry, response);
    });
  }

  /** Réassocie un pack complet et vérifié lorsque le nouveau manifeste décrit les mêmes données. */
  function adoptVerifiedPacksForManifest(deps, version, manifest, manifestBuf, onlyPackId) {
    var packIds = onlyPackId ? [onlyPackId] : Object.keys(manifest.packs || {});
    if (packIds.length === 0) return Promise.resolve([]);
    return deps.caches.keys().then(function (allNames) {
      var packCaches = allNames.filter(function (name) {
        return name.indexOf(CACHE_PREFIX + 'cosmos-pack-') === 0;
      });
      return Promise.all(packIds.map(function (packId) {
        var pack = manifest.packs[packId];
        var publish = reserveCosmosPackPublication(deps.caches, version, packId);
        return cosmosPackReadiness(deps, version, packId, undefined, manifest.manifestFingerprint).then(function (ready) {
          if (ready.ok) return null;
          function adoptFrom(index) {
            if (index >= packCaches.length) return Promise.resolve(null);
            var sourceName = packCaches[index];
            return readVerifiedCosmosPackSource(deps, sourceName, packId).then(function (source) {
              if (!source || !sameCosmosPackEntries(source.pack, pack)) return adoptFrom(index + 1);
              return Promise.all(pack.requiredEntries.map(function (entry) {
                return source.cache.match(entry.path, { ignoreVary: true }).then(function (hit) {
                  return readVerifiedCosmosEntry(deps, entry, hit);
                }).then(function (response) {
                  return { path: entry.path, response: response };
                });
              })).then(function (entries) {
                if (!entries.every(function (item) { return Boolean(item.response); })) return adoptFrom(index + 1);
                return publish(function () {
                  return writeVerifiedCosmosPack(deps, version, packId, manifest, manifestBuf, entries);
                }).then(function (installed) {
                  if (!installed.installed) return null;
                  var isRetired = sourceName !== installed.cacheName &&
                    !isCosmosPackCacheForVersion(sourceName, version) &&
                    !(deps.pendingVersions || []).some(function (pending) {
                      return isCosmosPackCacheForVersion(sourceName, pending);
                    });
                  return Promise.resolve(isRetired ? deps.caches.delete(sourceName).catch(noop) : null).then(function () {
                    return packId;
                  });
                });
              });
            });
          }
          return adoptFrom(0);
        });
      })).then(function (adopted) { return adopted.filter(Boolean); });
    });
  }

  function packFingerprintOf(manifest, pack) {
    if (pack && typeof pack.fingerprint === 'string' && COSMOS_SHA256_RE.test(pack.fingerprint)) {
      return pack.fingerprint;
    }
    return (manifest && typeof manifest.manifestFingerprint === 'string' && manifest.manifestFingerprint) || '';
  }

  function findPackEntryInManifest(manifest, pathname) {
    if (!manifest || !manifest.packs || typeof manifest.packs !== 'object') return null;
    var packIds = Object.keys(manifest.packs);
    for (var i = 0; i < packIds.length; i += 1) {
      var packId = packIds[i];
      var pack = manifest.packs[packId];
      if (!pack || !Array.isArray(pack.requiredEntries)) continue;
      for (var j = 0; j < pack.requiredEntries.length; j += 1) {
        var entry = pack.requiredEntries[j];
        if (entry && entry.path === pathname) {
          return {
            packId: packId,
            pack: pack,
            entry: entry,
            packFp: packFingerprintOf(manifest, pack),
          };
        }
      }
    }
    return null;
  }

  function requestQueryMatchesEntryVersion(url, entry, pack, manifest, version) {
    if (!url || !url.searchParams || !url.searchParams.has('v')) return true;
    var qv = url.searchParams.get('v');
    return (
      qv === entry.version ||
      qv === (pack && pack.datasetVersion) ||
      qv === (pack && pack.version) ||
      qv === (manifest && manifest.version) ||
      qv === version
    );
  }

  function reserveCosmosPackPublication(cacheStorage, version, packId) {
    return reserveCosmosPublication(cacheStorage, version + '\npack:' + sanitizeCosmosPackId(packId));
  }

  function commitCosmosPackCache(deps, version, packId, manifest, packCache, cacheName) {
    var pack = manifest.packs[packId];
    var record = {
      packId: packId,
      version: version,
      buildId: manifest.buildId,
      datasetVersion: pack.datasetVersion || manifest.version,
      packFingerprint: packFingerprintOf(manifest, pack) || null,
      manifestFingerprint: manifest.manifestFingerprint || null,
    };
    function jsonResponse(doc) {
      return new Response(JSON.stringify(doc), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
    }
    return packCache.put(
      COSMOS_PACK_COMMIT_MARKER,
      jsonResponse(Object.assign({}, record, { ok: true, entryCount: pack.requiredEntries.length }))
    ).then(function () {
      return deps.caches.open(cosmosCacheNames(version).meta).then(function (metaCache) {
        return metaCache.put(COSMOS_PACK_POINTER_PREFIX + packId, jsonResponse(Object.assign({}, record, { cacheName: cacheName })));
      });
    }).then(function () {
      return deps.caches.keys().then(function (allNames) {
        var superseded = allNames.filter(function (name) {
          return isCosmosPackCacheForVersion(name, version, packId) && name !== cacheName;
        });
        return Promise.all(superseded.map(function (name) { return deps.caches.delete(name); }));
      }).catch(noop);
    }).then(function () {
      return Object.assign({}, record, { installed: true, skipped: null, cacheName: cacheName });
    });
  }

  function writeVerifiedCosmosPack(deps, version, packId, manifest, manifestBuf, verifiedEntries) {
    var packFp = packFingerprintOf(manifest, manifest.packs[packId]);
    var targetCacheName = cosmosPackCacheName(version, packId, packFp);
    return readCosmosPackPointer(deps, version, packId).then(function (current) {
      var targetAlreadyActive = current && current.cacheName === targetCacheName;
      return deps.caches.open(targetCacheName).then(function (packCache) {
        return Promise.all(verifiedEntries.map(function (item) {
          return packCache.put(item.path, item.response);
        })).then(function () {
          return packCache.put(COSMOS_BUILD_MANIFEST_PATH, cosmosManifestResponse(manifestBuf));
        }).then(function () {
          return commitCosmosPackCache(deps, version, packId, manifest, packCache, targetCacheName);
        }).catch(function (writeError) {
          if (targetAlreadyActive) throw writeError;
          return deps.caches.delete(targetCacheName).catch(noop).then(function () { throw writeError; });
        });
      });
    });
  }

  /**
   * Installe et vérifie de façon atomique un pack scientifique optionnel (ex. `eclipses-j2`) dans un cache
   * isolé par `(version, packId, fingerprint)`.
   * - Totalement découplé du noyau `lunation-core` : un échec (503, 200 tronqué, SHA-256, format,
   *   QuotaExceededError) supprime uniquement le cache partiel du pack et laisse `lunation-core` ainsi que
   *   toute version précédente du pack 100 % intacts.
   * - Zéro texture HD autorisée.
   */
  function installCosmosPack(deps, version, packId, expectedFingerprint) {
    var safePackId = sanitizeCosmosPackId(packId);
    if (!safePackId) {
      return Promise.reject(new Error('cosmos : identifiant de pack invalide'));
    }
    var publish = reserveCosmosPackPublication(deps.caches, version, safePackId);

    function fetchFresh(path) {
      return deps.fetch(path, { cache: 'reload', credentials: 'same-origin' });
    }

    return fetchFresh(COSMOS_BUILD_MANIFEST_PATH).then(function (manifestResp) {
      var manifestInfo = describeResponse(manifestResp);
      if (manifestInfo.status === 404 || manifestInfo.status === 401) {
        throw new Error('cosmos : manifeste de build indisponible (' + manifestInfo.status + ')');
      }
      if (!isCacheableResponse('cosmos-manifest', manifestInfo)) {
        throw new Error('cosmos : manifeste de build inutilisable (' + manifestInfo.status + ')');
      }
      return manifestResp.arrayBuffer().then(function (manifestBuf) {
        if (isUncompressedLengthMismatch(manifestResp, manifestBuf.byteLength)) {
          throw new Error('cosmos : manifeste de build tronqué');
        }
        var manifest;
        try {
          manifest = JSON.parse(decodeUtf8Strict(manifestBuf));
        } catch (error) {
          throw new Error('cosmos : manifeste de build JSON invalide');
        }
        var validManifest = validateCosmosManifest(manifest, version);
        if (!validManifest.ok) {
          throw new Error('cosmos : manifeste de build invalide (' + validManifest.reason + ')');
        }
        if (expectedFingerprint && manifest.manifestFingerprint !== expectedFingerprint) {
          throw new Error('cosmos : empreinte du serveur différente de celle demandée (manifest-fingerprint-mismatch)');
        }
        var pack = manifest.packs && manifest.packs[safePackId];
        if (!pack || !Array.isArray(pack.requiredEntries) || pack.requiredEntries.length === 0) {
          throw new Error('cosmos : pack inconnu dans le manifeste (' + safePackId + ')');
        }

        var packFp = packFingerprintOf(manifest, pack);
        var targetCacheName = cosmosPackCacheName(version, safePackId, packFp);

        return readCosmosPackPointer(deps, version, safePackId).then(function (prevPointer) {
          var sameTargetCommitted = Boolean(prevPointer && prevPointer.cacheName === targetCacheName);
          var existingPackCachePromise = sameTargetCommitted ? deps.caches.open(targetCacheName) : Promise.resolve(null);
          var verifiedEntries = [];

          return Promise.all([
            existingPackCachePromise,
            readPriorCosmosPackSources(deps, safePackId, targetCacheName),
          ]).then(function (available) {
            var existingPackCache = available[0];
            var priorSources = available[1];
            var entryChecks = Promise.all(
              pack.requiredEntries.map(function (entry) {
                if (isCosmosTexturePath(entry.path)) {
                  return Promise.reject(new Error('cosmos : texture HD interdite dans le pack (' + entry.path + ')'));
                }
                var tryExisting = existingPackCache
                  ? existingPackCache.match(entry.path, { ignoreVary: true }).then(function (cached) {
                      if (!cached) return { ok: false };
                      return cached.arrayBuffer().then(function (buf) {
                        return verifyCosmosEntryBytes(entry, cached, buf, deps);
                      });
                    })
                  : Promise.resolve({ ok: false });

                return tryExisting.then(function (existingCheck) {
                  if (existingCheck.ok) {
                    verifiedEntries.push({ path: entry.path, response: existingCheck.response });
                    return null;
                  }
                  return reuseVerifiedCosmosPackEntry(deps, priorSources, entry).then(function (fromPriorPack) {
                    if (fromPriorPack) return fromPriorPack;
                    return fetchFresh(entry.path).then(function (resp) {
                      return resp.arrayBuffer().then(function (buf) {
                        return verifyCosmosEntryBytes(entry, resp, buf, deps);
                      }).then(function (check) {
                        if (!check.ok) {
                          throw new Error('cosmos : échec de vérification du pack pour ' + entry.path + ' (' + check.reason + ')');
                        }
                        return check.response;
                      });
                    });
                  }).then(function (response) {
                    verifiedEntries.push({ path: entry.path, response: response });
                  });
                });
              })
            );


            return entryChecks.then(function () {
              return publish(function () {
                return writeVerifiedCosmosPack(deps, version, safePackId, manifest, manifestBuf, verifiedEntries);
              });
            });
          });
        });
      });
    });
  }

  function readCosmosPackCommitRecord(cache) {
    return cache.match(COSMOS_PACK_COMMIT_MARKER, { ignoreVary: true }).then(
      function (hit) {
        if (!hit) return null;
        return hit.json().then(
          function (doc) {
            return doc && doc.ok === true ? doc : null;
          },
          function () {
            return null;
          }
        );
      },
      function () {
        return null;
      }
    );
  }

  /**
   * Vérifie intégralement un cache de pack scientifique (commit atomique + manifeste + taille + SHA-256 + JSON/schéma
   * sur chaque entrée). Lorsque `requireCommit` vaut `false` (auto-validation interne juste avant écriture du commit),
   * contrôle le manifeste et 100 % des entrées requises sans exiger que `COSMOS_PACK_COMMIT_MARKER` soit déjà posé.
   */
  function verifySingleCosmosPackCache(deps, version, packCacheName, packId, fallbackManifest, requireCommit) {
    var mustHaveCommit = requireCommit !== false;
    if (!packCacheName) {
      var fallbackPack = fallbackManifest && fallbackManifest.packs && fallbackManifest.packs[packId];
      var fallbackMissing =
        fallbackPack && Array.isArray(fallbackPack.requiredEntries)
          ? fallbackPack.requiredEntries.map(function (e) {
              return e.path;
            })
          : [];
      return Promise.resolve({
        ok: false,
        manifest: fallbackManifest || null,
        pack: fallbackPack || null,
        commitRecord: null,
        missing: fallbackMissing,
        invalid: [],
      });
    }
    return deps.caches.open(packCacheName).then(function (packCache) {
      return Promise.all([
        readCosmosPackCommitRecord(packCache),
        packCache.match(COSMOS_BUILD_MANIFEST_PATH, { ignoreVary: true }),
      ]).then(function (meta) {
        var commitRecord = meta[0];
        var manifestHit = meta[1];
        if (mustHaveCommit && !manifestHit) {
          var noManifestPack = fallbackManifest && fallbackManifest.packs && fallbackManifest.packs[packId];
          var noManifestMissing =
            noManifestPack && Array.isArray(noManifestPack.requiredEntries)
              ? noManifestPack.requiredEntries.map(function (e) {
                  return e.path;
                })
              : [COSMOS_BUILD_MANIFEST_PATH];
          return {
            ok: false,
            manifest: fallbackManifest || null,
            pack: noManifestPack || null,
            commitRecord: commitRecord,
            missing: noManifestMissing,
            invalid: [],
          };
        }
        var manifestPromise = manifestHit
          ? manifestHit.arrayBuffer().then(function (buf) {
              try {
                var parsed = JSON.parse(decodeUtf8Strict(buf));
                return validateCosmosManifest(parsed, version).ok ? parsed : null;
              } catch (error) {
                return null;
              }
            })
          : Promise.resolve(fallbackManifest || null);

        return manifestPromise.then(function (manifest) {
          var pack = manifest && manifest.packs && manifest.packs[packId];
          if (!manifest || !pack || !Array.isArray(pack.requiredEntries) || pack.requiredEntries.length === 0) {
            return {
              ok: false,
              manifest: manifest,
              pack: null,
              commitRecord: commitRecord,
              missing: [],
              invalid: [COSMOS_BUILD_MANIFEST_PATH],
            };
          }

          var expectedPackFp = packFingerprintOf(manifest, pack);
          var commitValid = true;
          var commitMissing = false;
          if (mustHaveCommit) {
            if (!commitRecord) {
              commitValid = false;
              commitMissing = true;
            } else {
              var commitManifestFpOk =
                (commitRecord.manifestFingerprint || null) === (manifest.manifestFingerprint || null);
              var commitPackFpOk =
                (commitRecord.packFingerprint || null) === (expectedPackFp || null);
              if (
                commitRecord.packId !== packId ||
                commitRecord.version !== version ||
                commitRecord.buildId !== manifest.buildId ||
                commitRecord.datasetVersion !== (pack.datasetVersion || manifest.version) ||
                commitRecord.entryCount !== pack.requiredEntries.length ||
                !commitManifestFpOk ||
                !commitPackFpOk
              ) {
                commitValid = false;
              }
            }
          }

          var missing = [];
          var invalid = [];
          return Promise.all(
            pack.requiredEntries.map(function (entry) {
              return packCache.match(entry.path, { ignoreVary: true }).then(function (hit) {
                if (!hit) {
                  missing.push(entry.path);
                  return null;
                }
                return hit.arrayBuffer().then(function (buf) {
                  return verifyCosmosEntryBytes(entry, hit, buf, deps).then(function (check) {
                    if (!check.ok) invalid.push(entry.path);
                  });
                });
              });
            })
          ).then(function () {
            if (!commitValid) {
              if (commitMissing) {
                if (missing.length === 0 && invalid.length === 0) {
                  missing.push(COSMOS_PACK_COMMIT_MARKER);
                }
              } else if (invalid.indexOf(COSMOS_PACK_COMMIT_MARKER) === -1) {
                invalid.push(COSMOS_PACK_COMMIT_MARKER);
              }
            }
            return {
              ok: commitValid && pack.requiredEntries.length > 0 && missing.length === 0 && invalid.length === 0,
              manifest: manifest,
              pack: pack,
              commitRecord: commitRecord,
              missing: missing,
              invalid: invalid,
            };
          });
        });
      });
    });
  }

  /**
   * Vérifie si un pack optionnel est prêt hors ligne :
   * - Pour un pack scientifique déclaré dans `manifest.packs` (ex. `eclipses-j2`), ou lorsque `requiredUrls`
   *   est omis : contrôle complet (taille + SHA-256 + format/schéma JSON + isolation version/empreinte).
   * - Pour un pack ad-hoc d'URLs optionnelles versionnées (ex. textures) absent de `manifest.packs` :
   *   vérifie la présence de chaque URL exacte dans le cache optionnel de cette version.
   */
  function cosmosPackReadiness(deps, version, packId, requiredUrls, expectedManifestFingerprint) {
    var safePackId = sanitizeCosmosPackId(packId);
    var urls = Array.isArray(requiredUrls) ? requiredUrls : [];
    var cosmosNames = cosmosCacheNames(version);

    return Promise.all([
      deps.caches.keys(),
      readCachedCosmosManifest(deps, version, safePackId),
      safePackId ? readCosmosPackPointer(deps, version, safePackId) : Promise.resolve(null),
    ]).then(function (resolved) {
      var allCacheNames = resolved[0];
      var cachedManifestRec = resolved[1];
      var pointer = resolved[2];
      var cachedManifest = cachedManifestRec ? cachedManifestRec.manifest : null;
      var declaredPack = safePackId && cachedManifest && cachedManifest.packs ? cachedManifest.packs[safePackId] : null;

      // Mode historique : pack ad-hoc d'URLs facultatives (ex. textures) non déclaré dans `manifest.packs`.
      if (!declaredPack && !pointer && urls.length > 0) {
        if (allCacheNames.indexOf(cosmosNames.optional) === -1) {
          return {
            ok: false,
            packId: String(packId || ''),
            version: version,
            missing: urls.slice(0, 10),
          };
        }
        return deps.caches.open(cosmosNames.optional).then(function (optionalCache) {
          var missing = [];
          return Promise.all(
            urls.map(function (url) {
              if (typeof url !== 'string' || url.charAt(0) !== '/' || url.indexOf('..') !== -1 ||
                  COSMOS_SCIENTIFIC_PATH.test(url.split(/[?#]/, 1)[0])) {
                missing.push(String(url));
                return null;
              }
              return optionalCache.match(url, { ignoreVary: true, ignoreSearch: false }).then(function (hit) {
                if (!hit) missing.push(url);
              });
            })
          ).then(function () {
            return {
              ok: urls.length > 0 && missing.length === 0,
              packId: String(packId || ''),
              version: version,
              missing: missing.slice(0, 10),
            };
          });
        });
      }

      var targetCacheName = pointer ? pointer.cacheName : null;
      if (!targetCacheName && declaredPack) {
        var expectedPackCache = cosmosPackCacheName(version, safePackId, packFingerprintOf(cachedManifest, declaredPack));
        if (allCacheNames.indexOf(expectedPackCache) !== -1) targetCacheName = expectedPackCache;
      }
      if (!targetCacheName && safePackId) {
        for (var i = 0; i < allCacheNames.length; i += 1) {
          if (isCosmosPackCacheForVersion(allCacheNames[i], version, safePackId)) {
            targetCacheName = allCacheNames[i];
            break;
          }
        }
      }

      return verifySingleCosmosPackCache(deps, version, targetCacheName, safePackId, cachedManifest, true).then(function (check) {
        var manifest = check.manifest || cachedManifest;
        var pack = check.pack || declaredPack;
        var committedManifestFp =
          (check.commitRecord && typeof check.commitRecord.manifestFingerprint === 'string' && check.commitRecord.manifestFingerprint) ||
          null;
        var committedPackFp =
          (check.commitRecord && typeof check.commitRecord.packFingerprint === 'string' && check.commitRecord.packFingerprint) ||
          (check.ok && pack ? packFingerprintOf(manifest, pack) || null : null);
        var expectedFp =
          expectedManifestFingerprint ||
          (cachedManifest && typeof cachedManifest.manifestFingerprint === 'string' && cachedManifest.manifestFingerprint) ||
          null;

        if (expectedFp && committedManifestFp && committedManifestFp !== expectedFp) {
          var invalidWithManifest =
            check.invalid.indexOf(COSMOS_BUILD_MANIFEST_PATH) === -1
              ? check.invalid.concat([COSMOS_BUILD_MANIFEST_PATH])
              : check.invalid;
          return {
            ok: false,
            packId: String(packId || ''),
            version: version,
            datasetVersion: (pack && pack.datasetVersion) || (manifest && manifest.version) || null,
            packFingerprint: committedPackFp,
            manifestFingerprint: committedManifestFp,
            expectedFingerprint: expectedFp,
            reason: 'manifest-fingerprint-mismatch',
            previousUsable: Boolean(check.ok && committedManifestFp),
            missing: check.missing.slice(0, 10),
            invalid: invalidWithManifest.slice(0, 10),
          };
        }

        return {
          ok: Boolean(check.ok),
          packId: String(packId || ''),
          version: version,
          datasetVersion: (pack && pack.datasetVersion) || (manifest && manifest.version) || null,
          packFingerprint: committedPackFp,
          manifestFingerprint: committedManifestFp,
          expectedFingerprint: expectedFp || committedManifestFp,
          reason: check.ok ? null : !pack && manifest ? 'pack-unknown' : 'incomplete',
          previousUsable: false,
          missing: check.missing.slice(0, 10),
          invalid: check.invalid.slice(0, 10),
        };
      });
    });
  }

  /**
   * Cache à la demande des ressources facultatives versionnées (textures, jeux secondaires) dans le cache
   * de la version courante (`ignoreSearch: false` pour ne jamais mélanger deux versions d'URL).
   * Un quota atteint ou une réponse tronquée ne corrompt jamais le noyau.
   */
  function cacheCosmosOptional(deps, optionalCache, request) {
    var hashes = new URL(request.url, deps.origin).searchParams.getAll('sha256');
    if (hashes.length > 1 || (hashes.length === 1 && !COSMOS_SHA256_RE.test(hashes[0]))) {
      return Promise.resolve(Response.error());
    }
    var expectedHash = hashes[0];

    function matchesHash(buffer) {
      return expectedHash
        ? sha256Hex(buffer, deps).then(function (actual) { return actual === expectedHash; })
        : Promise.resolve(true);
    }

    return optionalCache.match(request, { ignoreVary: true, ignoreSearch: false }).then(function (hit) {
      if (!hit || !expectedHash) return hit;
      return hit.clone().arrayBuffer().then(matchesHash).then(function (valid) {
        if (valid) return hit;
        return optionalCache.delete(request).catch(noop).then(function () { return null; });
      });
    }).then(function (hit) {
      if (hit) return hit;
      return deps
        .fetch(request)
        .then(function (response) {
          var info = describeResponse(response);
          if (!isCacheableResponse('cosmos-optional', info)) return expectedHash && response.ok ? Response.error() : response;
          return response.arrayBuffer().then(function (buf) {
            if (isUncompressedLengthMismatch(response, buf.byteLength)) {
              return Response.error();
            }
            return matchesHash(buf).then(function (valid) {
              if (!valid) return Response.error();
              var verified = new Response(buf, {
                status: 200,
                headers: {
                  'Content-Type': info.contentType || 'application/octet-stream',
                  'Content-Length': String(buf.byteLength),
                },
              });
              deps.waitUntil(optionalCache.put(request, verified.clone()).catch(noop));
              return verified;
            });
          });
        });
    }).catch(function () {
      return Response.error();
    });
  }

  /** Donne priorité à la copie dont l'intégrité a été établie par le manifeste de la leçon. */
  function serveStaticWithCosmosFallback(deps, version, staticCache, request) {
    return resolveActiveCosmosKernelCacheName(deps, version).then(function (kernelCacheName) {
      var verified = kernelCacheName
        ? deps.caches.match(request, { cacheName: kernelCacheName, ignoreVary: true })
        : Promise.resolve(null);
      return verified.then(function (hit) {
        return hit || cacheFirst(deps, staticCache, request, 'static');
      });
    });
  }

  /**
   * Sert et met en cache à la demande une entrée d'un pack scientifique déclaré (`manifest.packs`, ex. `eclipses-j2`),
   * vérifiée (taille + SHA-256 + format/schéma JSON) à la fois lors de la lecture en cache (éviction + re-téléchargement
   * si corrompue) et avant écriture dans le cache isolé par `(version, packId, fingerprint)`.
   * L'auto-commit, la mise à jour du pointeur et la purge des anciennes empreintes passent par `reserveCosmosPackPublication`
   * après vérification intégrale de toutes les entrées via `verifySingleCosmosPackCache(..., false)`.
   */
  function serveCosmosPackEntry(deps, version, request, url, manifestRec, packMatch) {
    var manifest = manifestRec.manifest;
    var manifestBuf = manifestRec.manifestBuf;
    var packId = packMatch.packId;
    var pack = packMatch.pack;
    var entry = packMatch.entry;
    var packFp = packMatch.packFp;

    if (!requestQueryMatchesEntryVersion(url, entry, pack, manifest, version)) {
      return Promise.resolve(Response.error());
    }

    var targetCacheName = cosmosPackCacheName(version, packId, packFp);
    function lookupVerifiedCache() {
      return deps.caches.match(entry.path, { cacheName: targetCacheName, ignoreVary: true }).then(function (hit) {
        return readVerifiedCosmosEntry(deps, entry, hit).then(function (verified) {
          if (!hit || verified) return verified;
          // Une copie corrompue retire aussi le marqueur du pack.
          return deps.caches.open(targetCacheName).then(function (packCache) {
            return Promise.all([packCache.delete(entry.path), packCache.delete(COSMOS_PACK_COMMIT_MARKER)]);
          }).catch(noop).then(function () { return null; });
        });
      });
    }
    return lookupVerifiedCache().then(function (hit) {
      if (hit) return hit;
      return adoptVerifiedPacksForManifest(deps, version, manifest, manifestBuf, packId).catch(noop).then(lookupVerifiedCache);
    }).then(function (verifiedHit) {
      if (verifiedHit) return verifiedHit;
      var publish = reserveCosmosPackPublication(deps.caches, version, packId);
      var verifiedResponse = readPriorCosmosPackSources(deps, packId, targetCacheName).then(function (sources) {
        return reuseVerifiedCosmosPackEntry(deps, sources, entry);
      }).then(function (fromPriorPack) {
        if (fromPriorPack) return fromPriorPack;
        return deps.fetch(request, { cache: 'reload' }).then(function (response) {
          return readVerifiedCosmosEntry(deps, entry, response);
        });
      });
      return verifiedResponse.then(function (verified) {
        if (!verified) return Response.error();
        var toStore = verified.clone();
        deps.waitUntil(publish(function () {
          return deps.caches.open(targetCacheName).then(function (packCache) {
            return packCache.put(entry.path, toStore).then(function () {
              return packCache.put(COSMOS_BUILD_MANIFEST_PATH, cosmosManifestResponse(manifestBuf));
            }).then(function () {
              return verifySingleCosmosPackCache(deps, version, targetCacheName, packId, manifest, false);
            }).then(function (fullCheck) {
              if (fullCheck.ok) return commitCosmosPackCache(deps, version, packId, manifest, packCache, targetCacheName);
              return packCache.delete(COSMOS_PACK_COMMIT_MARKER).catch(noop).then(function () {
                return { installed: false, skipped: 'incomplete' };
              });
            });
          });
        }).catch(noop));
        return verified;
      }).catch(function () { return Response.error(); });
    });
  }

  function readVerifiedCosmosEntry(deps, entry, response) {
    if (!response) return Promise.resolve(null);
    return response.arrayBuffer().then(function (buf) {
      return verifyCosmosEntryBytes(entry, response, buf, deps);
    }).then(function (check) {
      return check.ok ? check.response : null;
    }).catch(function () {
      return null;
    });
  }

  function resolveCosmosManifestForRead(deps, version) {
    return readCachedCosmosManifest(deps, version).then(function (cached) {
      if (cached) return cached;
      return deps.fetch(COSMOS_BUILD_MANIFEST_PATH, { cache: 'reload', credentials: 'same-origin' }).then(function (response) {
        return readCosmosManifestResponse(response, version);
      }).then(function (record) {
        if (!record) return null;
        return persistValidatedCosmosManifest(deps, version, record.manifestBuf).then(function () {
          return record;
        });
      }).catch(function () {
        return null;
      });
    });
  }

  /** Sert les données scientifiques uniquement après contrôle contre le manifeste du build actif. */
  function serveCosmosRequest(deps, version, request, kind) {
    var parsedUrl = new URL(request.url, deps.origin);
    var pathname = parsedUrl.pathname;
    var cosmosNames = cosmosCacheNames(version);
    var scientific = kind === 'cosmos-kernel' || COSMOS_SCIENTIFIC_PATH.test(pathname);
    if (scientific && request.headers && request.headers.get('range')) return Promise.resolve(Response.error());

    if (kind === 'cosmos-optional' && !scientific) {
      return deps.caches.open(cosmosNames.optional).then(function (cache) {
        return cacheCosmosOptional(deps, cache, request);
      });
    }

    return resolveCosmosManifestForRead(deps, version).then(function (manifestRec) {
      if (!manifestRec) return Response.error();
      if (kind === 'cosmos-manifest') return cosmosManifestResponse(manifestRec.manifestBuf);
      var manifest = manifestRec.manifest;
      var packMatch = findPackEntryInManifest(manifest, pathname);
      if (packMatch) return serveCosmosPackEntry(deps, version, request, parsedUrl, manifestRec, packMatch);

      var kernelEntry = findKernelEntryInManifest(manifest, pathname);
      var entry = kernelEntry || (manifest.scientificEntries || []).find(function (candidate) {
        return candidate.path === pathname;
      });
      if (!entry || !requestQueryMatchesEntryVersion(parsedUrl, entry, null, manifest, version)) return Response.error();
      var cacheName = kernelEntry
        ? resolveActiveCosmosKernelCacheName(deps, version)
        : Promise.resolve(cosmosNames.optional);
      return cacheName.then(function (name) {
        return name
          ? deps.caches.match(request, { cacheName: name, ignoreVary: true })
          : null;
      }).then(function (hit) {
        return readVerifiedCosmosEntry(deps, entry, hit);
      }).then(function (verifiedHit) {
        if (verifiedHit) return verifiedHit;
        return deps.fetch(request, { cache: 'reload' }).then(function (response) {
          return readVerifiedCosmosEntry(deps, entry, response);
        }).then(function (verified) {
          if (!verified) return Response.error();
          if (!kernelEntry) {
            var copy = verified.clone();
            deps.waitUntil(deps.caches.open(cosmosNames.optional).then(function (cache) {
              return cache.put(request, copy);
            }).catch(noop));
          }
          return verified;
        });
      });
    }).catch(function () {
      return Response.error();
    });
  }

  // ---------------------------------------------------------------- la coquille est-elle vraiment gardée ?

  /** Pages dont dépend l'ouverture hors ligne : la page « Pas de réseau », et l'accueil que l'application installée ouvre. */
  var SHELL_PAGES = ['/hors-ligne', '/'];

  /**
   * « Prêt » se vérifie : les pages de la coquille sont dans le cache de cette version, et les scripts, styles et polices qu'elles
   * citent aussi. Un cache vidé par le navigateur (stockage sous pression) ou un précache d'une version qui s'est mal terminée se
   * voient ici. Rend { ok, missing } (au plus 10 adresses manquantes dans le rapport).
   */
  function readiness(deps, version) {
    var names = cacheNames(version);
    return Promise.all([deps.caches.open(names.pages), deps.caches.open(names.static)]).then(function (opened) {
      var pages = opened[0];
      var statics = opened[1];
      var missing = [];
      return Promise.all(
        SHELL_PAGES.map(function (path) {
          return pages.match(path, { ignoreVary: true }).then(function (hit) {
            if (!hit) {
              // L'accueil est facultatif au précache (un refus durable est ignoré) : sans lui, il n'y a rien à vérifier.
              if (REQUIRED_PAGES.indexOf(path) !== -1) missing.push(path);
              return [];
            }
            return hit.text().then(extractStaticUrls);
          });
        })
      )
        .then(function (lists) {
          var wanted = [];
          lists.forEach(function (list) {
            list.forEach(function (path) {
              if (wanted.indexOf(path) === -1) wanted.push(path);
            });
          });
          return Promise.all(
            wanted.map(function (path) {
              return statics.match(path, { ignoreVary: true }).then(function (hit) {
                if (!hit) missing.push(path);
              });
            })
          );
        })
        .then(function () {
          return { ok: missing.length === 0, missing: missing.slice(0, 10) };
        });
    });
  }

  // ---------------------------------------------------------------- écouteurs (vrai service worker seulement)

  /** Pose les écouteurs sur la portée du worker (`self`, ou une fausse portée dans les tests). */
  function install(scope) {
    var version = versionFromUrl(scope.location.href);
    var names = cacheNames(version);
    var origin = scope.location.origin;
    var recent = {};
    var nativeAuthNavigations = new Set();

    function makeDeps(event) {
      return {
        caches: scope.caches,
        fetch: function (input, init) {
          return scope.fetch(input, init);
        },
        waitUntil: function (promise) {
          event.waitUntil(promise);
        },
        origin: origin,
        recent: recent,
        pendingVersions: pendingVersions(scope.registration, version),
      };
    }

    // Coupe-circuit : cette version ne sert plus à rien d'autre qu'à se retirer (procédure en tête de fichier).
    if (scope.__PRECEPTEUR_SW_KILL === true) {
      scope.addEventListener('install', function (event) {
        event.waitUntil(scope.skipWaiting());
      });
      scope.addEventListener('activate', function (event) {
        event.waitUntil(
          runKillSwitch({ caches: scope.caches, registration: scope.registration, clients: scope.clients }, version)
        );
      });
      return;
    }

    // Un clic peut fermer la notification avant le retour de la requête HTTP.
    // Ne garder en mémoire que le dernier essai et uniquement pour cette inscription.
    var lastTest;
    function announceTest(tag, shown, opened) {
      // Un clic peut précéder la fin de showNotification ou concerner un ancien essai.
      if (lastTest && lastTest.tag === tag && lastTest.opened) return;
      var result = { type: 'PUSH_TEST_RESULT', tag: tag, shown: shown, at: Date.now() };
      if (opened) result.opened = true;
      if (!opened || !lastTest || lastTest.tag === tag || result.at - lastTest.at >= 60000) lastTest = result;
      if (!scope.clients.matchAll) return;
      return scope.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (windows) {
        windows.forEach(function (client) { client.postMessage(result); });
      }).catch(noop);
    }

    // Le push ne transporte ni profil, ni réponse, ni URL à suivre. Réouvrir une surface protégée.
    scope.addEventListener('push', function (event) {
      var note;
      try { note = event.data && event.data.json(); } catch (_) { return; }
      if (!note || (note.role !== 'child' && note.role !== 'parent') ||
          typeof note.body !== 'string' || !note.body.trim() || note.body.length > 100 ||
          typeof note.tag !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(note.tag) ||
          note.tag.length !== (note.kind === 'test' ? 24 : 28)) return;
      var display = scope.registration.showNotification('Précepteur', {
        body: note.body, tag: note.tag, icon: '/icon-192.png', data: note.kind === 'test'
          ? { parent: note.role === 'parent', receipt: '', testAt: Date.now() }
          : { parent: note.role === 'parent', receipt: note.tag }
      });
      if (note.kind !== 'test') {
        event.waitUntil(display);
        return;
      }
      event.waitUntil(display.then(function () {
        return announceTest(note.tag, true);
      }, function () {
        return announceTest(note.tag, false);
      }));
    });
    scope.addEventListener('notificationclick', function (event) {
      var parent = event.notification.data && event.notification.data.parent === true;
      var testAt = event.notification.data && event.notification.data.testAt;
      if (Number.isFinite(testAt) && Math.abs(Date.now() - testAt) < 60000 &&
          /^[a-zA-Z0-9_-]{24}$/.test(event.notification.tag)) {
        event.waitUntil(Promise.resolve(announceTest(event.notification.tag, true, true)));
      }
      event.notification.close();
      var path = parent ? '/parents/rappels' : '/moi/rappels';
      var receipt = event.notification.data && event.notification.data.receipt;
      if (!parent && typeof receipt === 'string' && /^[a-zA-Z0-9_-]{28}$/.test(receipt)) path += '?avis=' + receipt;
      // N’écrase jamais le brouillon ouvert dans un autre onglet.
      event.waitUntil(scope.clients.openWindow(new URL(path, scope.location.origin).href));
    });

    // Pas de skipWaiting ici : la nouvelle version attend le lancement suivant (ou le clic d'un parent).
    scope.addEventListener('install', function (event) {
      event.waitUntil(precache(makeDeps(event), version));
    });

    scope.addEventListener('activate', function (event) {
      var activation = scope.caches
        .keys()
        .then(function (all) {
          return Promise.all(
            staleCaches(all, version, pendingVersions(scope.registration, version)).map(function (name) {
              if (name.indexOf(CACHE_PREFIX + 'cosmos-pack-') !== 0) return scope.caches.delete(name);
              // Le manifeste du prochain build peut arriver après l'activation. Le cache source
              // ne sera supprimé qu'après publication réussie d'une copie équivalente.
              return readVerifiedCosmosPackSource(makeDeps(event), name).then(function (source) {
                if (!source) return scope.caches.delete(name);
                return null;
              }).catch(noop);
            })
          );
        })
        .then(function () {
          return scope.clients.claim();
        });
      // La préparation de la leçon doit survivre à la fin de l'événement activate. Le message
      // adressé au worker actif crée un événement distinct dont waitUntil garde le travail en vie.
      event.waitUntil(activation.then(function () {
        var active = scope.registration.active;
        if (active && active.postMessage && (!scope.navigator || scope.navigator.onLine !== false)) {
          active.postMessage({ type: 'PREPARE_COSMOS_AFTER_ACTIVATION' });
        }
      }));
    });

    function notifyCosmosClients(result) {
      if (!result.installed) return;
      return scope.clients.matchAll({ type: 'window' }).then(function (clients) {
        clients.forEach(function (client) {
          client.postMessage({ type: 'COSMOS_OFFLINE_CHANGED', lessonId: result.lessonId });
        });
      }).catch(noop);
    }

    scope.addEventListener('message', function (event) {
      var data = event.data;
      if (!data) return;
      if (data.type === 'CHECK_PUSH_TEST' && event.source && event.source.type === 'window') {
        if (lastTest && lastTest.tag === data.tag && Date.now() - lastTest.at < 60000) {
          event.source.postMessage(lastTest);
        }
        return;
      }
      if (data.type === 'PREPARE_COSMOS_AFTER_ACTIVATION' && event.source && event.source.scriptURL === scope.location.href) {
        event.waitUntil(installCosmosKernel(makeDeps(event), version, COSMOS_DEFAULT_LESSON).then(notifyCosmosClients, noop));
        return;
      }
      // An installed worker can serve its own scientific manifest to a page of
      // the same build while an older worker still controls other open tabs.
      if (data.type === 'READ_COSMOS_TERRAIN' && event.source && event.source.type === 'window') {
        var terrainPort = event.ports && event.ports[0];
        if (!terrainPort) return;
        if (data.version !== version || typeof data.path !== 'string' || !/^\/cosmos\/models\/[a-z0-9-]+\.bin$/.test(data.path)) {
          terrainPort.postMessage(null);
          return;
        }
        var terrainRequest = new Request(origin + data.path);
        event.waitUntil(serveCosmosRequest(makeDeps(event), version, terrainRequest, 'cosmos-optional')
          .then(function (response) { return response.ok ? response.arrayBuffer() : null; })
          .then(function (bytes) { terrainPort.postMessage(bytes, bytes ? [bytes] : []); })
          .catch(function () { terrainPort.postMessage(null); }));
        return;
      }
      if (data.type === 'SKIP_WAITING') {
        scope.skipWaiting();
      } else if ((data.type === 'CHECK_READY' || data.type === 'REPAIR') && event.source && event.source.type === 'window') {
        // Une page de l'application demande si la coquille est bien gardée (et, pour REPAIR, la complète si besoin). Réponse par le port.
        var port = event.ports && event.ports[0];
        if (!port) return;
        var deps = makeDeps(event);
        var check = function () {
          return readiness(deps, version);
        };
        var work = data.type === 'REPAIR' ? precache(deps, version).then(check, check) : check();
        event.waitUntil(
          work
            .then(function (report) {
              port.postMessage(report);
            })
            .catch(function () {
              port.postMessage({ ok: false, missing: [] });
            })
        );
      } else if (
        (data.type === 'CHECK_COSMOS_READY' || data.type === 'REPAIR_COSMOS' || data.type === 'INSTALL_COSMOS_KERNEL') &&
        event.source &&
        event.source.type === 'window'
      ) {
        var cosmosPort = event.ports && event.ports[0];
        if (!cosmosPort) return;
        var cosmosDeps = makeDeps(event);
        var lessonId = typeof data.lessonId === 'string' && data.lessonId ? data.lessonId : COSMOS_DEFAULT_LESSON;
        var expectedFp = typeof data.expectedManifestFingerprint === 'string' && data.expectedManifestFingerprint ? data.expectedManifestFingerprint : undefined;
        var checkCosmos = function () {
          return cosmosReadiness(cosmosDeps, version, lessonId, expectedFp);
        };
        var cosmosWork =
          data.type === 'REPAIR_COSMOS' || data.type === 'INSTALL_COSMOS_KERNEL'
            ? installCosmosKernel(cosmosDeps, version, lessonId, expectedFp).then(
                function (installed) {
                  var checkFp = expectedFp || (installed && installed.manifestFingerprint) || undefined;
                  return Promise.resolve(notifyCosmosClients(installed)).then(function () {
                    return cosmosReadiness(cosmosDeps, version, lessonId, checkFp);
                  });
                },
                function (err) {
                  return cosmosReadiness(cosmosDeps, version, lessonId, expectedFp).then(function (report) {
                    var usablePrev = Boolean(report.ok || report.previousUsable);
                    report.ok = false;
                    report.previousUsable = usablePrev;
                    report.reason = report.reason && report.reason !== 'incomplete' ? report.reason : 'repair-failed';
                    report.error = err && err.message ? err.message : 'repair-failed';
                    return report;
                  });
                }
              )
            : checkCosmos();
        event.waitUntil(
          cosmosWork
            .then(function (report) {
              cosmosPort.postMessage(report);
            })
            .catch(function () {
              cosmosPort.postMessage({
                ok: false,
                reason: 'error',
                previousUsable: false,
                committedFingerprint: null,
                expectedFingerprint: expectedFp || null,
                lessonId: lessonId,
                version: version,
                datasetVersion: null,
                buildId: null,
                manifestFingerprint: null,
                missing: [],
                invalid: [],
                optionalCached: [],
              });
            })
        );
      } else if (
        (data.type === 'CHECK_COSMOS_PACK' || data.type === 'INSTALL_COSMOS_PACK') &&
        event.source &&
        event.source.type === 'window'
      ) {
        var packPort = event.ports && event.ports[0];
        if (!packPort) return;
        var packDeps = makeDeps(event);
        var packExpectedFp =
          typeof data.expectedManifestFingerprint === 'string' && data.expectedManifestFingerprint
            ? data.expectedManifestFingerprint
            : undefined;
        var packWork =
          data.type === 'INSTALL_COSMOS_PACK'
            ? installCosmosPack(packDeps, version, data.packId, packExpectedFp).then(
                function (installed) {
                  var checkPackFp = packExpectedFp || (installed && installed.manifestFingerprint) || undefined;
                  var notifyPack =
                    installed && installed.installed
                      ? scope.clients
                          .matchAll({ type: 'window' })
                          .then(function (clients) {
                            clients.forEach(function (client) {
                              client.postMessage({ type: 'COSMOS_PACK_CHANGED', packId: installed.packId });
                            });
                          })
                          .catch(noop)
                      : Promise.resolve();
                  return Promise.resolve(notifyPack).then(function () {
                    return cosmosPackReadiness(packDeps, version, data.packId, undefined, checkPackFp);
                  });
                },
                function (err) {
                  return cosmosPackReadiness(packDeps, version, data.packId, undefined, packExpectedFp).then(function (report) {
                    var usablePrev = Boolean(report.ok || report.previousUsable);
                    report.ok = false;
                    report.previousUsable = usablePrev;
                    report.reason = report.reason && report.reason !== 'incomplete' ? report.reason : 'pack-install-failed';
                    report.error = err && err.message ? err.message : 'pack-install-failed';
                    return report;
                  });
                }
              )
            : cosmosPackReadiness(packDeps, version, data.packId, data.requiredUrls, packExpectedFp);
        event.waitUntil(
          packWork
            .then(function (report) {
              packPort.postMessage(report);
            })
            .catch(function () {
              packPort.postMessage({ ok: false, packId: String(data.packId || ''), version: version, missing: [] });
            })
        );
      } else if (data.type === 'CACHE_PAGE' && event.source && event.source.type === 'window') {
        // Une page de l'application vient de s'afficher : on la relit à part (la navigation n'a pas été touchée).
        event.waitUntil(
          scope.caches.open(names.pages).then(function (cache) {
            return refreshPage(makeDeps(event), cache, data.url);
          })
        );
      }
    });

    scope.addEventListener('fetch', function (event) {
      var request = event.request;
      var decision = classifyRequest(request, origin);
      if (decision.kind === 'atelier-runtime' && new URL(request.url).search !== '?v=' + encodeURIComponent(version)) return;
      var action = interceptionFor(decision.kind, scope.navigator.onLine);
      // Les données de navigation de Next, /api et les écritures restent au navigateur.
      if (action === 'none') return;

      var deps = makeDeps(event);
      if (decision.kind === 'cosmos-manifest' || decision.kind === 'cosmos-kernel' || decision.kind === 'cosmos-optional') {
        event.respondWith(serveCosmosRequest(deps, version, request, decision.kind));
        return;
      }
      if (action === 'cache-first' || action === 'network-first') {
        var strategy = action === 'cache-first' ? cacheFirst : networkFirst;
        // Les voix ont leur cache, sans version du worker ; tout le reste suit la version.
        var cacheName = decision.kind === 'audio' ? names.audio : names.static;
        // La liste des voix vient d'être lue sur le serveur : on retire du cache celles qui n'y figurent plus.
        if (decision.kind === 'audio-manifest') {
          deps.fresh = function (response) {
            deps.waitUntil(pruneAudio(deps, response));
          };
        }
        event.respondWith(
          scope.caches.open(cacheName).then(function (cache) {
            // Un MP3 public demandé par morceaux (balise audio) : servi en 206 depuis la copie entière.
            if (decision.range) return cacheFirstRange(deps, cache, request, decision.kind, decision.range);
            // Les chunks `/_next/static/*` peuvent venir soit de la coquille, soit du cache noyau Cosmos isolé par empreinte.
            if (decision.kind === 'static') return serveStaticWithCosmosFallback(deps, version, cache, request);
            return strategy(deps, cache, request, decision.kind);
          })
        );
        return;
      }
      function fromOfflinePages() {
        return scope.caches.open(names.pages).then(function (cache) {
          if (decision.kind === 'private-navigation') return offlinePrivatePage(deps, cache, request);
          return decision.kind === 'manifest' ? offlineManifest(cache, request) : offlineNavigation(deps, cache, request, version);
        });
      }
      // Une interface réseau active ne garantit pas que le serveur est joignable.
      // Seul un échec du transport ouvre la copie. Toute réponse HTTP vient du serveur.
      if (action === 'navigation-network-first') {
        var navigationKey = (event.resultingClientId || event.clientId || '') + '\n' + request.url;
        if (nativeAuthNavigations.delete(navigationKey)) return;
        // Même annoncé hors ligne, un téléphone peut joindre le serveur. Une sonde HEAD
        // préalable doublerait la requête sans garantir que cette page précise répond.
        var pending;
        if (scope.navigator.onLine === false) {
          var controller = new AbortController();
          var deadline = setTimeout(function () { controller.abort(); }, 6000);
          pending = scope.fetch(request, { cache: 'no-store', signal: controller.signal }).finally(function () { clearTimeout(deadline); });
        } else if (decision.kind === 'private-navigation') {
          pending = scope.fetch(request, { cache: 'no-store' });
        } else {
          pending = scope.fetch(request);
        }
        event.respondWith(pending.then(function (response) {
          if (response.status === 401 && response.headers.has('www-authenticate')) {
            // Une requête du worker ne peut pas présenter l'invite Basic du document.
            // Le navigateur reprend cette seule navigation à l'adresse exacte, onglet et paramètres compris.
            nativeAuthNavigations.add(navigationKey);
            setTimeout(function () { nativeAuthNavigations.delete(navigationKey); }, 30_000);
            return Response.redirect(request.url, 307);
          }
          return response;
        }, fromOfflinePages));
      } else {
        event.respondWith(fromOfflinePages());
      }
    });
  }

  var api = {
    CACHE_PREFIX: CACHE_PREFIX,
    OFFLINE_PATH: OFFLINE_PATH,
    PRECACHE_PAGES: PRECACHE_PAGES,
    STATIC_PAGES: STATIC_PAGES,
    COSMOS_LESSON_PAGES: COSMOS_LESSON_PAGES,
    DYNAMIC_FAMILIES: DYNAMIC_FAMILIES,
    TEMPLATE_ID: TEMPLATE_ID,
    dynamicTemplate: dynamicTemplate,
    pageFromTemplate: pageFromTemplate,
    versionFromUrl: versionFromUrl,
    cacheNames: cacheNames,
    cosmosCacheNames: cosmosCacheNames,
    cosmosPackCacheName: cosmosPackCacheName,
    isCosmosPackCacheForVersion: isCosmosPackCacheForVersion,
    COSMOS_BUILD_MANIFEST_PATH: COSMOS_BUILD_MANIFEST_PATH,
    COSMOS_DEFAULT_LESSON: COSMOS_DEFAULT_LESSON,
    COSMOS_COMMIT_MARKER: COSMOS_COMMIT_MARKER,
    COSMOS_POINTER_MARKER: COSMOS_POINTER_MARKER,
    COSMOS_PACK_COMMIT_MARKER: COSMOS_PACK_COMMIT_MARKER,
    COSMOS_PACK_POINTER_PREFIX: COSMOS_PACK_POINTER_PREFIX,
    isCosmosTexturePath: isCosmosTexturePath,
    extractCosmosHtmlStaticUrls: extractCosmosHtmlStaticUrls,
    isUncompressedLengthMismatch: isUncompressedLengthMismatch,
    sha256Hex: sha256Hex,
    validateCosmosManifest: validateCosmosManifest,
    verifyCosmosPageResponse: verifyCosmosPageResponse,
    verifyCosmosEntryBytes: verifyCosmosEntryBytes,
    readActiveCosmosPointer: readActiveCosmosPointer,
    readCosmosPackPointer: readCosmosPackPointer,
    readCosmosPackCommitRecord: readCosmosPackCommitRecord,
    verifySingleCosmosPackCache: verifySingleCosmosPackCache,
    resolveActiveCosmosKernelCacheName: resolveActiveCosmosKernelCacheName,
    installCosmosKernel: installCosmosKernel,
    installCosmosPack: installCosmosPack,
    cosmosReadiness: cosmosReadiness,
    cosmosPackReadiness: cosmosPackReadiness,
    cacheCosmosOptional: cacheCosmosOptional,
    serveStaticWithCosmosFallback: serveStaticWithCosmosFallback,
    serveCosmosRequest: serveCosmosRequest,
    AUDIO_CACHE: AUDIO_CACHE,
    AUDIO_MANIFEST_PATH: AUDIO_MANIFEST_PATH,
    audioFilesOf: audioFilesOf,
    pruneAudio: pruneAudio,
    staleCaches: staleCaches,
    pendingVersions: pendingVersions,
    isTransientStatus: isTransientStatus,
    readiness: readiness,
    SHELL_PAGES: SHELL_PAGES,
    killMarkerName: killMarkerName,
    classifyRequest: classifyRequest,
    interceptionFor: interceptionFor,
    describeResponse: describeResponse,
    isCacheableResponse: isCacheableResponse,
    offlineLocation: offlineLocation,
    extractStaticUrls: extractStaticUrls,
    extractFontUrls: extractFontUrls,
    trimPlan: trimPlan,
    cacheFirst: cacheFirst,
    cacheFirstRange: cacheFirstRange,
    parseByteRange: parseByteRange,
    CAP_SOUNDS: CAP_SOUNDS,
    networkFirst: networkFirst,
    PRECACHE_FILES: PRECACHE_FILES,
    offlineNavigation: offlineNavigation,
    offlinePrivatePage: offlinePrivatePage,
    offlineManifest: offlineManifest,
    offlineFallbackResponse: offlineFallbackResponse,
    parsePagePath: parsePagePath,
    refreshPage: refreshPage,
    runKillSwitch: runKillSwitch,
    precache: precache,
    install: install,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  if (typeof ServiceWorkerGlobalScope !== 'undefined' && self instanceof ServiceWorkerGlobalScope) {
    install(self);
  }
})();
