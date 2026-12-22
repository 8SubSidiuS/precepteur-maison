// Outil hors ligne. Les écritures ont lieu dans un nouveau volume isolé.
// Le dossier d'origine reste intact tant que l'ensemble de la transformation n'a pas abouti.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const hash=value=>createHash('sha256').update(value).digest('base64url');
const json=file=>JSON.parse(readFileSync(file,'utf8'));
const names=dir=>existsSync(dir)?readdirSync(dir):[];
function edit(file,change) {
  if(!existsSync(file)) return;
  const data=json(file);
  change(data);
  writeFileSync(file,JSON.stringify(data),{mode:0o600});
}
function prune(list,field,key) {
  for(const entry of list) entry[field]=entry[field].filter(x=>x!==key);
  return list.filter(entry=>entry[field].length);
}
function removeMedia(root,key,removed,kept) {
  const copies=join(root,'copies'), owner=hash(key);
  rmSync(join(copies,owner),{recursive:true,force:true});
  const refs=join(copies,'references');
  const ids=text=>new Set(JSON.stringify(text).match(/[0-9a-f]{64}/g)??[]);
  const drop=ids(removed), preserve=ids(kept);
  for(const asset of names(refs)) {
    const dir=join(refs,asset);
    if(existsSync(join(dir,owner))) drop.add(asset);
    rmSync(join(dir,owner),{force:true});
    if(names(dir).length) preserve.add(asset);
    else rmSync(dir,{recursive:true});
  }
  const orphan=new Set(), shared=new Set();
  for(const name of names(root)) {
    if(!/^[a-f0-9]{64}\.json$/.test(name)) continue;
    const asset=name.slice(0,-5), file=join(root,name);
    const {original}=json(file);
    if(drop.has(asset)&&!preserve.has(asset)) {
      rmSync(file);
      if(original) orphan.add(original);
    } else if(original) shared.add(original);
  }
  for(const id of orphan) if(/^[a-f0-9]{64}$/.test(id)&&!shared.has(id))
    rmSync(join(root,'originals',id),{force:true});
}
function eraseCopies(root,key) {
  let unlinked=0;
  const paths=[];
  for(const name of names(root)) {
    if(name.startsWith('.')||!name.endsWith('.json')) continue;
    const file=join(root,name), copy=json(file);
    if(!copy.entry?.childKey) unlinked++;
    if(copy.entry?.childKey===key) paths.push(file);
  }
  for(const file of paths) rmSync(file);
  return unlinked;
}

export function profiles(dir,code) {
  const file=join(dir,'family.json');
  if(!existsSync(file)) return [];
  const data=json(file);
  if(data.version!==1||!Array.isArray(data.members)) throw Error('Registre non reconnu.');
  return data.members.map(({key,name})=>{
    if(!/^(?:default|dest-[a-z0-9]{6,40})$/.test(key)||typeof name!=='string') throw Error('Profil non reconnu.');
    return {key,name:name.replace(/[\p{Cc}\p{Cf}]/gu,'')};
  });
}

