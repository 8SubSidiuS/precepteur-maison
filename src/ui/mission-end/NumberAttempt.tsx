'use client';

import { useState } from 'react';
import { Button } from '@/ui/kit';

// Un résultat simple, en notation française ou avec le point du clavier.
// La saisie ne sort pas de ce composant, même en cas d’erreur.
export function NumberAttempt({answer,disabled,onCheck,onChoices}:{
  answer:string; disabled?:boolean; onCheck:(right:boolean)=>void; onChoices:()=>void;
}) {
  const [value,setValue]=useState('');
  const valid=/^\d{1,8}(?:[.,]\d{1,6})?$/u.test(value.trim());
  return <form className="space-y-2" onSubmit={event=>{
    event.preventDefault();
    if (valid && !disabled) onCheck(Number(value.trim().replace(',','.'))===Number(answer.replace(',','.')));
  }}>
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 space-y-1">
        <span className="block font-semibold">Mon résultat</span>
        <input type="text" inputMode="decimal" autoComplete="off" maxLength={15}
          className="tap w-full rounded-btn border border-line bg-surface px-3 text-lg text-ink"
          value={value} onChange={e=>setValue(e.target.value)} disabled={disabled}/>
      </label>
      <Button type="submit" disabled={!valid || disabled}>Vérifier</Button>
    </div>
    {value && !valid && <p role="status">Écris un nombre, avec une virgule si besoin.</p>}
    <Button type="button" variant="secondary" disabled={disabled} onClick={onChoices}>Voir les choix</Button>
  </form>;
}
