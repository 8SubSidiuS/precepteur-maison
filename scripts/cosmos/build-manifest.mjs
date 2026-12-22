#!/usr/bin/env node
/**
 * Génère le manifeste dérivé de build de l'Observatoire cosmique (`public/cosmos/build-manifest.json`)
 * APRÈS `next build`.
 *
 * Contenu :
 * - `buildId` : identifiant exact lu dans `.next/BUILD_ID` (identique à `NEXT_PUBLIC_SW_VERSION`)
 * - `manifestFingerprint` : empreinte SHA-256 déterministe de l'ensemble des entrées requises
 *   (HTML rendu + assets émis + noyau scientifique : distingue deux artefacts construits sur
 *   des plateformes ou builds différents même à `BUILD_ID` identique)
 * - `version` : version du jeu de données scientifique (ou `buildId` si absent)
 * - `lessons['lunation-core']` :
 *   - `requiredPages` : `['/observatoire']`
 *   - `requiredPageSpecs` : métadonnées d'intégrité du HTML pré-rendu (`.next/server/app/observatoire.html`)
 *     avec `path`, `size`, `sha256`, `format: 'html'`, `buildId` et `requiredScripts`
 *   - `requiredAssets` : TOUTES les dépendances `/_next/static/...` réellement émises et citées dans
 *     le HTML rendu `.next/server/app/observatoire.html` (layouts, chunks JS, pages d'erreur/not-found,
 *     feuilles CSS et polices citées), avec `size`, `sha256`, `format`
 *   - `requiredKernel` : petits fichiers scientifiques requis pour la lunaison (`public/cosmos/manifest.json`
 *     et les éphémérides marquées `requiredForCoreLunation: true` sous `public/cosmos/ephemeris/`),
 *     avec `size`, `sha256`, `format`, `schemaVersion` et `version`
 *
 * GARANTIES :
 * - Ce fichier est explicitement EXCLU des entrées de `buildVersion()` dans `next.config.ts`
 *   pour éviter toute circularité avec `BUILD_ID`.
 * - Échoue bruyamment (code de sortie non nul) si le HTML pré-rendu de `/observatoire` est introuvable
 *   ou si un seul script/style cité dans ce HTML manque dans `requiredAssets`.
 * - Aucune texture HD (`.webp`, `.png`, `.jpg`, `.ktx2`, `/cosmos/textures/`) n'est jamais
 *   incluse dans le noyau requis.
 * - Sortie strictement déterministe (aucun horodatage, listes triées).
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const COSMOS_BUILD_MANIFEST_REL = 'public/cosmos/build-manifest.json';
export const COSMOS_BUILD_MANIFEST_URL = '/cosmos/build-manifest.json';
export const COSMOS_BUILD_MANIFEST_SCHEMA = 'cosmos-build-manifest/1.0';
export const OBSERVATOIRE_ROUTE = '/observatoire';

const HD_TEXTURE_RE = /(?:^|\/)textures\/|\.(?:webp|png|jpe?g|avif|ktx2)$/i;
const SAFE_STATIC_PATH_RE = /^\/_next\/static\/[A-Za-z0-9_.\-%~/()@\[\]]+$/;
const SAFE_COSMOS_KERNEL_PATH_RE = /^\/cosmos\/(?:manifest\.json|ephemeris\/[A-Za-z0-9._-]+\.(?:json|bin))$/;
const SAFE_COSMOS_PACK_ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const SAFE_COSMOS_SCIENTIFIC_PATH_RE = /^\/cosmos\/(?:ephemeris|datasets|stars|models)\/[A-Za-z0-9._/-]+\.(?:json|bin)$/;
const SAFE_COSMOS_PACK_PATH_RE = /^\/cosmos\/(?:ephemeris|datasets|stars|models)\/[A-Za-z0-9._-]+\.(?:json|bin)$/;

/** Détermine le format logique d'un fichier d'après son extension. */
export function detectFormat(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.json') return 'json';
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') return 'javascript';
  if (ext === '.css') return 'css';
  if (ext === '.woff2') return 'woff2';
  if (ext === '.woff') return 'woff';
  if (ext === '.ttf') return 'ttf';
  if (ext === '.otf') return 'otf';
  if (ext === '.wasm') return 'wasm';
  if (ext === '.bin') return 'binary';
  return 'binary';
}

function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function readJsonIfExists(filePath) {
  if (!existsSync(filePath)) return null;
  return JSON.parse(readFileSync(filePath, 'utf-8'));
}

