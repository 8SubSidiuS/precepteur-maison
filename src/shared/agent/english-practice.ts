import { looksEnglish, readingUnits } from './reading-voice';
import { voiceSentences } from '@/ui/lib/audioKey';
import { normalizeEnglishAudioWord } from './english-pronunciation';
import type { FicheStopover } from './lesson-fiche';

// Une fiche bilingue reste disponible en entier avec « Lis-moi ». Pour l'écoute
// anglaise, ne retenir que des exemples courts, repris du cours tel qu'il a été
// publié. Les consignes, propositions fausses et réponses de l'enfant sont exclues.
export function englishPracticeLines(stop: FicheStopover): string[] {
  const lines = new Set<string>();
  for (const block of [stop.keyPoint, stop.example, stop.visibleSummary]) {
    if (!block) continue;
    // Un exemple faux peut comporter plusieurs phrases avant la correction.
    const positive = block.replace(/\b(?:faux|incorrect|erreur)\s*:[\s\S]*?(?=\b(?:juste|correct|correction)\s*:|$)/giu, ' ');
    for (const sentence of voiceSentences(positive, 'en')) {
      // Ne pas faire répéter un contre-exemple, même s'il est entre guillemets.
      if (/\b(?:faux|incorrect|erreur|évite|jamais)\b/iu.test(sentence)) continue;
      for (const {sentence:line,language} of readingUnits(sentence)) {
        if (language==='en' && line.length<=150 && /^[a-z0-9][a-z0-9 .,!?‘’'‐‑-]*$/iu.test(line)) lines.add(line);
        if (lines.size===6) return [...lines];
      }
      const sample = sentence.split(/[:«»“”"()\n]|,\s+(?=car\b|donc\b|les\b|en français\b)/u);
      for (const piece of sample) {
        const line = piece.trim();
        if (line.length < 3 || line.length > 150 || !looksEnglish(line)) continue;
        if (!/^[a-z0-9][a-z0-9 .,!?‘’'‐‑-]*$/iu.test(line)) continue;
        lines.add(line);
        if (lines.size === 6) return [...lines];
      }
    }
  }
  return [...lines];
}

export function englishPracticeWord(word: string) {
  return normalizeEnglishAudioWord(word) ? word : null;
}
