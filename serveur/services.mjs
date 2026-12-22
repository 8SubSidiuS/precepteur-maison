import { createECDH, randomBytes, randomUUID, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, writeFileSync, lstatSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';

export const trialSite = 'localhost:38443';
export const options = ['claude', 'correction', 'atelier', 'rappels', 'dictee'];
export const caddyImage = 'caddy:2.11.9-alpine';
export const model = 'qwen3:4b-instruct-2507-q4_K_M';
export const secret = () => randomBytes(32).toString('hex');
const account = () => ({ id: randomUUID(), password: randomBytes(18).toString('base64url') });
const fail = message => { throw new Error(message); };

export function domain(input) {
  const name = input.toLowerCase().trim().replace(/^https:\/\//, '').replace(/\/$/, '');
  if (name===trialSite) return name;
  if (name.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(name) ||
      /(?:^|\.)(?:localhost|local|internal|onion)$/.test(name))
    fail('Indiquez un domaine comme ecole.example.org, sans chemin ni numéro de port.');
  return name;
}
export const childCount=cfg=>Object.keys(cfg.accounts).filter(name=>/^enfant[0-9]+$/.test(name)).length;
export function addSecondParent(cfg) {
  validate(cfg);
  if (!cfg.accounts.parent2) cfg.accounts.parent2=account();
  return validate(cfg);
}
export function addChildren(config, count) {
  const existing = childCount(config);
  if (!Number.isInteger(count) || count < Math.max(1, existing) || count > 12)
    fail('Gardez les accès existants. Indiquez de 1 à 12 accès enfant.');
  for (let i=existing+1; i<=count; i++) config.accounts['enfant'+i] = account();
}

export function createConfig(host, count) {
  const vapid = createECDH('prime256v1');
  vapid.generateKeys();
  const cfg = {
    version: 1, project: 'famille-'+secret().slice(0,16), host: domain(host),
    accounts: { parent: account() }, code: randomBytes(18).toString('base64url'),
    key: secret(), piko: secret(), local: secret(),
    push: Buffer.from(vapid.getPrivateKey('hex').padStart(64, '0'), 'hex').toString('base64url'),
    ...Object.fromEntries(options.map(name => [name,false])), codex: 'non', voix: null,
  };
  addChildren(cfg,count);
  return cfg;
}

export const activeAccounts=cfg=>Object.entries(cfg.accounts).filter(([,a])=>!a.suspended);
export function changeAccess(cfg,name,action) {
  validate(cfg);
  if (!Object.hasOwn(cfg.accounts,name)) fail('Accès inconnu.');
  const a=cfg.accounts[name];
  if (action==='suspendre' && name!=='parent' && !a.suspended) a.suspended=true;
  else if(action==='reactiver' && a.suspended) delete a.suspended;
  else if(action!=='renouveler' || a.suspended) fail('Cette opération ne convient pas à cet accès.');
  a.password=account().password;
  return validate(cfg);
}

export function voices(input) {
  const ids = input.trim().split(',').map(id=>id.trim());
  if (!ids.length || ids.length>8 || ids.some(id => !/^[A-Za-z0-9]{20}$/.test(id)))
    fail('Copiez un identifiant de voix de 20 lettres et chiffres. Séparez plusieurs identifiants par des virgules.');
  return ids.join(',');
}

export function validate(cfg) {
  const invalid = () => fail('Réglages incomplets ou incorrects. Restaurez votre copie privée avant de continuer.');
  if (cfg?.version!==1 || (cfg.generation!==undefined && !/^[0-9a-f]{16}$/.test(cfg.generation)) || !/^famille-[a-f0-9]{16}$/.test(cfg.project) ||
      cfg.host!==domain(cfg.host) || !/^[A-Za-z0-9_-]{24}$/.test(cfg.code) ||
      ![cfg.key,cfg.piko,cfg.local].every(k=>/^[a-f0-9]{64}$/.test(k)) ||
      !/^[A-Za-z0-9_-]{43}$/.test(cfg.push) || options.some(k=>typeof cfg[k]!=='boolean') ||
      !['non','chatgpt','api'].includes(cfg.codex) || (cfg.correction && cfg.codex==='non')) invalid();
  const children=childCount(cfg);
  const members=['parent',...Array.from({length:children},(_,i)=>'enfant'+(i+1))];
  if(Object.hasOwn(cfg.accounts,'parent2')) members.push('parent2');
  if(children<1 || children>12 || members.length!==Object.keys(cfg.accounts).length) invalid();
  const used = new Set();
  for(const name of members){
    const a=cfg.accounts[name];
    if (!a || (a.suspended!==undefined && (a.suspended!==true || name==='parent')) || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(a.id) ||
        !/^[A-Za-z0-9_-]{24}$/.test(a.password) || used.has(a.id) || used.has(a.password)) invalid();
    used.add(a.id); used.add(a.password);
  }
  if (cfg.voix!==null && (!/^[\w.-]{16,256}$/.test(cfg.voix.key) ||
      voices(cfg.voix.fr)!==cfg.voix.fr || voices(cfg.voix.en)!==cfg.voix.en)) invalid();
  return cfg;
}

function slots(value) {
  const ids = voices(value).split(',');
  return Array.from({length:8},(_,i) => ids[i%ids.length]).join(',');
}
export function appEnvironment(cfg) {
  validate(cfg);
  const env = {
    PRECEPTEUR_SYNC_DIR:'/data/sync', PRECEPTEUR_SYNC_CODE:cfg.code,
    PRECEPTEUR_AGENT_ORIGIN:'https://'+cfg.host, PRECEPTEUR_PORTE_ASSERTION_KEY:cfg.key,
    PRECEPTEUR_INITIAL_OWNER_ACCOUNT_ID:cfg.accounts.parent.id,
    PRECEPTEUR_FAMILLE_CLAUDE:cfg.claude?'1':'0',
  };
  if (cfg.voix) Object.assign(env,{
    ELEVENLABS_API_KEY:cfg.voix.key, PRECEPTEUR_FRENCH_VOICES:slots(cfg.voix.fr),
    PRECEPTEUR_ENGLISH_VOICES:slots(cfg.voix.en), PRECEPTEUR_ENGLISH_AUDIO_VOICE_ID:cfg.voix.en.split(',')[0],
  });
  if(cfg.accounts.parent2 && !cfg.accounts.parent2.suspended) env.PRECEPTEUR_SECOND_PARENT_ID=cfg.accounts.parent2.id;
  if (cfg.rappels) {
    const vapid = createECDH('prime256v1');
    vapid.setPrivateKey(Buffer.from(cfg.push,'base64url'));
    Object.assign(env, { PRECEPTEUR_NOTIFICATIONS:'1', PRECEPTEUR_VAPID_SUBJECT:env.PRECEPTEUR_AGENT_ORIGIN,
      PRECEPTEUR_VAPID_PRIVATE:cfg.push, PRECEPTEUR_VAPID_PUBLIC:vapid.getPublicKey('base64url') });
  }
  if (cfg.codex!=='non') env.PRECEPTEUR_PIKO_CODEX='1';
  if (cfg.correction) env.PRECEPTEUR_CORRECTION_CODEX='1';
  if (cfg.atelier) env.PRECEPTEUR_ATELIER_CODEX='1';
  return env;
}

export function gateway(template,cfg,hash) {
  validate(cfg);
  const users = activeAccounts(cfg).map(([name, a])=>{
    const encoded = hash(a.password);
    if (!/^\$2[aby]\$\d\d\$[./a-zA-Z0-9]{53}$/.test(encoded)) fail('Impossible de protéger les accès.');
    return name+' '+encoded;
  });
  // La politique HSTS de localhost affecterait les autres sites de cet ordinateur.
  if (cfg.host===trialSite) template=template.replace('DOMAINE {','DOMAINE {\n\ttls internal')
    .replace(/^[ \t]*Strict-Transport-Security[^\n]*\n/m,'');
  return template.replace(/# debut-claude[\s\S]*?# fin-claude/, m=>cfg.claude?m:'')
    .replace('DOMAINE',cfg.host).replace('COMPTES',()=>users.join('\n\t\t\t'));
}

// Les fichiers de configuration et les sauvegardes ne font jamais partie des contextes Docker.
export function stage(root, target) {
  root=realpathSync(root);
  const manifest=JSON.parse(readFileSync(join(root,'inventaire.json'),'utf8'));
  mkdirSync(target,{mode:0o700});
  const outputs=new Map();
  const variants=new Map();
  for (const [file,digest] of Object.entries(manifest)) {
    const source=resolve(root,file);
    if (file.split('/').some(s=>['','.','..'].includes(s)) || /[\\:]/.test(file) ||
        !lstatSync(source).isFile() || realpathSync(source)!==source)
      fail('Chemin inattendu dans la distribution.');
    const data=readFileSync(source);
    if (createHash('sha256').update(data).digest('hex')!==digest)
      fail('Fichier modifié. Repartez de l’archive vérifiée.');
    if (file.startsWith('serveur/edition/')) {
      variants.set(file,data);
      continue;
    }
    if (/^serveur\/(piko|atelier-codex)\//.test(file) || file==='serveur/porte.mjs')
      outputs.set(file.slice(8),data);
    else if (file==='serveur/Dockerfile') outputs.set('app/Dockerfile',data);
    else if (!file.startsWith('serveur/')) outputs.set('app/'+file, data);
  }
  for(const [name,data] of variants) {
    const dest='app/'+name.slice('serveur/edition/'.length,-3);
    if (!name.endsWith('.in') || !outputs.has(dest)) fail('Variante de serveur inconnue.');
    outputs.set(dest,data);
  }
  for (const [dest,data] of outputs) {
    const file=join(target,dest);
    mkdirSync(dirname(file),{recursive:true});
    writeFileSync(file,data,{flag:'wx',mode:0o444});
  }
}

const common = {
  restart:'unless-stopped', init:true, security_opt:['no-new-privileges:true'],
  logging:{driver:'json-file',options:{'max-size':'2m','max-file':'3'}},
};
const isolated = {
  ...common, read_only:true, cap_drop:['ALL'], mem_limit:'384m', cpus:0.8, pids_limit:96,
  tmpfs:['/tmp:rw,noexec,nosuid,nodev,size=48m,mode=1777'],
};
// Sonde locale sans jeton, sans appel de modèle et sans exercice.
const probe = (port,status) => ({
  test:['CMD','node','-e',"fetch('http://127.0.0.1:"+port+"/').then(r=>process.exit(r.status==="+status+"?0:1))"],
  interval:'30s',timeout:'6s',retries:3,start_period:'20s',
});
const link = name => './'+name+':/run/secrets/'+name+':ro';
export function compose(cfg) {
  validate(cfg);
  const app = {
    ...common, cap_drop:['ALL'], build:{context:'./sources/app',args:{NEXT_PUBLIC_DICTEE:cfg.dictee?'oui':'non'}},
    networks:['site','sortie'], volumes:['cartable:/data/sync'], env_file:['./app.env'],
    healthcheck:{test:['CMD','node','-e',"fetch('http://127.0.0.1:3000/api/sync/status').then(r=>process.exit(r.ok?0:1))"],
      interval:'30s',timeout:'8s',retries:4,start_period:'20s'},
  };
  const services = {
    'precepteur-app':app,
    identite:{...isolated,healthcheck:probe(8793,403),image:'node:24-alpine',user:'1001:1001',networks:['identites'],
      volumes:['./sources/porte.mjs:/porte.mjs:ro'],command:['node','/porte.mjs'],env_file:['./identite.env']},
    entree:{...common,image:caddyImage,networks:['site','identites','https'],ports:cfg.host===trialSite?['127.0.0.1:38443:38443']:['80:80','443:443'],
      depends_on:{'precepteur-app':{condition:'service_healthy'},identite:{condition:'service_healthy'}},
      volumes:['./Caddyfile:/etc/caddy/Caddyfile:ro','certificats:/data','caddy:/config']},
  };
  const networks = {site:{internal:true},identites:{internal:true},sortie:{},https:{}};
  const volumes = {cartable:{},certificats:{},caddy:{}};
  if(cfg.generation) volumes.cartable.name=cfg.project+'_cartable_'+cfg.generation;
  if(cfg.codex!=='non') {
    const session='session_'+cfg.codex;
    volumes[session]={};
    networks.piko={internal:true};
    networks.openai={};
    app.networks.push('piko');
    app.volumes.push(link('piko'));
    services['piko-codex']={...isolated,healthcheck:probe(8791,404),build:'./sources/piko',
      environment:{CODEX_HOME:'/session',FAMILLE_CODEX_AUTH:cfg.codex,HOME:'/tmp'},
      volumes:[link('piko'),session+':/session'],networks:['piko','openai']};
  }
  if(cfg.atelier) {
    networks.atelier={internal:true};
    networks.inference={internal:true};
    volumes.poids={};
    app.networks.push('atelier');
    app.volumes.push(link('atelier_codex'));
    services['atelier-codex']={...isolated,healthcheck:probe(8788,404),build:'./sources/atelier-codex',
      volumes:[link('atelier_codex')],networks:['atelier','inference']};
    const ollama = {image:'ollama/ollama:0.40.18',environment:{OLLAMA_MODELS:'/weights',OLLAMA_NO_CLOUD:'1',
      OLLAMA_HOST:'0.0.0.0:11434',OLLAMA_NUM_PARALLEL:'1',OLLAMA_MAX_LOADED_MODELS:'1',
      OLLAMA_CONTEXT_LENGTH:'8192',OLLAMA_KEEP_ALIVE:'3m',HOME:'/tmp'}};
    services.modele={...isolated,...ollama,
      healthcheck:{test:['CMD','ollama','show',model],interval:'60s',timeout:'10s',retries:2,start_period:'25s'},
      networks:['inference'],volumes:['poids:/weights:ro'],
      mem_limit:'4608m',cpus:2.5,pids_limit:192,tmpfs:['/tmp:rw,nosuid,nodev,size=384m']};
    // Uniquement pendant le téléchargement, sans accès à l'application ou à ses données.
    services.telecharger={...ollama,profiles:['installation'],volumes:['poids:/weights'],entrypoint:['/bin/sh','-ec'],
      command:['ollama serve >/dev/null 2>&1 & sleep 3; ollama show '+model+' >/dev/null 2>&1 || ollama pull '+model]};
  }
  if (cfg.host===trialSite) {
    for(const entry of Object.values(services)) if(entry.restart) entry.restart='no';
  }
  return {name:cfg.project,services,networks,volumes};
}

export function environmentFiles(cfg) {
  const values = Object.entries(appEnvironment(cfg));
  const ids = Object.fromEntries(activeAccounts(cfg).map(([name,value])=>[name,value.id]));
  return {
    'app.env':values.map(([k,v])=> k+'='+v+'\n').join(''),
    'identite.env':"COMPTES='"+JSON.stringify(ids)+"'\nCLE="+cfg.key+'\n',
  };
}
