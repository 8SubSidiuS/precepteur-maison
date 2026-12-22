import { useState } from 'react';
import { ReadAloudButton } from '@/ui/kit/Speech';

// Les extraits sont ceux de la leçon. Chaque choix garde sa propre langue et sa pause.
export function ExamListen({text,about,language,partLanguages}:{text:string|string[]; about:string;language?:'fr'|'en';partLanguages?:('en'|'fr'|undefined)[]}) {
  const [last,remember] = useState('');
  const key = JSON.stringify(text);
  const verb = last === key ? 'Répéter' : 'Écouter';
  const choices = about==='les choix';
  return <ReadAloudButton text={text} language={language} partLanguages={partLanguages} label={choices ? verb+' les choix' : verb} about={choices ? undefined : about}
    beforeRead={()=>remember(key)}/>;
}
