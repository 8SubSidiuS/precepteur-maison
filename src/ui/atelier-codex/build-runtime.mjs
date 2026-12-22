import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('./preview.worker.ts', import.meta.url));
const output = fileURLToPath(new URL('../../../public/atelier-codex/sandbox.js', import.meta.url));

// Garder le paquet Emscripten et son WASM dans un seul script indépendant de Webpack et de ses chunks.
await build({
  entryPoints: [source],
  outfile: output,
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  legalComments: 'inline',
});
