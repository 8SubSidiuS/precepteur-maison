import { readFileSync, readdirSync } from 'node:fs';
import { activeAccounts, changeAccess, trialSite, validate } from './services.mjs';
import { backupPath, cold, exportVolume, freshConfig, importVolume, maintain, nextVolume,
  readBackup, removePrevious, seal } from './archives.mjs';

export const tasks=['sauvegarder','controler','restaurer','renouveler','suspendre','reactiver','effacer'];
export async function upkeep({command,cfg,home,root,trial,questions,say,save}) {
  const instructions=readFileSync(new URL('./profils.mjs',import.meta.url),'utf8');
  if(['sauvegarder','controler','restaurer'].includes(command)) {
    const creating=command==='sauvegarder';
    if(command==='restaurer'&&(cfg||readdirSync(home).some(n=>n!=='.operation')))
      throw Error('Restauration uniquement dans un dossier privé vide. Conservez votre installation actuelle.');
    if(creating) cold(cfg);
    const {path,phrase}=await questions(async ask=>{
      say('Copie chiffrée des réglages et du cartable. Conservez la phrase séparément. Elle ne peut pas être récupérée.');
      const path=backupPath(await ask('Chemin complet du fichier .pfoyer'),root,home);
      const phrase=await ask('Phrase secrète de la copie','',true);
      if(creating&&phrase!==await ask('Confirmez votre phrase','',true)) throw Error('Les deux phrases diffèrent.');
      return {path,phrase};
    });
    if(creating) await seal(path,cfg,phrase,()=>exportVolume(cfg));
    const result=await readBackup(path,phrase,command!=='restaurer'?undefined:async (original,source)=>{
      if(trial!==(original.host===trialSite)) throw Error('Les essais et les installations familiales sont séparés.');
      const restored=freshConfig(original);
      if(!await questions((ask,yes)=>yes('Restaurer le foyer '+restored.host+' dans un volume neuf sans le démarrer ?')))
        throw Error('Restauration annulée.');
      await importVolume(restored,source,()=>save(restored));
    });
    if(command==='restaurer') return say('Cartable restauré, site arrêté. Vérifiez les accès avant de démarrer. Reconnectez Codex si nécessaire.');
    say('Copie chiffrée vérifiée · '+result.created+'. Les fichiers propres aux navigateurs restent à exporter.');
    return;
  }
  const hasData=cold(cfg,command==='effacer'||!!cfg.generation||readdirSync(home).includes('installation'));
  const next=hasData?nextVolume(cfg):structuredClone(cfg);
  // Les réglages et les comptes de la copie sont modifiés indépendamment.
  next.accounts=structuredClone(cfg.accounts);
  let input;
  if(command==='effacer') {
    const list=maintain(cfg,instructions,{list:true,code:cfg.code});
    if(!list.length) return say('Aucun profil collectif à retirer.');
    const choice=await questions(async ask=>{
      list.forEach((p,i)=>say((i+1)+' · '+p.name));
      const child=list[Number(await ask('Numéro du profil à effacer du serveur'))-1];
      if(!child) throw Error('Aucun profil sélectionné.');
      say('Cette action supprime son travail, ses copies identifiées et ses liens sur ce serveur. Les accès associés seront suspendus.');
      say('Les appareils, anciennes archives, copies non attribuées et services externes restent à vérifier séparément.');
      return await ask('Tapez EFFACER '+child.key+' pour confirmer la suppression de '+child.name)==='EFFACER '+child.key ?child.key:null;
    });
    if(!choice) return say('Aucun changement.');
    input={child:choice,code:cfg.code};
  } else {
    const name=await questions(async (ask,yes)=>{
      for(const [id,a] of Object.entries(cfg.accounts)) say(id+(a.suspended?' · suspendu':' · actif'));
      const id=await ask('Accès à modifier, par exemple enfant1');
      changeAccess(next,id,command);
      return await yes('Confirmer « '+command+' » pour '+id+' ? L’ancien mot de passe sera inutilisable.')?id:null;
    });
    if(!name) return say('Aucun changement.');
    input={account:cfg.accounts[name].id,code:cfg.code,retireParent:name==='parent2' && command==='suspendre'};
  }
  let report;
  if(hasData) {
    await importVolume(next,()=>exportVolume(cfg),async()=>{
      report=maintain(next,instructions,input);
      if(input.child) {
        for(const [id,a] of activeAccounts(next)) if(report.accounts.includes(a.id)) changeAccess(next,id,'suspendre');
      }
      save(validate(next));
    });
    try {removePrevious(cfg);}
    catch {throw Error('Changement enregistré. L’ancien volume est toujours présent. Faites vérifier sa suppression avant de continuer.');}
  } else save(next);
  if(report?.unlinked) say('Des copies sans destinataire restent à contrôler dans Parents → Sauvegarde.');
  say('Modification enregistrée. Démarrez à nouveau le site avec la même version ou une version compatible.');
  if(command==='renouveler'||command==='reactiver') say('Retrouvez le nouvel accès avec npm run famille -- acces.');
}
