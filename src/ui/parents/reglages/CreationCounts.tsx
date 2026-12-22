'use client';
import { useEffect, useState } from 'react';
import { gameKey, isIsland } from '@/engines/piko/game';
import { listProjects } from '@/stores/projects';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { browserLocalStorage, childStorageKey, CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { unwrittenValue } from '@/stores/storageHealth';
import { espaceAtelier } from '@/ui/atelier-codex/identite';
import { lireAtelier } from '@/ui/atelier-codex/journal';

// Une ligne par profil, sans charger de titre ni de code dans la vue parent.
export function CreationCounts({id}:{id:string}) {
  const space=useFamilyStore(state=>{
    const child=state.profiles.find(p=>p.id===id);
    return child ? espaceAtelier(child) : null;
  });
  const active=useFamilyStore(s=>s.activeProfileId===id);
  const [inventory,setInventory]=useState('');
  useEffect(()=>{
    let current=0;
    async function read() {
      const job=++current;
      if (!space) return;
      let piko='à vérifier', studio='à vérifier', codex='à vérifier';
      try {
        const key=childStorageKey(CHILD_STORAGE_KEYS.outils,id);
        const disk=browserLocalStorage();
        if (disk) {
          const raw=unwrittenValue(key) ?? disk.getItem(key);
          const island=raw ? JSON.parse(raw)?.state?.drafts?.[gameKey] : undefined;
          piko = island===undefined ? '0' : isIsland(island) ? '1' : 'à vérifier';
        }
      } catch { /* Une lecture impossible ne veut pas dire zéro création. */ }
      try { codex=String(lireAtelier(space).length); } catch { /* garder à vérifier */ }
      try { studio=String((await listProjects(id)).length); } catch { /* garder à vérifier */ }
      if (current===job) setInventory('Déjà dans la sauvegarde : île de Piko ('+piko+'). À copier à part : projets du Studio ('+studio+') et de l’Atelier Codex ('+codex+').');
    }
    void read();
    window.addEventListener('focus',read);
    return ()=>{current++;window.removeEventListener('focus',read);};
  },[id,space]);
  return <p className="text-sm text-ink-soft">{inventory || 'Lecture des créations…'}{' '}
    {active && <a className="tap inline-flex items-center font-semibold underline" href="/moi/projets">Ouvrir Mes projets</a>}
  </p>;
}
