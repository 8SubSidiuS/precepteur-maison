// Sauvegarde à froid du volume du cartable et des réglages. Le processus Docker
// n'a ni la phrase de passe, ni le nom du fichier, ni accès au réseau.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream, linkSync, unlinkSync, openSync, closeSync,
  fsyncSync, readSync, fstatSync, constants, realpathSync } from 'node:fs';
import { dirname, join, relative, isAbsolute, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { validate, trialSite, secret } from './services.mjs';

const magic=Buffer.from('PRECEPTEUR-FOYER-1\n');
const headerSize=magic.length+16+12;
const tagBytes=16;
const bad=()=>{throw Error('Copie incomplète, phrase incorrecte ou format non reconnu. Le foyer reste inchangé.');};
const derive=(phrase,header)=>scryptSync(phrase,header.subarray(magic.length,magic.length+16),32,
  {N:131072,r:8,p:1,maxmem:192*1024*1024});
const fresh=()=>secret().slice(0,16);

export function backupPath(path,root,home) {
  if(!isAbsolute(path)||!path.endsWith('.pfoyer')) throw Error('Indiquez un chemin absolu se terminant par .pfoyer.');
  const dest=join(realpathSync(dirname(path)),resolve(path).split(sep).at(-1));
  for (const dir of [home,root]) {
    const rel=relative(realpathSync(dir),dest);
    if(!(rel.startsWith('..'+sep)||isAbsolute(rel))) throw Error('Rangez la copie à l’extérieur du logiciel et du dossier privé.');
  }
  return dest;
}

// En-tête authentifié, taille et réglages chiffrés, flux tar chiffré, puis étiquette GCM.
// Les sessions Codex et les certificats ne doivent jamais quitter leurs volumes.
export async function seal(dest,cfg,phrase,source) {
  validate(cfg);
  if(phrase.trim().length<16) throw Error('Utilisez une phrase secrète de 16 caractères ou plus.');
  const header=Buffer.concat([magic,randomBytes(28)]);
  const cipher=createCipheriv('aes-256-gcm',derive(phrase,header),header.subarray(-12));
  cipher.setAAD(header);
  const meta=Buffer.from(JSON.stringify({version:1,created:new Date().toISOString(),cfg}));
  if(meta.length>65536) bad();
  const length=Buffer.alloc(4);
  length.writeUInt32BE(meta.length);
  async function* content() {
    yield length; yield meta;
    yield* source();
  }
  const temp=dest+'.'+fresh()+'.tmp';
  const fd=openSync(temp,'wx',0o600);
  try {
    // pipeline propage aussi une erreur tardive de la commande d'export.
    const stream=Readable.from(content());
    async function* encode(input) {
      yield header;
      for await (const chunk of input) yield cipher.update(chunk);
      yield cipher.final();
      yield cipher.getAuthTag();
    }
    await pipeline(stream,encode,createWriteStream(temp,{fd,autoClose:false}));
    fsyncSync(fd);
    linkSync(temp,dest); // Publication atomique du fichier privé sans écraser une copie existante.
  } finally { closeSync(fd); unlinkSync(temp); }
}

function bytes(fd,length,position) {
  const b=Buffer.alloc(length);
  if(readSync(fd,b,0,length,position)!==length) bad();
  return b;
}
export async function readBackup(source,phrase,restore) {
  const fd=openSync(source,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try {
    const stat=fstatSync(fd);
    if(!stat.isFile()||stat.size<headerSize+tagBytes+4) bad();
    const header=bytes(fd,headerSize,0);
    if(!header.subarray(0,magic.length).equals(magic)) bad();
    const end=stat.size-tagBytes;
    const tag=bytes(fd,tagBytes,end);
    const key=derive(phrase,header);
    async function* decrypt() {
      const decipher=createDecipheriv('aes-256-gcm',key,header.subarray(-12));
      decipher.setAAD(header); decipher.setAuthTag(tag);
      for await(const b of createReadStream(source,{fd,autoClose:false,start:headerSize,end:end-1}))
        yield decipher.update(b);
      yield decipher.final();
    }
    // Aucun traitement du contenu, même JSON, avant authentification du fichier entier.
    let prefix=Buffer.alloc(0), total=0;
    try {
      for await(const b of decrypt()) {
        total+=b.length;
        if(prefix.length<65540) prefix=Buffer.concat([prefix,b.subarray(0,65540-prefix.length)]);
      }
    } catch { bad(); }
    const size=prefix.readUInt32BE(0);
    if(size>65536||total-size-4<1024) bad();
    const info=JSON.parse(prefix.subarray(4,size+4));
    if(info.version!==1) bad();
    validate(info.cfg);
    if(restore) {
      async function* payload() {
        let skip=size+4;
        for await(const b of decrypt()) {
          if(skip<b.length) yield b.subarray(skip);
          skip=Math.max(0,skip-b.length);
        }
      }
      await restore(info.cfg,payload);
    }
    return {created:info.created,trial:info.cfg.host===trialSite};
  } finally { closeSync(fd); }
}

export const volumeName=cfg=>cfg.project+'_cartable'+(cfg.generation?'_'+cfg.generation:'');
const runtime='node:24-alpine';
function docker(args,optional=false) {
  const r=spawnSync('docker',args,{stdio:['ignore','pipe','pipe'],encoding:'utf8'});
  if(r.status===0) return r.stdout.trim();
  if(optional && /no such volume/i.test(r.stderr||'')) return null;
  throw Error('Docker indisponible ou opération refusée. Vérifiez le moteur local et les volumes.');
}
export function cold(cfg,required=true) {
  validate(cfg);
  const name=volumeName(cfg);
  const info=docker(['volume','inspect',name,'--format','{{json .Labels}}'],true);
  if(info===null&&required) throw Error('Cartable absent. Aucune sauvegarde vide n’a été créée.');
  if(info!==null) {
    const labels=JSON.parse(info);
    if(labels?.['com.docker.compose.project']!==cfg.project||labels['com.docker.compose.volume']!=='cartable')
      throw Error('Ce volume ne correspond pas au foyer.');
  }
  if(docker(['ps','-aq','--filter','label=com.docker.compose.project='+cfg.project])||
    docker(['ps','-aq','--filter','volume='+name])) throw Error('Arrêtez d’abord le site avec la commande arreter.');
  return info!==null;
}
const run=(cfg,write)=>['run','--rm','--pull=never','--network=none','--read-only','--security-opt=no-new-privileges',
  '--cap-drop=ALL','--mount','type=volume,source='+volumeName(cfg)+',target=/data,volume-nocopy'+(write?'':',readonly'),
  '-w','/data'];
const failed=()=>Error('La copie du cartable a échoué. Vérifiez le volume et la présence de l’image node:24-alpine.');
export async function* exportVolume(cfg) {
  cold(cfg);
  const process=spawn('docker',[...run(cfg,false),'--user=1001:1001',runtime,'sh','-ec',
    'test -z "$(find . ! -type d ! -type f -print -quit)" && exec tar cf - .'],{stdio:['ignore','pipe','ignore']});
  const done=once(process,'close').catch(()=>[1]);
  try {
    yield* process.stdout;
    if((await done)[0]!==0) throw failed();
  } finally { if(process.exitCode===null) process.kill(); }
}

// Toujours un volume neuf. On ne décompresse jamais dans le répertoire du Mac.
export async function importVolume(cfg,source,commit) {
  validate(cfg);
  const name=volumeName(cfg);
  if(cold(cfg,false)) throw Error('Volume déjà utilisé. Restauration annulée.');
  const marker=fresh();
  docker(['volume','create','--label','com.docker.compose.project='+cfg.project,'--label',
    'com.docker.compose.volume=cartable','--label','precepteur.restauration='+marker,name]);
  const ours=()=>docker(['volume','inspect',name,'--format','{{index .Labels "precepteur.restauration"}}'])===marker;
  if(!ours()) throw failed();
  try {
    docker([...run(cfg,true),'--cap-add=CHOWN',runtime,'sh','-ec','test -z "$(ls -A)" && chown 1001:1001 .']);
    const proc=spawn('docker',[...run(cfg,true),'-i','--user=1001:1001',runtime,'tar','xof','-'],
      {stdio:['pipe','ignore','ignore']});
    const done=once(proc,'close').catch(()=>[1]);
    try { await pipeline(Readable.from(source()),proc.stdin); }
    finally { if((await done)[0]!==0) throw failed(); }
    docker([...run(cfg,false),'--user=1001:1001',runtime,'sh','-ec','test -z "$(find . ! -type d ! -type f -print -quit)"']);
    await commit();
  } catch(error) {
    if(ours()) docker(['volume','rm',name]);
    throw error;
  }
}
export function removePrevious(cfg) {
  cold(cfg);
  docker(['volume','rm',volumeName(cfg)]);
}
export function freshConfig(cfg) {
  const restored={...cfg,project:'famille-'+fresh(),key:secret(),local:secret(),piko:secret()};
  delete restored.generation;
  return validate(restored);
}
export function nextVolume(cfg) {
  return {...cfg,generation:fresh()};
}
export function maintain(cfg,module,input) {
  cold(cfg);
  const r=spawnSync('docker',[...run(cfg,!input.list),'-i','--user=1001:1001',runtime,'node','--input-type=module','-e',module],
    {input:JSON.stringify(input),encoding:'utf8',stdio:['pipe','pipe','pipe']});
  if(r.status!==0) throw Error('Cartable incomplet ou format inconnu. Aucune suppression validée.');
  return JSON.parse(r.stdout);
}