function normalizeStaticUrl(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  let cleaned = raw.trim();
  if (cleaned.startsWith('static/')) cleaned = '/_next/' + cleaned;
  if (!cleaned.startsWith('/_next/static/')) return null;
  if (cleaned.includes('..') || !SAFE_STATIC_PATH_RE.test(cleaned)) return null;
  return cleaned;
}

function extractCssAssetUrls(cssText) {
  const found = [];
  const pattern = /url\(\s*["']?(\/_next\/static\/[^"')\s]+)["']?\s*\)/g;
  let match;
  while ((match = pattern.exec(cssText)) !== null) {
    const normalized = normalizeStaticUrl(match[1]);
    if (normalized) found.push(normalized);
  }
  return found;
}

/**
 * Extrait TOUTES les URL `/_next/static/...` citées dans le HTML livré (balises `<script>`/`<link>`
 * ET références `static/(chunks|css|media)/...` dans le flux RSC Flight échappé, dont `error`,
 * `global-error` et `not-found`).
 */
export function extractHtmlStaticUrls(htmlText) {
  const found = new Set();
  const pattern =
    /(?:\/_next\/)?(static\/(?:chunks|css|media)\/[A-Za-z0-9_\-.%~/()@\[\]]+?\.(?:js|css|woff2?|ttf|otf|wasm))/g;
  let match;
  while ((match = pattern.exec(htmlText)) !== null) {
    const normalized = normalizeStaticUrl('/_next/' + match[1]);
    if (normalized) found.add(normalized);
  }
  return [...found].sort((a, b) => a.localeCompare(b));
}

/**
 * Résout le fichier HTML pré-rendu pour `/observatoire` en priorité depuis la route publique
 * (`.next/server/app/observatoire.html`), puis en repli par groupe de route uniquement si absent à la racine.
 */
