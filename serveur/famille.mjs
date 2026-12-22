import { spawnSync } from 'node:child_process';
import { get as httpsGet } from 'node:https';
import { homedir } from 'node:os';
import { dirname, join, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, lstatSync, readFileSync, writeFileSync, mkdirSync, renameSync, readdirSync,
  rmSync, rmdirSync, realpathSync, mkdtempSync, chmodSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { tasks, upkeep } from './entretien.mjs';
import { activeAccounts, addSecondParent, childCount, trialSite, addChildren, caddyImage, compose, createConfig, environmentFiles, gateway, secret, stage, validate, voices } from './services.mjs';

process.umask(0o077);
const root = realpathSync(dirname(dirname(fileURLToPath(import.meta.url))));
const trial = process.argv[2]==='--essai';
if (trial) process.argv.splice(2,1);
const home = join(realpathSync(homedir()),trial?'.precepteur-essai':'.precepteur-maison');
const file = join(home,'foyer.json');
const live = join(home,'installation');
const command = process.argv[2] || 'configurer';
const say = (...args) => console.log(...args.map(value=>trial && typeof value==='string'
  ? value.replaceAll('npm run famille','npm run famille:essai').replaceAll('.precepteur-maison','.precepteur-essai') : value));
const help = [
  'npm run famille                 Choisir les services. Aucun démarrage automatique.',
  'npm run famille -- verifier     Vérifier les fichiers et les réglages hors ligne.',
  'npm run famille -- demarrer     Construire puis ouvrir le site privé en HTTPS.',
  'npm run famille -- acces        Afficher les accès sur ce terminal privé.',
  'npm run famille -- etat         Vérifier les services et la session Codex.',
  'npm run famille -- connecter    Reconnecter Codex après le démarrage.',
  'npm run famille -- deconnecter  Fermer la session Codex utilisée par le site.',
  'npm run famille -- arreter      Arrêter le site en conservant les données.',
  'npm run famille -- sauvegarder Créer une copie chiffrée après arrêt du site.',
  'npm run famille -- controler   Vérifier cette copie avec la phrase secrète.',
  'npm run famille -- restaurer   Récupérer le cartable dans une installation vide.',
  'npm run famille -- renouveler  Remplacer le mot de passe d’un compte.',
  'npm run famille -- suspendre   Suspendre un compte enfant ou le second parent.',
  'npm run famille -- reactiver   Rouvrir cet accès avec un nouveau mot de passe.',
  'npm run famille -- effacer     Supprimer un profil du serveur après confirmation.',
  'Guide pas à pas dans serveur/GUIDE.md.',
].join('\n');

function stop(reason) { throw new Error(reason); }
function terminal() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) stop('Utilisez un terminal privé interactif, sans redirection.');
}
function checkHome(create) {
  const part=relative(root,home);
  if (!part || !(part.startsWith('..') || isAbsolute(part))) stop('Déplacez Précepteur dans un sous-dossier distinct de vos réglages.');
  if (create && !existsSync(home)) mkdirSync(home,{mode:0o700});
  if (!existsSync(home)) stop(trial?'Commencez par npm run famille:essai.':'Commencez par npm run famille.');
  for(const path of [home,file,live]) {
    if (!existsSync(path)) continue;
    const info=lstatSync(path);
    if (!(path===file?info.isFile():info.isDirectory()) || realpathSync(path)!==path ||
        (process.platform!=='win32' && ((info.mode&0o077)!==0 || info.uid!==process.getuid())))
      stop('Le dossier privé ou ses réglages sont partagés ou remplacés. Vérifiez les permissions de .precepteur-maison.');
  }
}
function atomic(path,data,mode=0o600) {
  const temp=path+'.'+secret().slice(0,12);
  writeFileSync(temp,data,{flag:'wx',mode:0o600});
  if (mode!==0o600) chmodSync(temp,mode);
  renameSync(temp,path);
}
function load() {
  if (!existsSync(file)) {
    if (readdirSync(home).some(n=>n!=='.operation')) stop('Réglages absents dans un dossier existant. Restaurez foyer.json pour conserver les profils.');
    return;
  }
  const current=validate(JSON.parse(readFileSync(file,'utf8')));
  if (trial !== (current.host===trialSite)) stop('Installation et mode de lancement différents. Contrôlez le dossier sélectionné.');
  return current;
}
function summary(cfg) {
  say('Site choisi · https://'+cfg.host+' · Accès enfant actifs · '+activeAccounts(cfg).filter(([id])=>id.startsWith('enfant')).length+' sur '+childCount(cfg));
  if(cfg.accounts.parent2) say('Second compte parent · '+(cfg.accounts.parent2.suspended?'suspendu':'prévu, droits gérés dans Parents → Famille'));
  const services = {Claude:cfg.claude, Codex:cfg.codex==='non'?false:cfg.codex, Corrections:cfg.correction,
    ElevenLabs:!!cfg.voix, Rappels:cfg.rappels, Atelier:cfg.atelier, Dictée:cfg.dictee};
  for (const [k,v] of Object.entries(services)) say('  '+k+' · '+(v===true?'oui':v||'non'));
}
async function questions(run) {
  terminal();
  let hide=false;
  const output=new Writable({write(chunk,enc,done){ if (!hide) process.stdout.write(chunk); done(); }});
  const rl=createInterface({input:process.stdin,output,terminal:true,historySize:0});
  rl.on('SIGINT',()=>{ rl.close(); process.exitCode=130; });
  async function ask(label,initial='',mask=false) {
    hide=mask;
    if (mask) process.stdout.write(label+' (saisie masquée) ');
    try { return (await rl.question(mask?'':label+(initial?' ['+initial+']':'')+' ')).trim() || initial; }
    finally { hide=false; if (mask) say(''); }
  }
  async function yes(label,initial=false) {
    for (;;) {
      const answer=(await ask(label+' (oui/non)',initial?'oui':'non')).toLowerCase();
      if (['o','oui','n','non'].includes(answer)) return answer.startsWith('o');
    }
  }
  try { return await run(ask,yes); } finally { rl.close(); }
}

