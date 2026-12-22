'use client';
import { useId } from 'react';
import { useDictation } from '@/ui/lib/speech';
import { Button } from '@/ui/kit';
import { CONTROL } from './BlockEditor';

/** L'écriture n'est pas une condition de participation : choix, clavier ou dictée volontaire. */
export function ExpressionField({ label, value, onChange, suggestions = [] }: {
  label: string; value: string; onChange: (value: string) => void; suggestions?: string[];
}) {
  const id = useId();
  const voice = useDictation();
  const combined = value + (value && !/\s$/.test(value) ? ' ' : '') + voice.transcript;
  return <div className="space-y-2">
    <label htmlFor={id} className="block font-medium">{label}</label>
    <textarea id={id} className={CONTROL} rows={3} maxLength={1500} value={value} onChange={e => onChange(e.target.value)} />
    {suggestions.length > 0 && <div className="flex flex-wrap gap-2">{suggestions.map(text => <Button key={text} size="sm" variant="soft" onClick={() => onChange(text)}>{text}</Button>)}</div>}
    {voice.supported && <div className="space-y-2">
      <Button size="sm" variant="ghost" aria-label={voice.listening ? 'Arrêter la dictée' : `Dicter : ${label.toLowerCase()}`}
        onClick={voice.listening ? voice.stop : voice.start}>{voice.listening ? 'Arrêter la dictée' : 'Dicter'}</Button>
      {voice.transcript && <div className="rounded-xl bg-surface p-3"><p>{voice.transcript}</p>
        {value && <p className="text-sm">Ces mots seront ajoutés à la fin de ton texte.</p>}
        {combined.length > 1500 && <p role="status">Il manque {combined.length - 1500} caractères de place. Tu peux raccourcir ton texte ou dicter une phrase plus courte.</p>}
        <Button size="sm" disabled={combined.length > 1500} onClick={() => { onChange(combined); voice.acceptTranscript(); }}>Garder ces mots</Button></div>}
      {voice.error && <p role="status">La dictée n’a pas marché. Tu peux écrire{suggestions.length > 0 && ' ou choisir une phrase'}.</p>}
      <p className="text-xs text-ink-soft">Si tu dictes, ton navigateur peut envoyer ta voix sur Internet pour l’écrire. Tu choisis ensuite les mots à garder.</p>
    </div>}
  </div>;
}
