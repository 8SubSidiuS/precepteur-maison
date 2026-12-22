import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createECDH, createHash, createHmac } from 'node:crypto';
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { addChildren, appEnvironment, compose, createConfig, domain, environmentFiles, gateway, stage, validate, voices } from './services.mjs';
import { attestation } from './porte.mjs';

const blank=()=>createConfig('https://Ecole.example.org/',2);
const full=()=>({...blank(),codex:'api',claude:true,correction:true,atelier:true,rappels:true,dictee:true,
  voix:{key:'exemple_fictif_non_valide',fr:'A'.repeat(20),en:'B'.repeat(20)+','+'C'.repeat(20)}});
const template=readFileSync(new URL('./Caddyfile',import.meta.url),'utf8');

test('aucun abonnement, rappel ou transfert vocal par défaut',()=>{
  const cfg=blank();
  assert.equal(cfg.host,'ecole.example.org');
  const env=appEnvironment(cfg);
  for(const key of ['ELEVENLABS_API_KEY','PRECEPTEUR_NOTIFICATIONS','PRECEPTEUR_PIKO_CODEX','PRECEPTEUR_ATELIER_CODEX'])
    assert.ok(!(key in env));
  assert.equal(env.PRECEPTEUR_FAMILLE_CLAUDE,'0');
  assert.deepEqual(Object.keys(compose(cfg).services),['precepteur-app','identite','entree']);
  assert.equal(compose(cfg).services['precepteur-app'].build.args.NEXT_PUBLIC_DICTEE,'non');
});

test('refus des domaines, clés et codes ambigus',()=>{
  for(const host of ['https://exemple.org/a','http://exemple.org','127.0.0.1','*.org','a.b:80','test.local','x.org\nroute {}'])
    assert.throws(()=>domain(host));
  assert.throws(()=>voices('une voix'));
  const cfg=full();
  cfg.voix.key+='\nAUTRE=1';
  assert.throws(()=>validate(cfg));
  assert.throws(()=>validate({...blank(),correction:true}));
  assert.throws(()=>validate({...blank(),codex:'autre'}));
});

test('identités, cartable et notifications stables lors de l’ajout d’un enfant',()=>{
  const original=full(), cfg=JSON.parse(JSON.stringify(original));
  addChildren(cfg,3);
  assert.throws(()=>addChildren(cfg,1));
  assert.deepEqual(cfg.accounts.parent,original.accounts.parent);
  assert.deepEqual(cfg.accounts.enfant1,original.accounts.enfant1);
  assert.notEqual(cfg.accounts.enfant1.id,cfg.accounts.enfant3.id);
  assert.equal(cfg.project,original.project);
  assert.deepEqual(appEnvironment(original),appEnvironment(cfg));
  assert.notEqual(blank().key,cfg.key);
  assert.notEqual(blank().project,cfg.project);
});

test('chaque service reçoit uniquement ses paramètres et aucun secret dans la construction',()=>{
  const cfg=full(), env=environmentFiles(cfg), spec=compose(cfg);
  const all=JSON.stringify(spec);
  for(const s of [cfg.key,cfg.voix.key,cfg.code,cfg.accounts.parent.password,cfg.push,cfg.local,cfg.piko])
    assert.ok(!all.includes(s));
  assert.ok(!env['identite.env'].includes(cfg.voix.key));
  assert.ok(!env['app.env'].includes(cfg.accounts.parent.password));
  assert.ok(!env['identite.env'].includes(cfg.code));
  assert.ok(!env['app.env'].includes('NEXT_PUBLIC_'));
  const services=spec.services;
  assert.deepEqual(Object.keys(services).filter(k=>services[k].ports),['entree']);
  assert.ok(spec.networks.inference.internal && spec.networks.identites.internal);
  assert.deepEqual(services.modele.networks,['inference']);
  assert.deepEqual(services.telecharger.profiles,['installation']);
  assert.ok(!services['precepteur-app'].volumes.some(v=>v.includes('/session')));
  assert.ok(services['piko-codex'].volumes.includes('session_api:/session'));
  assert.ok(compose({...cfg,codex:'chatgpt'}).services['piko-codex'].volumes.includes('session_chatgpt:/session'));
});