async function setup(previous) {
  say('Serveur familial · Les enfants n’ont besoin d’aucun abonnement.');
  if (trial) say('Essai privé sur cet ordinateur uniquement. Utilisez des profils fictifs. Les appels aux services choisis peuvent consommer vos crédits.');
  else say('Prévoyez Docker Compose, un domaine et un serveur dédié. Vous pouvez choisir les services maintenant et démarrer plus tard.');
  if (previous) summary(previous);
  await questions(async (ask,yes)=>{
    const cfg=previous ?? createConfig(trial?trialSite:await ask('Quel domaine avez-vous réservé à Précepteur ?'),1);
    if (!trial && cfg.host===trialSite) stop('Pour cet ordinateur, utilisez npm run famille:essai.');
    addChildren(cfg,Number(await ask('Combien d’accès enfant au total, y compris les accès suspendus ? Gardez le même numéro pour chaque enfant.',String(childCount(cfg)))));
    if(!cfg.accounts.parent2 && await yes('Prévoir un deuxième compte parent pour partager le cartable entre deux maisons ?')) {
      addSecondParent(cfg);
      say('Ce compte aura besoin de votre invitation dans Parents → Famille. Elle donne accès à tous les enfants.');
    }
    say('\nPréparer les leçons');
    cfg.claude=await yes(trial?'Activer le MCP local pour un client sur cet ordinateur ? Claude à distance ne pourra pas le joindre.':'Autoriser le connecteur Claude avec relecture parentale ? Les documents confiés à Claude sont traités par Anthropic.',cfg.claude);
    if (await yes('Générer les voix des contenus pédagogiques autorisés avec vos crédits ElevenLabs ?',!!cfg.voix)) {
      const key=await ask('Clé API ElevenLabs limitée à la synthèse vocale'+(cfg.voix?' (Entrée pour conserver)':''),'',true) || cfg.voix?.key;
      if (!key || !/^[\w.-]{16,256}$/.test(key)) stop('Clé ElevenLabs manquante ou de format incorrect.');
      cfg.voix={key,fr:voices(await ask('Identifiant de voix française',cfg.voix?.fr)),
        en:voices(await ask('Identifiant de voix anglaise',cfg.voix?.en))};
    } else cfg.voix=null;
    say('\nCréer avec Piko et corriger des réponses');
    say('Codex enverra à OpenAI les idées ou exercices autorisés. Pour une utilisation automatisée, privilégiez l’API facturée séparément. Vérifiez votre accès au modèle gpt-6.3-astra.');
    cfg.codex=(await ask('Quelle connexion Codex ? non, api ou chatgpt',cfg.codex)).toLowerCase();
    if (!['non','api','chatgpt'].includes(cfg.codex)) stop('Choisissez non, api ou chatgpt.');
    cfg.correction=cfg.codex!=='non' && await yes('Permettre aussi la correction des réponses et photos autorisées par le parent et le règlement ?',cfg.correction);
    cfg.atelier=await yes('Activer l’Atelier de programmation local ? Le téléchargement fait plusieurs Go. Prévoyez 8 Go de mémoire ou plus.',cfg.atelier);
    say('\nSur les appareils');
    cfg.rappels=await yes('Proposer les rappels via le service de notifications du navigateur ?',cfg.rappels);
    cfg.dictee=await yes('Proposer la dictée ? Le navigateur peut transmettre la voix à son fournisseur.',cfg.dictee);
    validate(cfg); summary(cfg);
    if (!await yes('Enregistrer ces réglages privés sur cet ordinateur ?')) return say('Aucun changement enregistré.');
    atomic(file,JSON.stringify(cfg,null,2)+'\n');
    say('Choix enregistrés dans ~/.precepteur-maison. Le site en cours reste inchangé.');
    say('Lancez npm run famille -- verifier, puis npm run famille -- demarrer quand vous serez prêt.');
  });
}

