import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

/**
 * Version de repli quand l'empreinte du code est impossible à calculer : UNIQUE pour ce processus, jamais « dev ». Une version
 * constante figerait le service worker (`sw.js?v=dev` ne change pas d'un déploiement à l'autre, donc le navigateur ne l'installe
 * jamais de nouveau) et tous les appareils garderaient l'ancienne coquille pour toujours.
 */
const FALLBACK_VERSION = `build-${Date.now().toString(36)}`;

/**
 * Version du build pour le service worker (public/sw.js, enregistré en `sw.js?v=<version>`).
 * Empreinte du code, des fichiers publics et des dépendances (hors tests) : identique tant que
 * rien ne change (un redéploiement à l'identique ne dérange personne), différente dès que
 * l'application change (le navigateur installe alors la nouvelle version, qui attend le lancement
 * suivant). Déterministe sur toute machine et dans chaque processus du build. Un dossier absent
 * (une image qui n'embarque pas `prisma/`) ne fait pas perdre l'empreinte des autres.
 */
/**
 * Fichiers dérivés du build (écrits dans `public/` APRÈS `next build`) : exclus du calcul de
 * `buildVersion()` pour que `BUILD_ID` reste déterministe et non circulaire d'un build à l'autre.
 */
const EXCLUDED_BUILD_ARTIFACTS = new Set(['public/cosmos/build-manifest.json']);

export function buildVersion(root: string = process.cwd()): string {
  const forced = process.env.PRECEPTEUR_BUILD_VERSION?.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40);
  if (forced) return forced;
  const hash = createHash('sha256');
  hash.update(process.env.NEXT_PUBLIC_DICTEE === 'oui' ? 'dictee:1' : 'dictee:0');
  const add = (file: string) => {
    hash.update(path.relative(root, file).split(path.sep).join('/'));
    hash.update(readFileSync(file));
  };
  const walk = (dir: string) => {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (entry.isDirectory()) {
        if (entry.name !== '__tests__' && entry.name !== 'node_modules') walk(full);
      } else if (
        !/\.test\.[cm]?[jt]sx?$/.test(entry.name) &&
        entry.name !== '.DS_Store' &&
        !EXCLUDED_BUILD_ARTIFACTS.has(rel)
      ) {
        add(full);
      }
    }
  };
  try {
    let hashed = 0;
    for (const dir of ['src', 'public', 'genomes', 'prisma']) {
      const full = path.join(root, dir);
      if (!existsSync(full)) continue;
      walk(full);
      hashed += 1;
    }
    // Ces entrées changent aussi la coquille (chunks, styles ou manifeste hors ligne),
    // même lorsque src/ et public/ sont identiques.
    for (const input of ['package.json', 'package-lock.json', 'next.config.ts', 'postcss.config.mjs', 'tsconfig.json', 'scripts/cosmos/build-manifest.mjs']) {
      const file = path.join(root, input);
      if (existsSync(file)) add(file);
    }
    // Aucun dossier du code trouvé (une mauvaise racine) : une empreinte vide serait la même pour tous les builds.
    return hashed === 0 ? FALLBACK_VERSION : hash.digest('hex').slice(0, 12);
  } catch {
    return FALLBACK_VERSION;
  }
}

/** Calculée une fois par processus : l'identifiant du build de Next et la version du worker sont la MÊME valeur. */
const BUILD_VERSION = buildVersion();

/**
 * En-têtes de sécurité posés par l'application elle-même : le Caddy de l'hôte (hors dépôt) ne les ajoute pas forcément, et le
 * `Caddyfile` du dépôt ne sert que le profil `standalone-caddy`. L'HSTS reste au proxy (il n'a de sens qu'en HTTPS). Aucune
 * page de Précepteur n'en inclut une autre dans un cadre ni n'ouvre de ressource d'un autre site.
 */
const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'same-origin' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Pas de « X-Powered-By: Next.js » : inutile à qui visite, utile à qui cherche une version à attaquer.
  poweredByHeader: false,
  experimental: { cpus: 1 },
  // L'identifiant du build est l'empreinte du code (et non un nombre tiré au hasard à chaque `next build`) : deux builds du même code
  // portent les mêmes adresses `/_next/static/<id>/…`, et l'identifiant dit quelle version du worker les a gardées.
  generateBuildId: async () => BUILD_VERSION,
  env: {
    NEXT_PUBLIC_SW_VERSION: BUILD_VERSION,
  },
  async rewrites() {
    return { beforeFiles: [], afterFiles: [], fallback: [
      {source:'/illustrations/gouache-v1/:file*',destination:'/fond.svg'},
      {source:'/illustrations/observatoire-v1/:file*',destination:'/couche-vide.svg'},
      {source:'/aide/claude/:file*',destination:'/illustration-absente.svg'},
    ] };
  },
  async headers() {
    return [
      { source: '/:path*', headers: SECURITY_HEADERS },
      // Après les en-têtes communs : pour une même clé, la dernière règle l'emporte (DENY et no-referrer ici).
      ...['/parents/a-valider/:path*', '/parents/reglages/agent/:path*', '/parents/reglages/atelier-codex/:path*', '/oauth/:path*'].map(source => ({source, headers: [{key: 'Cache-Control', value: 'no-store'}, {key: 'Referrer-Policy', value: 'no-referrer'}, {key: 'X-Frame-Options', value: 'DENY'}]})),
      {
        source: '/atelier-codex/sandbox.js',
        headers: [{
          key: 'Content-Security-Policy',
          value: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'none'",
        }],
      },
      {
        // Le navigateur doit pouvoir revérifier le service worker à chaque démarrage.
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        // Le manifeste dérivé de l'Observatoire change avec le BUILD_ID.
        source: '/cosmos/build-manifest.json',
        headers: [
          { key: 'X-Precepteur-Build', value: BUILD_VERSION },
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
        ],
      },
    ];
  },
};

export default nextConfig;
