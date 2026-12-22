/**
 * node scripts/lecture/generer-lexique.mjs /chemin/vers/Lexique4.1.tsv
 * Pas d'accès réseau : la source publique et son empreinte sont consignées avec le résultat.
 * Le fichier source reste hors du dépôt ; seul le sous-ensemble d'annotations est embarqué.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { alignPronunciation, commonMask } from './alignement.ts';

const source = process.argv[2];
if (!source) throw new Error('Indiquer le fichier Lexique4.1.tsv téléchargé depuis lexique.org.');
const bytes = await readFile(source);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const expected = 'f112ad487334c8ab702e6b95cf08110b2ac534d1896e1643f9c669f91a139a84';
if (sha256 !== expected) throw new Error('La source a changé : vérifier sa version et sa licence avant régénération.');
const lines = bytes.toString('utf8').trim().split(/\r?\n/);
const header = lines.shift().split('\t');
const orth = header.indexOf('1_Mot'), phon = header.indexOf('2_Phono');
if (orth < 0 || phon < 0) throw new Error('Colonnes Lexique absentes.');
const words = new Map();
for (const line of lines) {
  const cells = line.split('\t');
  const word = cells[orth].normalize('NFC').toLowerCase();
  if (!/^[a-zàâäéèêëîïôöùûüÿçœ]+$/u.test(word) || word.length > 40) continue;
  if (!words.has(word)) words.set(word, new Set());
  words.get(word).add(cells[phon]);
}
// « fils » : le pluriel de fil se prononce /fil/ ; cette lecture manque dans la source.
// Les deux lectures sont conservées ; ni l ni s ne sera déclaré muet hors contexte.
words.get('fils')?.add('fil');

const entries = {};
let incomplete = 0;
for (const word of [...words.keys()].sort()) {
  const masks = [...words.get(word)].map((pronunciation) => alignPronunciation(word, pronunciation));
  // Ne jamais éliminer une prononciation difficile pour ne garder que celle qu'on sait aligner.
  if (masks.some((mask) => mask === null)) { incomplete++; continue; }
  const mask = commonMask(masks);
  if (mask && /[13]/.test(mask)) entries[word] = mask;
}
const output = {
  source: 'Lexique 4.10 — Boris New, Christophe Pallier et collaborateurs',
  url: 'https://www.lexique.org/databases/Lexique410/Lexique4.1.zip',
  license: 'CC-BY-SA-4.0', sourceSha256: sha256,
  entries,
};
await writeFile(new URL('../../src/engines/french/data/lexique-lecture.json', import.meta.url), JSON.stringify(output) + '\n');
console.log(JSON.stringify({ spellings: words.size, annotated: Object.keys(entries).length, incomplete }));
