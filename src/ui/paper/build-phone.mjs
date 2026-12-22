import { build } from 'esbuild';
await build({
  entryPoints: ['src/ui/paper/phone.ts'],
  outfile: 'public/photo-feuille.js',
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  legalComments: 'inline',
});