function resolveRenderedHtmlPath(nextDir, routeKey) {
  const publicHtmlRel = OBSERVATOIRE_ROUTE.replace(/^\//, '') + '.html';
  const publicHtmlPath = path.join(nextDir, 'server', 'app', publicHtmlRel);
  if (existsSync(publicHtmlPath)) return publicHtmlPath;

  if (routeKey) {
    const groupHtmlRel = routeKey.replace(/\/page$/, '.html').replace(/^\//, '');
    const groupHtmlPath = path.join(nextDir, 'server', 'app', groupHtmlRel);
    if (existsSync(groupHtmlPath)) return groupHtmlPath;
  }

  throw new Error(
    `build-manifest : HTML pré-rendu introuvable pour ${OBSERVATOIRE_ROUTE} (attendu : ${publicHtmlPath})`
  );
}

/**
 * Collecte les dépendances `/_next/static/...` réellement émises par Next pour `/observatoire`,
 * produit les métadonnées d'intégrité de la page HTML (`requiredPageSpecs`) et contrôle que
 * 100 % des scripts/styles/polices cités dans le HTML livré figurent dans `requiredAssets`.
 */
function collectObservatoireAssetsAndPageSpec(nextDir, buildId) {
  const appPathRoutes = readJsonIfExists(path.join(nextDir, 'app-path-routes-manifest.json')) ?? {};
  const appBuildManifest = readJsonIfExists(path.join(nextDir, 'app-build-manifest.json')) ?? { pages: {} };
  const buildManifest = readJsonIfExists(path.join(nextDir, 'build-manifest.json')) ?? {};

  const appPages = appBuildManifest.pages ?? {};
  const collected = new Set();
  const addList = (items) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      const normalized = normalizeStaticUrl(item);
      if (normalized) collected.add(normalized);
    }
  };

  // Chunks de base de l'App Router.
  addList(buildManifest.polyfillFiles);
  addList(buildManifest.rootMainFiles);
  addList(appPages['/layout']);

  // Clé App Router correspondant à `/observatoire` (ex: `/(bulle)/observatoire/page`).
  let routeKey = null;
  for (const [key, route] of Object.entries(appPathRoutes)) {
    if (route === OBSERVATOIRE_ROUTE) {
      routeKey = key;
      break;
    }
  }
  if (!routeKey && appPages['/(bulle)/observatoire/page']) {
    routeKey = '/(bulle)/observatoire/page';
  }

  if (!routeKey) {
    throw new Error(
      `build-manifest : route ${OBSERVATOIRE_ROUTE} absente de .next/app-path-routes-manifest.json et .next/app-build-manifest.json`
    );
  }

  // Layouts parents le long du chemin de la route (ex: `/(bulle)/layout`, `/(bulle)/observatoire/layout`).
  const parts = routeKey.split('/').filter(Boolean);
  for (let i = 1; i < parts.length; i += 1) {
    const layoutKey = '/' + parts.slice(0, i).join('/') + '/layout';
    addList(appPages[layoutKey]);
  }
  addList(appPages[routeKey]);

  // Les commandes du vol et le survol martien se chargent à la première
  // ouverture. Un enfant peut ouvrir ces instruments pour la première fois
  // après avoir installé l'observatoire et coupé sa connexion.
  const lazy = readJsonIfExists(path.join(nextDir, 'react-loadable-manifest.json')) ?? {};
  for (const [module, asset] of Object.entries(lazy)) {
    if (module.startsWith('ui/cosmos/voyage/')) addList(asset.files);
  }

  // Lecture OBLIGATOIRE du HTML réellement rendu (route publique `.next/server/app/observatoire.html`).
  const htmlPath = resolveRenderedHtmlPath(nextDir, routeKey);
  const htmlBuf = readFileSync(htmlPath);
  const htmlText = htmlBuf.toString('utf-8');
  const htmlReferencedUrls = extractHtmlStaticUrls(htmlText);
  if (htmlReferencedUrls.length === 0) {
    throw new Error(`build-manifest : aucune dépendance /_next/static/ trouvée dans ${htmlPath}`);
  }
  const htmlScripts = htmlReferencedUrls.filter((u) => /\.js$/i.test(u));
  if (htmlScripts.length === 0) {
    throw new Error(`build-manifest : aucun script JS trouvé dans ${htmlPath}`);
  }
  addList(htmlReferencedUrls);

  // Extraire les polices/médias cités dans les feuilles de style collectées.
  const cssReferencedUrls = new Set();
  for (const assetUrl of [...collected]) {
    if (!assetUrl.endsWith('.css')) continue;
    const diskPath = path.join(nextDir, assetUrl.replace(/^\/_next\//, ''));
    if (existsSync(diskPath)) {
      const fontUrls = extractCssAssetUrls(readFileSync(diskPath, 'utf-8'));
      for (const f of fontUrls) cssReferencedUrls.add(f);
      addList(fontUrls);
    }
  }

  const assets = [];
  const emittedSet = new Set();
  for (const assetUrl of [...collected].sort((a, b) => a.localeCompare(b))) {
    if (HD_TEXTURE_RE.test(assetUrl)) {
      throw new Error(`build-manifest : texture HD interdite dans les dépendances du noyau (${assetUrl})`);
    }
    const diskPath = path.join(nextDir, assetUrl.replace(/^\/_next\//, ''));
    if (!existsSync(diskPath)) {
      throw new Error(`build-manifest : fichier statique émis introuvable sur disque (${diskPath})`);
    }
    const buf = readFileSync(diskPath);
    assets.push({
      path: assetUrl,
      kind: 'code',
      size: buf.byteLength,
      sha256: sha256Hex(buf),
      format: detectFormat(assetUrl),
    });
    emittedSet.add(assetUrl);
  }

  // Contrôle explicite de complétude : chaque URL statique citée dans observatoire.html et ses CSS doit figurer dans requiredAssets.
  const missingFromManifest = [...htmlReferencedUrls, ...cssReferencedUrls].filter((u) => !emittedSet.has(u));
  if (missingFromManifest.length > 0) {
    throw new Error(
      `build-manifest : dépendances citées dans ${htmlPath} absentes de requiredAssets : ${missingFromManifest.join(', ')}`
    );
  }

  const pageSpec = {
    path: OBSERVATOIRE_ROUTE,
    size: htmlBuf.byteLength,
    sha256: sha256Hex(htmlBuf),
    format: 'html',
    buildId,
    requiredScripts: htmlScripts,
  };

  return { assets, pageSpecs: [pageSpec] };
}

/**
 * Calcule une empreinte SHA-256 déterministe sur le contenu exact des entrées requises
 * d'un pack scientifique (ex. `eclipses-j2`), indépendante de `buildId` afin de reconnaître
 * sans ambiguïté un pack scientifiquement identique lors d'une mise à jour applicative.
 */
export function computePackFingerprint({ packId, datasetVersion, requiredEntries }) {
  const canonical = JSON.stringify({
    schemaVersion: COSMOS_BUILD_MANIFEST_SCHEMA,
    packId,
    datasetVersion,
    requiredEntries: [...requiredEntries]
      .map((entry) => ({
        id: entry.id,
        path: entry.path,
        kind: entry.kind,
        version: entry.version,
        size: entry.size,
        sha256: entry.sha256,
        format: entry.format,
        ...(entry.schemaVersion ? { schemaVersion: entry.schemaVersion } : {}),
      }))
      .sort((a, b) => a.path.localeCompare(b.path)),
  });
  return sha256Hex(Buffer.from(canonical, 'utf-8'));
}

/**
 * Collecte les fichiers du noyau scientifique de la lunaison et des packs scientifiques
 * optionnels vérifiés (ex. `eclipses-j2`) sous `public/cosmos/`.
 */
function collectScientificKernel(root, buildId) {
  const publicDir = path.join(root, 'public');
  const scientificManifestPath = path.join(publicDir, 'cosmos', 'manifest.json');
  const requiredKernel = [];
  const scientificEntries = [];
  const packs = {};
  let datasetVersion = buildId;

  function verifyScientificEntry(entry, scopeLabel, allowedPathRe) {
    const normalizedPath = entry.path.startsWith('/') ? entry.path : '/' + entry.path;
    if (normalizedPath.includes('..') || HD_TEXTURE_RE.test(normalizedPath)) {
      throw new Error(`build-manifest : chemin interdit dans ${scopeLabel} (${normalizedPath})`);
    }
    if (!allowedPathRe.test(normalizedPath)) {
      throw new Error(`build-manifest : chemin hors ${scopeLabel} attendu (${normalizedPath})`);
    }
    const diskPath = path.join(publicDir, normalizedPath.replace(/^\//, ''));
    if (!existsSync(diskPath)) {
      throw new Error(`build-manifest : fichier absent dans ${scopeLabel} (${diskPath})`);
    }
    const buf = readFileSync(diskPath);
    const actualSha = sha256Hex(buf);
    if (typeof entry.bytes === 'number' && buf.byteLength !== entry.bytes) {
      throw new Error(
        `build-manifest : taille incohérente pour ${normalizedPath} (disque=${buf.byteLength}, manifest=${entry.bytes})`
      );
    }
    if (typeof entry.sha256 === 'string' && actualSha !== entry.sha256.toLowerCase()) {
      throw new Error(
        `build-manifest : empreinte SHA-256 incohérente pour ${normalizedPath} (disque=${actualSha}, manifest=${entry.sha256})`
      );
    }
    const format = detectFormat(normalizedPath);
    let schemaVersion;
    if (format === 'json') {
      const doc = JSON.parse(buf.toString('utf-8'));
      if (typeof doc?.schemaVersion === 'string') schemaVersion = doc.schemaVersion;
    }
    return {
      id: String(entry.id),
      path: normalizedPath,
      kind: String(entry.kind || 'ephemeris'),
      version: String(entry.version || datasetVersion),
      size: buf.byteLength,
      sha256: actualSha,
      format,
      ...(schemaVersion ? { schemaVersion } : {}),
    };
  }

  if (existsSync(scientificManifestPath)) {
    const manifestBuf = readFileSync(scientificManifestPath);
    const parsed = JSON.parse(manifestBuf.toString('utf-8'));
    if (!parsed || parsed.schemaVersion !== 'cosmos-manifest/1.0' || !Array.isArray(parsed.entries)) {
      throw new Error('build-manifest : public/cosmos/manifest.json invalide (schemaVersion cosmos-manifest/1.0 attendue)');
    }
    if (typeof parsed.datasetVersion === 'string' && parsed.datasetVersion.length > 0) {
      datasetVersion = parsed.datasetVersion;
    }

    requiredKernel.push({
      id: 'cosmos-manifest',
      path: '/cosmos/manifest.json',
      kind: 'manifest',
      version: datasetVersion,
      size: manifestBuf.byteLength,
      sha256: sha256Hex(manifestBuf),
      format: 'json',
      schemaVersion: parsed.schemaVersion,
    });

    const coreEntries = parsed.entries
      .filter((entry) => entry && entry.requiredForCoreLunation === true)
      .sort((a, b) => String(a.path).localeCompare(String(b.path)));

    if (coreEntries.length === 0) {
      throw new Error('build-manifest : aucune entrée requiredForCoreLunation dans public/cosmos/manifest.json');
    }

    for (const entry of coreEntries) {
      requiredKernel.push(verifyScientificEntry(entry, 'le noyau scientifique', SAFE_COSMOS_KERNEL_PATH_RE));
    }

    // Collecte des packs scientifiques optionnels (ex. `eclipses-j2`), totalement découplés du noyau lunation.
    const packBuckets = new Map();
    for (const entry of parsed.entries) {
      if (!entry || entry.requiredForCoreLunation === true) continue;
      if (typeof entry.packId !== 'string' || entry.packId.trim().length === 0) {
        scientificEntries.push(verifyScientificEntry(entry, 'les données scientifiques facultatives', SAFE_COSMOS_SCIENTIFIC_PATH_RE));
        continue;
      }
      const packId = entry.packId.trim();
      if (!SAFE_COSMOS_PACK_ID_RE.test(packId)) {
        throw new Error(`build-manifest : identifiant de pack invalide (${packId})`);
      }
      if (!packBuckets.has(packId)) packBuckets.set(packId, []);
      packBuckets.get(packId).push(entry);
    }

    for (const packId of [...packBuckets.keys()].sort((a, b) => a.localeCompare(b))) {
      const rawEntries = packBuckets
        .get(packId)
        .sort((a, b) => String(a.path).localeCompare(String(b.path)));
      const verifiedEntries = rawEntries.map((entry) =>
        verifyScientificEntry(entry, `le pack scientifique ${packId}`, SAFE_COSMOS_PACK_PATH_RE)
      );
      const uniqueVersions = [...new Set(verifiedEntries.map((e) => e.version))];
      const packDatasetVersion = uniqueVersions.length === 1 ? uniqueVersions[0] : datasetVersion;
      const fingerprint = computePackFingerprint({
        packId,
        datasetVersion: packDatasetVersion,
        requiredEntries: verifiedEntries,
      });
      packs[packId] = {
        id: packId,
        version: `${packDatasetVersion}@${buildId}`,
        datasetVersion: packDatasetVersion,
        fingerprint,
        requiredEntries: verifiedEntries,
      };
    }
  } else {
    // Repli déterministe si `public/cosmos/manifest.json` n'existe pas encore : fichiers directs de `public/cosmos/ephemeris/`.
    const ephDir = path.join(publicDir, 'cosmos', 'ephemeris');
    if (existsSync(ephDir)) {
      const files = readdirSync(ephDir, { withFileTypes: true })
        .filter((d) => d.isFile() && /\.(?:json|bin)$/i.test(d.name))
        .sort((a, b) => a.name.localeCompare(b.name));
      for (const file of files) {
        const normalizedPath = `/cosmos/ephemeris/${file.name}`;
        const buf = readFileSync(path.join(ephDir, file.name));
        const format = detectFormat(normalizedPath);
        let schemaVersion;
        if (format === 'json') {
          const doc = JSON.parse(buf.toString('utf-8'));
          if (typeof doc?.schemaVersion === 'string') schemaVersion = doc.schemaVersion;
        }
        requiredKernel.push({
          id: file.name.replace(/\.[^.]+$/, ''),
          path: normalizedPath,
          kind: 'ephemeris',
          version: datasetVersion,
          size: buf.byteLength,
          sha256: sha256Hex(buf),
          format,
          ...(schemaVersion ? { schemaVersion } : {}),
        });
      }
    }
  }

  scientificEntries.sort((a, b) => a.path.localeCompare(b.path));
  return { datasetVersion, requiredKernel, packs, scientificEntries };
}

/**
 * Calcule une empreinte SHA-256 déterministe sur les entrées requises (pages + empreintes HTML,
 * assets émis, noyau scientifique et packs déclarés), permettant de distinguer deux builds de
 * plateformes ou constructions différentes partageant le même `BUILD_ID`.
 */
export function computeManifestFingerprint({ buildId, version, route, lessons, packs = {}, scientificEntries = [] }) {
  const canonicalLessons = {};
  for (const lessonId of Object.keys(lessons).sort((a, b) => a.localeCompare(b))) {
    const lesson = lessons[lessonId];
    canonicalLessons[lessonId] = {
      version: lesson.version,
      requiredPages: [...lesson.requiredPages].sort((a, b) => a.localeCompare(b)),
      requiredPageSpecs: [...(lesson.requiredPageSpecs ?? [])]
        .map((p) => ({
          path: p.path,
          size: p.size,
          sha256: p.sha256,
          format: p.format,
          buildId: p.buildId,
          requiredScripts: [...(p.requiredScripts ?? [])].sort((a, b) => a.localeCompare(b)),
        }))
        .sort((a, b) => a.path.localeCompare(b.path)),
      requiredAssets: [...lesson.requiredAssets]
        .map((a) => ({ path: a.path, size: a.size, sha256: a.sha256, format: a.format }))
        .sort((a, b) => a.path.localeCompare(b.path)),
      requiredKernel: [...lesson.requiredKernel]
        .map((k) => ({ id: k.id, path: k.path, version: k.version, size: k.size, sha256: k.sha256, format: k.format }))
        .sort((a, b) => a.path.localeCompare(b.path)),
    };
  }
  const canonicalPacks = {};
  for (const packId of Object.keys(packs ?? {}).sort((a, b) => a.localeCompare(b))) {
    const pack = packs[packId];
    canonicalPacks[packId] = {
      id: pack.id,
      version: pack.version,
      datasetVersion: pack.datasetVersion,
      fingerprint: pack.fingerprint,
      requiredEntries: [...(pack.requiredEntries ?? [])]
        .map((e) => ({ id: e.id, path: e.path, version: e.version, size: e.size, sha256: e.sha256, format: e.format }))
        .sort((a, b) => a.path.localeCompare(b.path)),
    };
  }
  const canonical = JSON.stringify({
    schemaVersion: COSMOS_BUILD_MANIFEST_SCHEMA,
    buildId,
    version,
    route,
    lessons: canonicalLessons,
    packs: canonicalPacks,
    scientificEntries: [...scientificEntries].sort((a, b) => a.path.localeCompare(b.path)),
  });
  return sha256Hex(Buffer.from(canonical, 'utf-8'));
}

/**
 * Construit et écrit `public/cosmos/build-manifest.json` à partir de `.next/` et `public/cosmos/`.
 */
export function generateCosmosBuildManifest(root = process.cwd(), options = { write: true }) {
  const nextDir = path.join(root, '.next');
  const buildIdPath = path.join(nextDir, 'BUILD_ID');
  if (!existsSync(buildIdPath)) {
    throw new Error(`build-manifest : .next/BUILD_ID introuvable (${buildIdPath}). Exécutez \`next build\` d'abord.`);
  }
  const buildId = readFileSync(buildIdPath, 'utf-8').trim();
  if (!buildId) {
    throw new Error('build-manifest : .next/BUILD_ID est vide.');
  }

  const { assets: requiredAssets, pageSpecs: requiredPageSpecs } = collectObservatoireAssetsAndPageSpec(nextDir, buildId);
  const { datasetVersion, requiredKernel, packs, scientificEntries } = collectScientificKernel(root, buildId);

  const lessons = {
    'lunation-core': {
      version: `${datasetVersion}@${buildId}`,
      requiredPages: [OBSERVATOIRE_ROUTE],
      requiredPageSpecs,
      requiredAssets,
      requiredKernel,
    },
  };

  const manifestFingerprint = computeManifestFingerprint({
    buildId,
    version: datasetVersion,
    route: OBSERVATOIRE_ROUTE,
    lessons,
    packs,
    scientificEntries,
  });

  const manifest = {
    schemaVersion: COSMOS_BUILD_MANIFEST_SCHEMA,
    buildId,
    manifestFingerprint,
    version: datasetVersion,
    route: OBSERVATOIRE_ROUTE,
    lessons,
    packs,
    scientificEntries,
    optionalPacks: {},
  };

  if (options.write !== false) {
    const outPath = path.join(root, COSMOS_BUILD_MANIFEST_REL);
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
  }

  return manifest;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const manifest = generateCosmosBuildManifest(process.cwd());
  const lesson = manifest.lessons['lunation-core'];
  const pageSpec = lesson.requiredPageSpecs[0];
  console.log(
    `[cosmos:manifest] buildId=${manifest.buildId} fp=${manifest.manifestFingerprint.slice(0, 12)} ` +
      `version=${manifest.version} html=${pageSpec.size}B(${pageSpec.requiredScripts.length}js) ` +
      `assets=${lesson.requiredAssets.length} kernel=${lesson.requiredKernel.length} packs=${Object.keys(manifest.packs).length} -> ${COSMOS_BUILD_MANIFEST_REL}`
  );
}