export function cleanProfile(dir,{code,child,account,retireParent}) {
  const agent=join(dir,'agent'), family=hash(code), readers=join(agent,'lesson-readers',family);
  if(child&&!profiles(dir,code).some(p=>p.key===child)) throw Error('Ce profil est absent.');
  if(!child&&!account) throw Error('Aucun destinataire.');
  const accounts=new Set(account?[account]:[]);
  edit(join(readers,'child-accounts.json'),data=>{
    if(child) {
      for(const row of data.links) if(row.child===child) accounts.add(row.account);
      data.links=data.links.filter(row=>row.child!==child);
    }
    data.requests=data.requests.filter(row=>!accounts.has(row.account));
  });
  edit(join(dir,'devices.json'),data=>{
    data.devices=data.devices.filter(d=>!accounts.has(d.familyAccountId));
    if(child) data.devices=data.devices.filter(d=>{
      if(!d.childKeys.includes(child)) return true;
      d.childKeys=d.childKeys.filter(k=>k!==child);
      return d.childKeys.length>0;
    });
  });
  edit(join(readers,'reminders.json'),data=>{
    if(child) delete data.children[child];
    const scopes=new Set(data.accounts.filter(a=>accounts.has(a.account)||child&&a.child===child).map(a=>a.scope));
    data.accounts=data.accounts.filter(a=>!scopes.has(a.scope));
    data.deliveries=data.deliveries.filter(d=>!scopes.has(d.scope)&&(!child||d.child!==child));
    for(const f of Object.values(data.children)) if(accounts.has(f.request?.owner)) {
      delete f.request.owner; delete f.request.ownerScope; delete f.request.eta;
    }
  });
  if(retireParent && account) edit(join(dir,'family-sharing.json'),data=>{
    for(const grant of data.grants) if(grant.accountId===account) grant.revokedAt??=Date.now();
    for(const invite of data.invitations) if(invite.accountId===account && ['sent','uncertain','preparing'].includes(invite.status))
      invite.status='revoked';
  });
  if(!child) return {accounts:[...accounts]};
  const removed=[], kept=[];
  edit(join(dir,'homework-inbox.json'),data=>{
    data.entries=data.entries.filter(row=>row.childKey!==child);
  });
  edit(join(dir,'family-sharing.json'),data=>{
    data.grants=prune(data.grants,'childKeys',child);
    data.invitations=prune(data.invitations,'childKeys',child);
  });
  edit(join(dir,'atelier-codex-access.json'),data=>{
    for(const field of ['grants','piko','levels']) if(data[field])
      data[field]=data[field].filter(row=>row.child!==child);
  });
  edit(join(agent,family+'.json'),data=>{
    if(data.version!==1) throw Error('Version du cartable non reconnue.');
    for(const field of ['profiles','drafts','transcriptions','lessonAudio','studyImages']) {
      if(!data[field]) continue;
      for(const row of data[field]) if(row.child===child) removed.push(row);
      data[field]=data[field].filter(row=>row.child!==child);
    }
    for(const field of ['directLessonChildren','lessonCorrectionChildren','missionCorrectionChildren',
      'paperCorrectionChildren','directMissionChildren']) if(data[field]) delete data[field][child];
    for(const [id,row] of Object.entries(data.requests)) if(row.child===child) delete data.requests[id];
    kept.push(data);
  });
  for(const name of names(readers)) if(/^[a-f0-9-]{36}\.json$/.test(name)) {
    const file=join(readers,name);
    if(accounts.has(name.slice(0,-5))) rmSync(file);
    else edit(file,list=>list.splice(0,list.length,...list.filter(row=>row.child!==child)));
  }
  for(const name of ['recovered-'+child+'.json',join('etat-enfants',child+'.json')]) {
    const file=join(readers,name);
    if(existsSync(file)) { removed.push(json(file)); rmSync(file); }
  }
  const dbPath=join(readers,'lesson-completions.sqlite');
  if(existsSync(dbPath)) {
    const {DatabaseSync}=process.getBuiltinModule('node:sqlite');
    const db=new DatabaseSync(dbPath);
    try {
      db.exec('PRAGMA secure_delete=ON');
      if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='completed_lesson'").get()) {
        db.prepare('DELETE FROM completed_lesson WHERE child=?').run(child);
        db.exec('VACUUM; PRAGMA wal_checkpoint(TRUNCATE)');
      }
    } finally {db.close();}
  }
  const unlinked=eraseCopies(join(dir,'backups'),child);
  // Une photo utilisée dans le travail d’un second enfant reste disponible.
  for(const name of names(readers)) if(/^recovered-.*\.json$/.test(name)) kept.push(json(join(readers,name)));
  for(const name of names(join(readers,'etat-enfants'))) if(name.endsWith('.json'))
    kept.push(json(join(readers,'etat-enfants',name)));
  removeMedia(join(agent,'study-images-'+family),child,removed,kept);
  edit(join(dir,'family.json'),data=>{data.members=data.members.filter(m=>m.key!==child);});
  return {accounts:[...accounts],unlinked};
}

if(import.meta.main || process.argv[1]===undefined && import.meta.url.endsWith('/[eval1]')) {
  const input=JSON.parse(readFileSync(0,'utf8'));
  const result=input.list?profiles('/data',input.code):cleanProfile('/data',input);
  process.stdout.write(JSON.stringify(result));
}
