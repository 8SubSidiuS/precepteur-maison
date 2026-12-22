'use client';
import { useEffect, useState } from 'react';
import { gameKey, isIsland } from '@/engines/piko/game';
import { browserSessionStorage } from '@/stores/storageKeys';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { espaceAtelierActif } from '@/ui/atelier-codex/identite';
import { estCleAtelier, lireAtelier } from '@/ui/atelier-codex/journal';
import { cleAtelier, type ProjetCodex } from '@/ui/atelier-codex/stockage';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { Button, ButtonLink } from '@/ui/kit';
import { archiveLimit, collectCreations, parseCreations, restoreCreations, sameOwner, type Creations } from './creationArchive';
import { downloadProject } from './files';
import { errorMessage } from '@/shared/errorMessage';

type Props = {owner:string;ids:string[];disabled:boolean;reload:()=>void};
export function CreationShelf(props:Props) {
  const space=useFamilyStore(espaceAtelierActif);
  return space && <Shelf key={space} {...props} space={space}/>;
}

function Shelf({owner,space,ids,disabled,reload}:Props & {space:string}) {
  const island=useToolDraftStore(s=>s.drafts[gameKey]);
  const [code,setCode]=useState<ProjetCodex[]|null>();
  const [message,tell]=useState('');
  const [preview,show]=useState<Creations>();
  const [busy,write]=useState(false);
  useEffect(()=>{
    function read() {
      try { setCode(lireAtelier(space)); } catch { setCode(null); }
    }
    function onStorage(e:StorageEvent) { if (estCleAtelier(space,e.key)) read(); }
    read();
    window.addEventListener('storage',onStorage);
    window.addEventListener('focus',read);
    return ()=>{ window.removeEventListener('storage',onStorage); window.removeEventListener('focus',read); };
  },[space]);
  const locked=busy || disabled || !code || (island!==undefined && !isIsland(island));
  async function run(action:()=>Promise<void>) {
    if (locked || !sameOwner(owner,space)) return;
    write(true); tell('');
    try { await action(); }
    catch (e) { tell(errorMessage(e, 'La copie n’a pas marché. Rien n’a été perdu. Réessaie.')); }
    finally { write(false); }
  }
  const canExport = ids.length > 0 || !!code?.length || isIsland(island);
  return <section className="space-y-3 rounded-card border border-line bg-surface p-4">
    <h2 className="font-display text-xl">Mes créations sur cet appareil</h2>
    <div className="flex flex-wrap gap-2">
      <ButtonLink size="sm" variant="secondary" href="/hors-piste/studio/piko">Piko{isIsland(island) && (island.draft ? ' · idée à finir' : ' · mon île')}</ButtonLink>
      {code?.map(p=><a key={p.id} href="/hors-piste/studio/coder"
        className="tap inline-flex items-center break-words rounded-btn border border-line px-3 text-sm font-semibold [overflow-wrap:anywhere]"
        onClick={()=>{try { browserSessionStorage()?.setItem(cleAtelier(space),p.id); } catch { /* La liste reste disponible. */ }}}>
        Codex · {p.titre || 'Sans titre'}
      </a>)}
      {!code?.length && <ButtonLink size="sm" variant="secondary" href="/hors-piste/studio/coder">Atelier Codex</ButtonLink>}
    </div>
    {code===null || island!==undefined && !isIsland(island) ? <p role="alert">Une de tes créations ne peut pas être lue. Elle reste sur cet appareil. Tu peux encore télécharger tes projets un par un, avec « Gérer le projet ».</p> :
      canExport && code && !disabled && <p className="text-sm">Ce fichier contiendra : Studio ({ids.length}), Codex ({code.length}), Piko ({island ? 1:0}).</p>}
    {canExport && <>
      <p className="text-sm text-ink-soft">Tu changes d’appareil ? Ici, touche « Télécharger mes créations ». Sur l’autre appareil, ouvre « Reprendre un fichier de créations » et choisis ce fichier. Garde-le pour toi. Il ne contient pas les messages que tu as envoyés à Codex, l’intelligence artificielle de l’atelier.</p>
      <Button size="sm" disabled={locked}
        onClick={()=>void run(async()=>{
          const text=await collectCreations(owner,space,ids);
          if (!sameOwner(owner,space)) return;
          downloadProject(text,'Mes créations');
          tell('Le téléchargement a commencé.');
        })}>Télécharger mes créations</Button>
    </>}
    <details>
      <summary className="tap cursor-pointer py-2 font-semibold">Reprendre un fichier de créations</summary>
      <label className="block text-sm">Choisis le fichier téléchargé avec « Télécharger mes créations »
        <input type="file" accept=".json,application/json" className="tap mt-2 block max-w-full" disabled={locked} onChange={event=>{
          const file=event.target.files?.[0]; event.target.value=''; show(undefined);
          if (!file) return;
          void run(async()=>{
            if (file.size>archiveLimit) throw Error('Ce fichier est trop gros : il dépasse 12 Mo.');
            const text=await file.text();
            if (sameOwner(owner,space)) show(parseCreations(text));
          });
        }}/>
      </label>
      {preview && <div className="space-y-2 rounded-btn bg-cap-soft p-3">
        <p>Ce fichier contient : Studio ({preview.studio.length}), Codex ({preview.codex.length}){preview.island && ', Piko (1)'}. Tout sera copié dans ton profil.
          {preview.island && (island ? ' Tu garderas ton île Piko actuelle.' : ' Ton île Piko reviendra aussi.')}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={locked} onClick={()=>void run(async()=>{
            const result=await restoreCreations(owner,space,preview);
            if (!sameOwner(owner,space)) return;
            show(undefined); tell(result); reload(); setCode(lireAtelier(space));
          })}>Créer les copies</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={()=>show(undefined)}>Annuler</Button>
        </div>
      </div>}
    </details>
    <p role="status" className="text-sm">{busy ? 'Copie en cours…' : message}</p>
  </section>;
}