function docker(args,{cwd=home,input,quiet=false,optional=false}={}) {
  const result=spawnSync('docker',args,{cwd,input,encoding:'utf8',
    stdio:[input===undefined?'inherit':'pipe',quiet?'pipe':'inherit',quiet?'pipe':'inherit']});
  if (result.status===0) return quiet?result.stdout.trim():true;
  if (optional) return false;
  if (result.error?.code==='ENOENT') stop('Docker est introuvable. Installez Docker avec Compose sur le serveur et relancez cette commande.');
  stop('Docker n’a pas terminé cette étape. Vérifiez Docker Compose, l’espace libre et les messages précédents.');
}
const dc=(dir,cfg,args,opts)=>docker(['compose','--project-name',cfg.project,'-f','compose.json',...args],{...opts,cwd:dir});
function configured(dir,cfg) {
  atomic(join(dir,'compose.json'),JSON.stringify(compose(cfg),null,2));
  for (const [name,text] of Object.entries(environmentFiles(cfg))) atomic(join(dir,name),text);
  if(cfg.codex!=='non') atomic(join(dir,'piko'),cfg.piko,0o444);
  if(cfg.atelier) atomic(join(dir,'atelier_codex'),cfg.local,0o444);
}
function verifyPackage() {
  const result=spawnSync(process.execPath,['demarrer.mjs','--verifier'],{cwd:root,stdio:'inherit'});
  if(result.status!==0) stop('Vérification interrompue. Repartez de la distribution vierge.');
}
async function codex(dir,cfg,action) {
  if(cfg.codex==='non') stop('Activez Codex dans les réglages, puis redémarrez le site.');
  const run=(args,opts)=>dc(dir,cfg,['run','--rm','--no-deps','-T','piko-codex','codex',...args],opts);
  if(action==='deconnecter') {
    if (!await questions((ask,yes)=>yes('Fermer la session Codex du site et interrompre les futures demandes ?'))) return;
    run(['logout']);
    return say('Session fermée. Décochez Codex puis appliquez le réglage pour retirer le service.');
  }
  const login=()=>run(['login','status'],{optional:true,quiet:true})!==false;
  if(action==='etat') return say(login()?'Codex · session présente, modèle et crédit à vérifier avec un essai.':'Codex · connexion à vérifier.');
  if(action!=='connecter' && login()) return;
  if(action==='initial' && !await questions((ask,yes)=>yes('Connecter Codex maintenant ? Choisissez non pour continuer sans cette option.',true)))
    return false;
  terminal();
  if(cfg.codex==='api') {
    const key=await questions(ask=>ask('Clé API OpenAI dédiée au foyer','',true));
    if(!/^sk-[A-Za-z0-9_-]{16,512}$/.test(key)) stop('Format de clé API OpenAI incorrect.');
    run(['login','--with-api-key'],{input:key+'\n',quiet:true});
  } else {
    say('Validez uniquement sur le site officiel OpenAI avec votre compte. Gardez le code pour vous.');
    run(['login','--device-auth']);
  }
  if(!login()) stop('Connexion Codex non confirmée. Réessayez depuis votre terminal privé.');
  say('Session Codex présente. Aucun exercice envoyé.');
}
// Utiliser uniquement la racine de cet essai, sans modifier la confiance système.
async function verifyTrial(cfg) {
  if(!trial || cfg.host!==trialSite) stop('Cette vérification est réservée à l’essai local.');
  const ca=dc(live,cfg,['exec','-T','entree','cat','/data/caddy/pki/authorities/local/root.crt'],{quiet:true});
  if(!ca.startsWith('-----BEGIN CERTIFICATE-----')) stop('Le certificat local est indisponible.');
  const status=account=>new Promise((resolve,reject)=>{
    const req=httpsGet('https://'+trialSite+'/api/famille/moi?essai=1',{
      ca, family:4, agent:false, timeout:8000,
      ...(account?{auth:account+':'+cfg.accounts[account].password}:{}),
    },response=>{
      let text='';
      response.setEncoding('utf8');
      response.on('data',ch=>{ if(text.length<4096) text+=ch; });
      response.on('error',reject);
      response.on('end',()=>{
        if(!account) return resolve(response.statusCode===401);
        try {
          const info=JSON.parse(text);
          resolve(response.statusCode===200 && info.identity===true &&
            (info.canClaim===true || info.adult?.responsible===true)===(account==='parent'));
        } catch {resolve(false);}
      });
    });
    req.on('timeout',()=>req.destroy(new Error('Le site local ne répond pas.')));
    req.on('error',reject);
  });
  for (const account of [null,...activeAccounts(cfg).map(([name])=>name)]) {
    if(!await status(account)) stop('Accès familial non confirmé. Contrôlez les services avant de poursuivre.');
  }
  atomic(join(home,'essai.crt'),ca+'\n');
  say('HTTPS local vérifié. Accès anonyme refusé, responsable et comptes enfant reconnus.');
}

