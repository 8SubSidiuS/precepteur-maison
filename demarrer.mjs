import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync, rmSync, mkdirSync, lstatSync, renameSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const mode = process.argv[2] ?? '--ouvrir';
const file = 'configuration.json';
const stamp = '.next/installation.json';
const host = '127.0.0.1';
function stop(message) { console.error('\nPrécepteur · ' + message); process.exit(1); }
const [major, minor] = process.versions.node.split('.').map(Number);
if (!(major === 22 && minor >= 14 || major === 24)) stop('Installez Node.js 24 LTS puis relancez cette commande.');
if (!['--ouvrir','--navigateur','--installer','--verifier','--vierge','--clone','--configurer'].includes(mode))
  stop('Utilisez npm start, npm run configurer, npm run installer ou npm run verifier.');
if (readdirSync('.').some(p=>/^\.env(?:\.|$)/i.test(p))) stop('Cette installation locale ne charge aucun fichier .env. Utilisez un dossier vierge.');

const validPort = value => Number.isInteger(value) && value>=1024 && value<=65535;
const defaults = {port:3210, dictee:false};
function configuration() {
  if (!existsSync(file)) return defaults;
  if (!lstatSync(file).isFile()) stop('Utilisez un fichier de configuration normal.');
  let config;
  try { config=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,'')); }
  catch { stop('Vérifiez la syntaxe du fichier configuration.json.'); }
  if (!config || !validPort(config.port) || Object.keys(config).some(k=>!Object.hasOwn(defaults,k))
      || (Object.hasOwn(config,'dictee') && typeof config.dictee!=='boolean'))
    stop('configuration.json attend un port entier de 1024 à 65535 et, si précisé, dictee à true ou false.');
  return {...defaults,...config};
}
function save(config) {
  const temp=file+'.'+process.pid+'.tmp';
  try {
    writeFileSync(temp, JSON.stringify(config,null,2)+'\n', {flag:'wx',mode:0o600});
    renameSync(temp,file);
  } catch { stop('Impossible de créer la configuration. Placez Précepteur dans un dossier où vous pouvez écrire.'); }
}
const {port,dictee}=configuration();
if (mode==='--configurer') {
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try {
    console.log('Appuyez sur Entrée pour conserver chaque réglage.');
    console.log('Le navigateur retrouve la progression à la même adresse. Faites une sauvegarde avant de changer de port.');
    const answer=(await rl.question('Port sur cet ordinateur ['+port+'] ')).trim();
    if (answer && (!/^\d+$/.test(answer) || !validPort(Number(answer)))) stop('Le port doit être un nombre de 1024 à 65535.');
    console.log('La dictée peut transmettre la voix au fournisseur du navigateur. Ce choix vaut pour tous les profils de cette installation.');
    const voice=(await rl.question('Autoriser la dictée du navigateur ? oui/non ['+(dictee?'oui':'non')+'] ')).trim().toLowerCase();
    if (!['','oui','non'].includes(voice)) stop('Choisissez oui ou non. Réglages inchangés.');
    save({port:answer ? Number(answer) : port,dictee:voice ? voice==='oui' : dictee});
    console.log('Réglages enregistrés. Relancez Précepteur pour les appliquer.');
  } finally { rl.close(); }
  process.exit(0);
}

const url='http://'+host+':'+port;
const start=mode==='--ouvrir'||mode==='--navigateur';
const probe=createServer();
if (start) {
  await new Promise(resolve=>probe.once('error',()=>stop('Port occupé ou inaccessible. Vérifiez si Précepteur fonctionne déjà sur '+url+' ou lancez npm run configurer.'))
    .listen(port,host,resolve));
}

// Seuls les réglages nécessaires à npm et au système passent à l'application.
const env={NEXT_TELEMETRY_DISABLED:'1', NEXT_PUBLIC_DICTEE:dictee?'oui':'non',
  npm_config_fund:'false', npm_config_audit:'false', npm_config_update_notifier:'false'};
