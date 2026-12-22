'use client';

import { useState } from 'react';
import { Button } from '@/ui/kit';
import { VoiceButton } from '@/ui/lecons/VoiceButton';

// Seules les réponses prévues par la carte fermée peuvent être classées.
// Une autre tournure ou une dictée mal transcrite reste modifiable.
const normalize = (s:string) => s.trim().toLowerCase().replace(/[.!?]+$/u,'').replace(/\s+/gu,' ').replaceAll('’',"'");
// Les anciennes séries peuvent encore poser une question de reconnaissance.
// Seule une tâche de production peut donner lieu à une dictée sans les choix.
export function englishTask(question: string, options: {text:string}[]) {
  if (!options.length || options.some(o=>!/^[a-zA-Z][a-zA-Z ,.’'!?-]{0,148}$/u.test(o.text) ||
      /^(oui|non|vrai|faux)$/iu.test(o.text))) return 'choice';
  if (/^traduis\b/iu.test(question)) return 'sentence';
  if (gapSentence(question) && options.every(o=>/^[a-z]+$/iu.test(o.text))) return 'gap';
  if (/quel mot anglais/iu.test(question)) return 'word';
  return 'choice';
}

function gapSentence(question:string) {
  const match=question.match(/[«“"]\s*([^«»“”"…]*…[^«»“”"…]*)[»”"]/u);
  return match?.[1].trim();
}

// « I'm » et « I am » disent la même chose. Une virgule oubliée ne change pas la phrase non plus.
const expand = (s:string) => normalize(s).replace(/,/gu,'').replace(/\bcan't\b/gu,'cannot').replace(/\bcan not\b/gu,'cannot')
  .replace(/\bwon't\b/gu,'will not').replace(/n't\b/gu,' not').replace(/'m\b/gu,' am').replace(/'re\b/gu,' are')
  .replace(/'ve\b/gu,' have').replace(/'ll\b/gu,' will').replace(/\b(it|he|she|that|what|where|there|who|name)'s\b/gu,'$1 is')
  .replace(/\s+/gu,' ');

function fits(text:string, option:string, question:string) {
  if (normalize(option) === normalize(text)) return true;
  if (!/contract|forme (?:courte|longue|pleine)|apostrophe/iu.test(question) && expand(option) === expand(text)) return true;
  const frame=gapSentence(question);
  if (!frame || !/^[a-z]+$/iu.test(option)) return false;
  const full=frame.replace('…',option);
  // « Anna is my sister. … bike is red. » accepte aussi la seule phrase complétée.
  const part=frame.split(/(?<=[.!?])\s+/u).find(s=>s.includes('…'));
  return [full, part?.replace('…',option)].some(s=>s && normalize(s)===normalize(text));
}

export function EnglishAttempt({ options, question='', disabled, onPick, onChoices }:{
  question?:string;
  options: { id:string; text:string }[]; disabled:boolean;
  onPick:(id:string,method:'written'|'spoken')=>void; onChoices:()=>void;
}) {
  const [value,setValue]=useState('');
  const [unknown,showHelp]=useState(false);
  function check(text:string,method:'written'|'spoken') {
    if (disabled || !text.trim()) return;
    const exact=options.filter(option=>normalize(option.text)===normalize(text));
    const matches=exact.length ? exact : options.filter(option=>fits(text, option.text, question));
    if (matches.length===1) onPick(matches[0].id,method);
    else { setValue(text); showHelp(true); }
  }
  const task=englishTask(question,options);
  return <div className="space-y-2">
    <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();check(value,'written');}}>
      <label className="min-w-0 flex-1 space-y-1">
        <span className="block font-semibold">{task === 'gap' ? 'Le mot ou la phrase complète' :
          task === 'word' ? 'Le mot en anglais' : 'Ma réponse en anglais'}</span>
        <input type="text" lang="en" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={150}
          className="tap w-full rounded-btn border border-line bg-surface px-3 text-lg text-ink"
          value={value} onChange={e=>{setValue(e.target.value);showHelp(false);}} disabled={disabled} />
      </label>
      <Button type="submit" disabled={!value.trim() || disabled}>Vérifier</Button>
    </form>
    {unknown && <p role="status">Je ne reconnais pas cette réponse. Tu peux la modifier ou regarder les choix.</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="secondary" disabled={disabled} onClick={onChoices}>Voir les choix</Button>
      <VoiceButton language="en" size="md" label="Dicter en anglais" fallback="write" disabled={disabled}
        onHeard={text=>check(text,'spoken')} />
    </div>
  </div>;
}
