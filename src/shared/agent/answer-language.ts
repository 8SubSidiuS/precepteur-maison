import { looksEnglish } from './reading-voice';

export type SchoolLanguage = 'en' | 'fr';

/** La consigne et les choix ne sont pas forcément dans la même langue.
 * Les anciennes fiches gardent la détection par extrait quand le sens est ambigu. */
export function answerLanguage(prompt:string, englishSubject:boolean, declared?:SchoolLanguage, answers:string[] = []):SchoolLanguage|undefined {
  if (declared) return declared;
  if (/\b(?:en français|mot français|traduction française|in french)\b/iu.test(prompt)) return 'fr';
  if (/\b(?:en anglais|mot anglais|in english|expression anglaise|traduction anglaise|anglais pour)\b/iu.test(prompt)) return 'en';
  if (!englishSubject) return;
  if (answers.length && answers.every(a=>looksEnglish(a) || /^(?:son|parents|cat|orange|pink|grey|gray)$/iu.test(a.trim()))) return 'en';
  if (!answers.length && (/^traduis\b/iu.test(prompt.trim()) && !/[«“"](?:I |you |she |he |we |they |the )/iu.test(prompt) ||
      looksEnglish(prompt))) return 'en';
}

export function lessonLanguage(stop:{fogQuestionPrompt:string;answerLanguage?:SchoolLanguage;expectedFogAnswer:string;expectedFogAnswers?:string[]}, subject:string) {
  return answerLanguage(stop.fogQuestionPrompt,subject==='VIOLET_ANGLAIS',stop.answerLanguage,stop.expectedFogAnswers ?? [stop.expectedFogAnswer]);
}

// L'auteur garde la main. Signaler une contradiction avec la consigne avant publication.
export function checkAnswerLanguage(prompt:string,englishSubject:boolean,declared?:SchoolLanguage,answers:string[]=[]){
  if (!declared) return false;
  const inferred=answerLanguage(prompt,englishSubject,undefined,answers);
  return !!inferred && inferred!==declared;
}

export function languageAdvice(steps:number[]) {
  return steps.length ? 'Vérifier la langue de la réponse et des choix '+
    (steps.length===1 ? 'à l’étape ' : 'aux étapes ')+steps.join(', ')+'.' : '';
}