test('clés VAPID appariées, voix propres à chaque langue et désactivation',()=>{
  const cfg=full(), env=appEnvironment(cfg);
  const key=createECDH('prime256v1');
  key.setPrivateKey(Buffer.from(env.PRECEPTEUR_VAPID_PRIVATE,'base64url'));
  assert.equal(key.getPublicKey('base64url'),env.PRECEPTEUR_VAPID_PUBLIC);
  assert.equal(env.PRECEPTEUR_FRENCH_VOICES.split(',')[7],cfg.voix.fr);
  assert.equal(env.PRECEPTEUR_ENGLISH_VOICES.split(',')[7],'C'.repeat(20));
  assert.equal(env.PRECEPTEUR_ENGLISH_AUDIO_VOICE_ID,'B'.repeat(20));
  const off=appEnvironment({...cfg,voix:null,rappels:false});
  assert.ok(!off.ELEVENLABS_API_KEY && !off.PRECEPTEUR_ENGLISH_VOICES && !off.PRECEPTEUR_VAPID_PRIVATE);
});

test('la porte retire les en-têtes externes, protège les accès et limite les routes du connecteur',()=>{
  const cfg=full();
  const fake=()=>'$2a$14$'+'a'.repeat(53);
  assert.throws(()=>gateway(template,cfg,p=>p));
  const site=gateway(template,cfg,fake);
  assert.ok(!site.includes(cfg.accounts.parent.password));
  assert.ok(site.indexOf('-X-Porte-Assertion') < site.indexOf('reverse_proxy'));
  assert.ok(site.includes('basic_auth') && site.includes('copy_headers X-Porte-Assertion'));
  assert.ok(site.includes('"/mcp"') && !site.includes('"/api/agent/oauth/authorize"'));
  assert.ok(!gateway(template,blank(),fake).includes('reverse_proxy @connecteur'));
});

test('attestation courte liée au compte, à la méthode et au chemin',()=>{
  const cfg=blank(), id=cfg.accounts.parent.id;
  const h={'x-compte':'parent','x-forwarded-uri':'/api/famille/moi?x=1','x-forwarded-method':'GET'};
  const sig=attestation({parent:id},cfg.key,h,1000);
  const tag=createHmac('sha256',Buffer.from(cfg.key,'hex')).update(['porte-assertion-v1',id,'0',21000,'GET','/api/famille/moi'].join('\n')).digest('hex');
  assert.equal(sig,'v1.'+id+'.0.21000.'+tag);
  assert.equal(attestation({},cfg.key,h),undefined);
  assert.notEqual(attestation({parent:id},cfg.key,{...h,'x-forwarded-method':'POST'},1000),sig);
});