for (const [k,v] of Object.entries(process.env)) if (/^(path|home|userprofile|localappdata|appdata|tmp|temp|tmpdir|systemroot|comspec|pathext|lang|lc_all|tz|npm_config_cache|npm_config_offline|npm_config_prefer_offline|https?_proxy|no_proxy|node_extra_ca_certs)$/i.test(k)) env[k]=v;
function npm(...args) {
  if (!process.env.npm_execpath) stop('Démarrez avec npm start.');
  const child=spawnSync(process.execPath,[process.env.npm_execpath,...args],{env,stdio:'inherit'});
  if (child.signal==='SIGINT') process.exit(0);
  if (child.error || child.status!==0) stop('Opération interrompue. Vérifiez la connexion et relancez npm start. Vos données de navigateur restent en place.');
}

let manifest;
try {
  if (!lstatSync('inventaire.json').isFile()) stop('Inventaire invalide.');
  manifest=JSON.parse(readFileSync('inventaire.json','utf8')); }
catch { stop('Inventaire absent ou illisible. Décompressez l’archive dans un nouveau dossier.'); }
if (!manifest || typeof manifest!=='object' || Array.isArray(manifest)) stop('Inventaire invalide.');
const names=Object.keys(manifest);
if (!['package.json','package-lock.json','demarrer.mjs','src/app/layout.tsx'].every(k=>names.includes(k)))
  stop('Inventaire incomplet.');
// Une sauvegarde copiée par erreur sous public/ deviendrait un fichier servi par Next.
// Les seuls ajouts attendus dans cet arbre sont les trois sorties de la compilation.
const outputs=['public/atelier-codex/sandbox.js','public/photo-feuille.js','public/cosmos/build-manifest.json'];
const privateDirs=new Set(['.git','.next','node_modules']);
const localFiles=new Set([file,'next-env.d.ts','tsconfig.tsbuildinfo']);
const unexpected='Fichier ou dossier supplémentaire. Rangez vos documents et sauvegardes hors du dossier de Précepteur. En cas de doute, décompressez l’archive dans un dossier vide.';
const fresh=mode==='--vierge'||mode==='--clone';
const complete=mode==='--verifier'||fresh;
if (mode==='--clone' && (!existsSync('.git') || !lstatSync('.git').isDirectory()))
  stop('Ce dossier n’est pas un clone Git. Pour une archive, lancez npm run verifier:vierge.');
if (mode==='--vierge' && existsSync('.git'))
  stop('Ce dossier contient un historique Git. Pour un clone neuf, lancez npm run verifier:clone. Pour un ZIP, utilisez un autre dossier vide.');
function inspect(dir='') {
  for (const entry of readdirSync(dir||'.',{withFileTypes:true})) {
    const path=(dir?dir+'/':'')+entry.name.normalize('NFC');
    const served=path==='public'||path.startsWith('public/');
    if (entry.isSymbolicLink()) stop('Lien symbolique inattendu. Utilisez une extraction vierge.');
    if (entry.isDirectory()) {
      if (path==='.git' && mode==='--clone') continue;
      if (privateDirs.has(path) && !fresh) continue;
      if (fresh && !folders.has(path)) stop(unexpected);
      if (complete||served) inspect(path);
      continue;
    }
    if (!entry.isFile()) stop(unexpected);
    if (path==='inventaire.json'||Object.hasOwn(manifest,path)) continue;
    if (!fresh && (outputs.includes(path)||localFiles.has(path)||(!served && entry.name==='.DS_Store'))) continue;
    if (served) stop('Ajout dans public. Le navigateur pourrait y accéder. '+unexpected);
    if (complete) stop(unexpected);
  }
}
function hash(path) { return createHash('sha256').update(readFileSync(path)).digest('hex'); }
function outputDigest() {
  if (!outputs.every(p=>existsSync(p)&&lstatSync(p).isFile())) return null;
  return outputs.map(hash).join('');
}
const folders=new Set();
for (const name of names) {
  const parts=name.split('/');
  if (name.includes('\\') || name.includes(':') || parts.some(p=>['','..','.'].includes(p))
      || !/^[a-f0-9]{64}$/.test(manifest[name])) stop('Entrée incorrecte dans l’inventaire.');
  for(let n=1;n<parts.length;n++) folders.add(parts.slice(0,n).join('/'));
}
inspect();
for(const dir of folders) {
  if (!existsSync(dir)||!lstatSync(dir).isDirectory()) stop('Dossier source absent ou remplacé.');
}