async function prepare(cfg,start) {
  verifyPackage();
  summary(cfg);
  if(start && !await questions((ask,yes)=>yes(trial?'Ouvrir le site d’essai uniquement sur https://'+trialSite+' ?':'Ouvrir le site privé sur '+cfg.host+' via les ports 80 et 443 et appliquer ces choix ?')))
    return say('Le site n’a pas été modifié.');
  const dir=mkdtempSync(join(home,'.preparation-'));
  try {
    stage(root,join(dir,'sources'));
    chmodSync(join(dir,'sources/porte.mjs'),0o444);
    configured(dir,cfg);
    dc(dir,cfg,['config','--quiet']);
    if(!start) return say('Composition valide. Aucun compte contacté. Le domaine, Docker et vos abonnements seront à confirmer au démarrage.');
    docker(['info','--format','{{.ServerVersion}}'],{quiet:true});
    const template=readFileSync(join(root,'serveur/Caddyfile'),'utf8');
    const config=gateway(template,cfg,password=>docker(['run','--rm','-i',caddyImage,'caddy','hash-password'],{input:password+'\n',quiet:true}));
    atomic(join(dir,'Caddyfile'),config);
    dc(dir,cfg,['run','--rm','--no-deps','-T','entree','caddy','validate','--config','/etc/caddy/Caddyfile'],{quiet:true});
    dc(dir,cfg,['build','--pull']);
    if(cfg.atelier) dc(dir,cfg,['run','--rm','--no-deps','-T','telecharger']);
    if(cfg.codex!=='non') {
      let postpone;
      try { postpone=(await codex(dir,cfg,'initial'))===false; }
      catch (error) {
        if (!await questions((ask,yes)=>yes('La session Codex n’est pas confirmée. Démarrer sans Piko assisté ni corrections IA pour le moment ?'))) throw error;
        postpone=true;
      }
      if(postpone) {
        cfg={...cfg,codex:'non',correction:false};
        configured(dir,cfg);
        rmSync(join(dir,'piko'),{force:true});
        say('Codex reste prévu pour le prochain démarrage. Aucun exercice ne lui sera envoyé pendant cette session.');
      }
    }
    atomic(join(dir,'etat.json'),JSON.stringify({project:cfg.project,codex:cfg.codex,generation:cfg.generation}));
    const old=join(home,'.precedente-'+secret().slice(0,12));
    if(existsSync(live)) renameSync(live,old);
    try { renameSync(dir,live); }
    catch (error) { if(existsSync(old)) renameSync(old,live); throw error; }
    if(existsSync(old)) rmSync(old,{recursive:true});
    dc(live,cfg,['up','-d','--wait','--wait-timeout','180','--remove-orphans','--force-recreate']);
    if(trial) {
      await verifyTrial(cfg);
      say('Site d’essai limité à https://'+trialSite+'. Autorité dédiée dans ~/.precepteur-essai/essai.crt. Voir serveur/GUIDE.md pour le navigateur.');
    }
    else say('Services démarrés. Vérifiez https://'+cfg.host+' après émission du certificat.');
    say('Affichez les codes avec npm run famille -- acces puis ouvrez /parents/famille avec le compte parent.');
  } finally { rmSync(dir,{recursive:true,force:true}); }
}
async function main() {
  if (['aide','-h','--help'].includes(command)) return say(help);
  if (![...tasks,'configurer','acces','verifier','demarrer','arreter','etat','connecter','deconnecter'].includes(command) || process.argv.length>3)
    stop(help);
  if (command==='configurer') terminal();
  checkHome(['configurer','restaurer','controler'].includes(command));
  const lock=join(home,'.operation');
  try { mkdirSync(lock,{mode:0o700}); }
  catch(error) {
    if(error.code==='EEXIST') stop('Une opération est déjà en cours. Voir serveur/GUIDE.md si elle a été interrompue.');
    throw error;
  }
  try { return await execute(load()); }
  finally { rmdirSync(lock); }
}
async function execute(cfg) {
  if(tasks.includes(command)) {
    if(!cfg && !['controler','restaurer'].includes(command)) stop('Configurez votre foyer avant cette opération.');
    return upkeep({command,cfg,home,root,trial,questions,say,save:next=>atomic(file,JSON.stringify(next,null,2))});
  }
  if (command==='configurer') return setup(cfg);
  if (!cfg) stop(trial?'Commencez par npm run famille:essai.':'Commencez par npm run famille.');
  if (command==='acces') {
    terminal();
    if (!await questions((ask,yes)=>yes('Afficher les mots de passe et le code famille ici, à l’abri des regards ?'))) return;
    for(const [name,a] of activeAccounts(cfg)) say(name+' · '+a.password);
    say('Code famille réservé au responsable · '+cfg.code);
    if(cfg.accounts.parent2 && !cfg.accounts.parent2.suspended)
      say('Donnez uniquement le mot de passe de parent2 à l’autre adulte, séparément du lien créé dans Parents → Famille.');
    return;
  }
  if (command==='verifier' || command==='demarrer') return prepare(cfg,command==='demarrer');
  const state=join(live,'etat.json');
  if(!existsSync(state)) stop(trial?'Lancez npm run famille:essai -- demarrer.':'Aucune installation active trouvée. Lancez npm run famille -- demarrer.');
  const active=JSON.parse(readFileSync(state,'utf8'));
  if(active.project!==cfg.project) stop('Installation différente. Vérifiez votre sauvegarde privée.');
  if(command==='arreter') return dc(live,cfg,['down','--remove-orphans']);
  if(active.generation!==cfg.generation) stop('Le cartable a changé. Relancez la commande demarrer.');
  if(command==='etat') {
    const changed=JSON.stringify(compose(cfg))!==JSON.stringify(JSON.parse(readFileSync(join(live,'compose.json'),'utf8'))) ||
      Object.entries(environmentFiles(cfg)).some(([name,text])=>readFileSync(join(live,name),'utf8')!==text);
    if(changed) say('Des réglages attendent le prochain démarrage. Voici les services actuellement installés.');
    dc(live,cfg,['ps','--format','table {{.Service}}\t{{.Status}}']);
    if(trial) await verifyTrial(cfg);
    if(active.codex==='non') return say(cfg.codex==='non'?'Codex désactivé sur le site installé.':'Connexion Codex en attente. Relancez npm run famille -- demarrer pour la valider.');
  }
  return codex(live,active,command);
}
main().catch(error=>{
  console.error(error instanceof SyntaxError || error.code ? 'Opération interrompue. Vérifiez les fichiers privés et leurs permissions.' : error.message);
  process.exitCode=1;
});