test('la préparation exclut les ajouts privés et contrôle les variantes',t=>{
  const dir=mkdtempSync(join(tmpdir(),'famille-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  mkdirSync(join(dir,'serveur/edition'),{recursive:true});
  const inventory={};
  for(const [file,text] of [['app.ts','local'],['serveur/edition/app.ts.in','serveur']]) {
    writeFileSync(join(dir,file),text);
    inventory[file]=createHash('sha256').update(text).digest('hex');
  }
  writeFileSync(join(dir,'inventaire.json'),JSON.stringify(inventory));
  writeFileSync(join(dir,'notes.txt'),'privé');
  const dest=join(dir,'résultat');
  stage(dir,dest);
  assert.equal(readFileSync(join(dest,'app/app.ts'),'utf8'),'serveur');
  assert.ok(!existsSync(join(dest,'app/notes.txt')));
  writeFileSync(join(dir,'serveur/edition/app.ts.in'),'modifié');
  assert.throws(()=>stage(dir,join(dir,'autre')));
});

test('le mode essai n’ouvre que la boucle locale et ne redémarre jamais tout seul',()=>{
  const cfg={...full(),host:'localhost:38443'};
  const spec=compose(cfg);
  assert.deepEqual(spec.services.entree.ports,['127.0.0.1:38443:38443']);
  for(const [name,service] of Object.entries(spec.services)) {
    assert.ok(!service.restart || service.restart==='no');
    if(name!=='entree') assert.ok(!service.ports);
  }
  assert.equal(appEnvironment(cfg).PRECEPTEUR_AGENT_ORIGIN,'https://localhost:38443');
  const hash=()=>'$2a$14$'+'a'.repeat(53);
  assert.match(gateway(template,cfg,hash),/^localhost:38443 \{\n\s+tls internal/);
  assert.doesNotMatch(gateway(template,cfg,hash),/Strict-Transport-Security/);
  assert.match(gateway(template,full(),hash),/Strict-Transport-Security/);
  assert.doesNotMatch(gateway(template,full(),hash),/tls internal/);
  assert.deepEqual(compose(full()).services.entree.ports,['80:80','443:443']);
  for(const value of ['localhost','localhost:443','localhost:38443/secret','localhost:38443.example.org']) assert.throws(()=>domain(value));
});

test('les deux services Codex utilisent l’architecture native de Docker',()=>{
  const {services}=compose(full());
  for(const name of ['atelier-codex','piko-codex']) assert.ok(!services[name].platform);
});

test('la disponibilité des services est contrôlée sans lancer de génération',()=>{
  const {services}=compose(full());
  for(const name of ['identite','precepteur-app','piko-codex','atelier-codex','modele']) {
    assert.equal(services[name].healthcheck.test[0],'CMD');
    assert.doesNotMatch(services[name].healthcheck.test.join(' '),/proposer|corriger|feuille|generate|api\/chat/);
  }
  assert.equal(services.entree.depends_on.identite.condition,'service_healthy');
});

import { addSecondParent, childCount, changeAccess, trialSite } from './services.mjs';
import { backupPath, seal, readBackup, freshConfig, volumeName, nextVolume } from './archives.mjs';
import { cleanProfile, profiles } from './profils.mjs';

test('un accès enfant suspendu disparaît des deux services et ne reprend jamais le même mot de passe',()=>{
  const cfg=blank(), original=structuredClone(cfg);
  changeAccess(cfg,'enfant1','suspendre');
  assert.equal(cfg.accounts.enfant1.id,original.accounts.enfant1.id);
  assert.notEqual(cfg.accounts.enfant1.password,original.accounts.enfant1.password);
  assert.ok(!environmentFiles(cfg)['identite.env'].includes('enfant1'));
  assert.ok(!gateway(template,cfg,()=>'$2a$14$'+'a'.repeat(53)).includes('enfant1'));
  assert.throws(()=>changeAccess(cfg,'parent','suspendre'));
  assert.throws(()=>changeAccess(cfg,'inconnu','renouveler'));
  changeAccess(cfg,'enfant1','reactiver');
  assert.ok(environmentFiles(cfg)['identite.env'].includes('enfant1'));
  changeAccess(cfg,'parent','renouveler');
  assert.notEqual(cfg.accounts.parent.password,original.accounts.parent.password);
  assert.deepEqual(cfg.accounts.enfant2,original.accounts.enfant2);
  assert.throws(()=>compose({...cfg,generation:'../autre'}));
});

test('la copie est indivisible, protégée et une restauration ne réutilise pas le volume source',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'copie-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'essai.pfoyer'), cfg=full(), phrase='Une phrase pour le test seulement.';
  const data=Buffer.alloc(270000,33);
  const chunks=async function*(){yield data.subarray(0,200);yield data.subarray(200);};
  assert.throws(()=>backupPath(path,dir,dir));
  await assert.rejects(seal(path,cfg,'court',chunks));
  await assert.rejects(seal(path,cfg,phrase,async function*(){yield data; throw Error('interruption');}));
  assert.ok(!existsSync(path));
  await seal(path,cfg,phrase,chunks);
  const bytes=readFileSync(path);
  assert.ok(!bytes.includes(cfg.code)&&!bytes.includes(cfg.accounts.parent.password)&&!bytes.includes(cfg.voix.key));
  await assert.rejects(seal(path,cfg,phrase,chunks));
  assert.deepEqual(readFileSync(path),bytes);
  let commits=0;
  const restore=async (settings,source)=>{
    commits++;
    const out=[];
    for await(const part of source()) out.push(part);
    assert.deepEqual(Buffer.concat(out),data);
    assert.deepEqual(settings,cfg);
    const next=freshConfig(settings);
    assert.notEqual(volumeName(next),volumeName(cfg));
    assert.deepEqual(next.accounts,cfg.accounts);
    assert.equal(next.code,cfg.code);
    assert.notEqual(next.key,cfg.key);
    const switched=nextVolume(cfg);
    assert.equal(compose(switched).volumes.cartable.name,volumeName(switched));
  };
  await readBackup(path,phrase,restore);
  await assert.rejects(readBackup(path,'Une autre phrase tout aussi longue.',restore));
  writeFileSync(path,bytes.subarray(0,-5));
  await assert.rejects(readBackup(path,phrase,restore));
  bytes[600]^=1; writeFileSync(path,bytes);
  await assert.rejects(readBackup(path,phrase,restore));
  assert.equal(commits,1);
});

test('effacement sur la copie de travail, y compris les photos, le coffre et les leçons, sans toucher à la fratrie',t=>{
  const dir=mkdtempSync(join(tmpdir(),'foyer-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const cfg=blank(), account=cfg.accounts.enfant1.id, child='default', other='dest-111111111111';
  const id=s=>createHash('sha256').update(s).digest('base64url');
  const hash=id(cfg.code), root='agent/lesson-readers/'+hash+'/', media='agent/study-images-'+hash+'/';
  const put=(name,data)=>{
    mkdirSync(join(dir,name,'..'),{recursive:true}); writeFileSync(join(dir,name),JSON.stringify(data));
  };
  const get=name=>JSON.parse(readFileSync(join(dir,name)));
  const rows=[{child},{child:other}];
  put('family.json',{version:1,members:[{key:child,name:'Nuage'},{key:other,name:'Soleil'}]});
  put('homework-inbox.json',{entries:[{childKey:child},{childKey:other}]});
  put('devices.json',{devices:[{childKeys:[child]},{childKeys:[child,other]}]});
  put('family-sharing.json',{grants:[{childKeys:[child,other]}],invitations:[{childKeys:[child]}]});
  put('atelier-codex-access.json',{grants:rows,piko:rows,levels:rows});
  put(root+'child-accounts.json',{links:[{account,child}],requests:[]});
  put(root+'reminders.json',{children:{[child]:{},[other]:{}},accounts:[{account,child,scope:'abc'}],deliveries:rows});
  put(root+'etat-enfants/'+child+'.json',{});
  put(root+'recovered-'+child+'.json',{});
  put('backups/id.1.json',{entry:{childKey:child}});
  put('backups/autre.json',{entry:{childKey:other}});
  const pic='a'.repeat(64), shared='b'.repeat(64);
  put('agent/'+hash+'.json',{version:1,profiles:rows,transcriptions:rows,
    drafts:[{child,assets:[pic,shared]},{child:other,asset:shared}],requests:{one:{child},two:{child:other}},
    lessonAudio:rows,studyImages:rows,directLessonChildren:{[child]:'date',[other]:'date'}});
  put(media+'copies/'+id(child)+'/photo.json',{paper:'essai'});
  put(media+pic+'.json',{});put(media+shared+'.json',{});
  const {DatabaseSync}=process.getBuiltinModule('node:sqlite');
  const dbPath=join(dir,root,'lesson-completions.sqlite');
  const db=new DatabaseSync(dbPath);
  db.exec('CREATE TABLE completed_lesson(child TEXT)');
  for(const key of [child,other]) db.prepare('INSERT INTO completed_lesson VALUES (?)').run(key);
  db.close();
  assert.throws(()=>cleanProfile(dir,{code:cfg.code,child:'inexistant'}));
  assert.deepEqual(cleanProfile(dir,{code:cfg.code,child}).accounts,[account]);
  assert.deepEqual(profiles(dir),[{key:other,name:'Soleil'}]);
  assert.deepEqual(get('devices.json').devices,[{childKeys:[other]}]);
  assert.deepEqual(get('homework-inbox.json').entries,[{childKey:other}]);
  assert.deepEqual(get(root+'reminders.json').children,{[other]:{}});
  assert.deepEqual(get('agent/'+hash+'.json').profiles,[{child:other}]);
  assert.deepEqual(get('atelier-codex-access.json').piko,[{child:other}]);
  for(const path of [media+'copies/'+id(child),media+pic+'.json',root+'etat-enfants/'+child+'.json',
    root+'recovered-'+child+'.json','backups/id.1.json']) assert.ok(!existsSync(join(dir,path)));
  for(const path of [media+shared+'.json','backups/autre.json']) assert.ok(existsSync(join(dir,path)));
  const restored=new DatabaseSync(dbPath);
  assert.deepEqual(restored.prepare('SELECT child FROM completed_lesson').all().map(row=>row.child),[other]);
  restored.close();
});

test('assistant sans abonnement, récupération à neuf et exclusion des opérations simultanées',()=>{
  const home=mkdtempSync(join(tmpdir(),'foyer-'));
  const dir=join(home,'.precepteur-essai'), lock=join(dir,'.operation');
  const cli=(action,expect)=>{
    const call=spawnSync(process.execPath,[fileURLToPath(new URL('./famille.mjs',import.meta.url)),'--essai',action],{
      env:{...process.env,HOME:home,USERPROFILE:home}, encoding:'utf8',stdio:['ignore','pipe','pipe'],
    });
    assert.equal(call.status,1);
    assert.match(call.stderr,expect);
    assert.equal(call.stdout,'');
  };
  try {
    cli('restaurer',/terminal privé/);
    cli('controler',/terminal privé/);
    assert.ok(!existsSync(lock));
    const cfg=createConfig(trialSite,2);
    writeFileSync(join(dir,'foyer.json'),JSON.stringify(cfg),{mode:0o600});
    mkdirSync(lock);
    cli('sauvegarder',/déjà en cours/);
    assert.ok(existsSync(lock));
    rmSync(lock,{recursive:true});
    cli('restaurer',/dossier privé vide/);
    cli('controler',/terminal privé/);
    assert.ok(!existsSync(lock));
  } finally { rmSync(home,{force:true,recursive:true}); }
});

test('un second parent ne remplace jamais un enfant et garde son propre compte',()=>{
  const cfg=blank(), original=structuredClone(cfg);
  assert.equal(appEnvironment(cfg).PRECEPTEUR_SECOND_PARENT_ID,undefined);
  addSecondParent(cfg);
  const partner=structuredClone(cfg.accounts.parent2);
  assert.notEqual(partner.id,cfg.accounts.parent.id);
  assert.notEqual(partner.password,cfg.accounts.parent.password);
  assert.equal(childCount(cfg),2);
  addChildren(cfg,12);
  addSecondParent(cfg);
  assert.deepEqual(cfg.accounts.parent2,partner);
  assert.deepEqual(cfg.accounts.enfant2,original.accounts.enfant2);
  assert.equal(childCount(cfg),12);
  assert.equal(appEnvironment(cfg).PRECEPTEUR_SECOND_PARENT_ID,partner.id);
  assert.ok(environmentFiles(cfg)['identite.env'].includes('parent2'));
  assert.ok(gateway(template,cfg,()=>'$2a$14$'+'a'.repeat(53)).includes('parent2'));
  changeAccess(cfg,'parent2','suspendre');
  assert.equal(appEnvironment(cfg).PRECEPTEUR_SECOND_PARENT_ID,undefined);
  assert.ok(!environmentFiles(cfg)['identite.env'].includes('parent2'));
  assert.ok(!gateway(template,cfg,()=>'$2a$14$'+'a'.repeat(53)).includes('parent2'));
  changeAccess(cfg,'parent2','reactiver');
  assert.notEqual(cfg.accounts.parent2.password,partner.password);
  assert.equal(cfg.accounts.parent2.id,partner.id);
  assert.deepEqual(cfg.accounts.parent,original.accounts.parent);
  assert.throws(()=>validate({...cfg,accounts:{...cfg.accounts,parent2:cfg.accounts.enfant1}}));
  assert.throws(()=>validate({...cfg,accounts:{...cfg.accounts,parent3:partner}}));
});

test('suspendre le second parent ferme ses droits et ses invitations en attente',t=>{
  const dir=mkdtempSync(join(tmpdir(),'foyer-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const cfg=addSecondParent(blank()), account=cfg.accounts.parent2.id;
  const path=join(dir,'family-sharing.json');
  writeFileSync(path,JSON.stringify({
    grants:[{accountId:account},{accountId:cfg.accounts.parent.id}],
    invitations:[{accountId:account,status:'sent'},{accountId:account,status:'accepted'}],
  }));
  cleanProfile(dir,{account,code:cfg.code,retireParent:true});
  const data=JSON.parse(readFileSync(path,'utf8'));
  assert.ok(data.grants[0].revokedAt);
  assert.equal(data.grants[1].revokedAt,undefined);
  assert.deepEqual(data.invitations.map(i=>i.status),['revoked','accepted']);
});