const digest=createHash('sha256').update(process.versions.node).update(process.platform).update(process.arch)
  .update(env.NEXT_PUBLIC_DICTEE);
let modified=0;
for (const name of names.sort()) {
  if (!existsSync(name) || !lstatSync(name).isFile()) stop('Fichier absent ou inattendu · '+name);
  const sha=hash(name);
  digest.update(name).update(sha);
  if (sha!==manifest[name]) {
    if (complete) stop('Fichier modifié · '+name);
    modified++;
  }
}
const built=outputDigest();
const previous=existsSync(stamp)&&lstatSync(stamp).isFile()?readFileSync(stamp,'utf8'):'';
const assetsOk=built && previous.endsWith(':'+built);
if (!assetsOk && (previous || outputs.some(p=>existsSync(p))) && mode!=='--installer')
  stop('Compilation incomplète ou fichiers générés modifiés. Vérifiez le dossier public avant de relancer npm run installer.');
if (complete) {
  console.log(names.length+' fichiers de la distribution vérifiés. Configuration valide.');
  process.exit(0);
}
if (!existsSync(file)) save(defaults);
const version=digest.digest('hex');
const installed=assetsOk && previous===version+':'+built && existsSync('.next/BUILD_ID') && existsSync('node_modules/next/dist/bin/next');
if (!installed || mode==='--installer') {
  if (modified && mode!=='--installer') stop('Des fichiers ont changé. Lancez npm run verifier. Pour compiler vos propres modifications, utilisez npm run installer.');
  console.log('Installation locale. Laissez cette fenêtre ouverte pendant la préparation.');
  rmSync(stamp,{force:true});
  npm('ci','--include=dev','--no-fund','--no-audit');
  npm('run','build');
  mkdirSync('.next',{recursive:true});
  inspect();
  const compiled=outputDigest();
  if (!compiled) stop('La préparation des ressources est incomplète.');
  writeFileSync(stamp,version+':'+compiled);
}
if (start) {
  await new Promise(resolve=>probe.close(resolve));
  console.log('Ouvrez '+url+' dans votre navigateur une fois le serveur prêt. Ctrl+C pour arrêter.');
  const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H',host,'-p',String(port)],{env,stdio:'inherit'});
  child.on('error',()=>stop('Démarrage impossible. Fermez la fenêtre et relancez Précepteur.'));
  child.once('exit',(code,signal)=>{process.exitCode=signal==='SIGINT'?0:(code??1);});
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>child.kill(signal));
  if (mode==='--navigateur') {
    for(let i=0;i<60 && child.exitCode===null && !child.signalCode;i++){
      await wait(250);
      try {
        const res=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(1200)});
        await res.body?.cancel();
        if (res.status<200 || res.status>=400 || child.exitCode!==null || child.signalCode) continue;
        const tool=process.platform==='win32'?'rundll32.exe':process.platform==='darwin'?'/usr/bin/open':'xdg-open';
        const args=process.platform==='win32'?['url.dll,FileProtocolHandler',url]:[url];
        const open=spawn(tool,args,{stdio:'ignore',detached:true});
        open.on('error',()=>console.log('Ouvrez '+url+' manuellement.'));
        open.unref();
        break;
      } catch { /* Le serveur termine sa préparation. */ }
    }
  }
}
