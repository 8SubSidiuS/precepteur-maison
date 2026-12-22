import { voiceSentences } from '@/ui/lib/audioKey';

export type ReadingUnit = { sentence: string; language: string; gapBefore?: boolean };

const englishCue = /\b(?:always|usually|sometimes|often|never|you|he|she|it|we|they|my|your|his|her|our|their|the|is|am|are|was|were|can|have|has|does|did|will|would|there|this|that|these|those|what|where|why|which|who|when|how|hello|goodbye|please|thank|thanks|monday|tuesday|wednesday|thursday|friday|saturday|sunday|and|with|from|into|through|need|needs|water|light|good|morning|today|family|sister|brother|mother|father|grandfather|grandmother|aunt|uncle|cousin|walks?|plays?|reads|draws|runs|sleeps|dances|sings|swims)\b|\bI(?:['’]|\s+[a-z])|\bdo\s+(?:you|they|we)\b/iu;
const frenchCue = /[àâçèéêëîïôùûüœ]|\b(?:le|la|les|une?|des|du|de|je|tu|il|elle|nous|vous|ils|elles|pour|en|sur|dans|avec|et|ou|est|sont|dit|dis|que|qui|pas|par|au|aux|donc|donne|mais|sans|comme|puis|devant|bien|ce|cette|voici|anglais|faux|erreur)\b/iu;

/** Pour le texte non balisé seulement. Une langue déclarée par l’auteur prime toujours. */
export function looksEnglish(text: string) {
  // « car » est aussi un nom anglais. Garder les marqueurs français de la phrase.
  if (frenchCue.test(text)) return false;
  return englishCue.test(text) ||
    /^(?:(?:a|to school by) )?car[.!?]?$/iu.test(text.trim()) ||
    /^(?:january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|autumn|winter|red|yellow|blue|black|green|white|purple|brown|dog|bird|fish|daughter)[.!?]?$/iu.test(text.trim());
}

// Le fournisseur reçoit de courts extraits, y compris pour un document sans point.
const limit = 600;
function* chunks(text: string, language: string): Generator<ReadingUnit> {
  let rest = text.trim();
  while (rest.length > limit) {
    const end = rest.lastIndexOf(' ', limit);
    if (end < 1) return; // Ne pas découper au milieu d’un mot.
    yield { sentence: rest.slice(0, end), language };
    rest = rest.slice(end + 1).trimStart();
  }
  if (rest) yield { sentence: rest, language };
}

// Une citation introduite explicitement l'emporte sur le dictionnaire, même
// pour les homographes. La ponctuation visible reste celle du cours.
export function quotedEnglish(prefix:string, suffix:string) {
  return /(?:\ben anglais|\b(?:mot|terme|exemple|verbe|nom|adjectif|expression|phrase) anglais[e]?)\s*[:,]?\s*$/iu.test(prefix) ||
    /^\s+en anglais\b/iu.test(suffix);
}

/** Même découpage à la publication, au clic et en lecture suivie. Un exemple
 * anglais cité au milieu du français garde sa voix, quelle que soit la matière. */
export function* readingUnits(text: string, declared?: string): Generator<ReadingUnit> {
  const blank = /(?:…|\.{3,}|_{3,})/u;
  const explicit=!declared && [...text.matchAll(/([«“"])([^»”"]+)[»”"]/gu)].some(m=>
    quotedEnglish(text.slice(0,m.index),text.slice(m.index!+m[0].length)));
  if (!explicit && !blank.test(text)) {
    yield* spokenParts(text, declared);
    return;
  }
  // Traiter la citation entière avant le découpage en phrases. Le blanc ne
  // devient jamais un nom de fichier ou un mot à envoyer au fournisseur.
  let gap = false;
  let counterExample = false;
  const passages = declared ? [text] : text.split(/([«“"][^»”"]+[»”"])/u);
  for (const [pos,passage] of passages.entries()) {
    const quote = !declared && /^[«“"]/u.test(passage) && /[»”"]$/u.test(passage);
    const inner = quote ? passage.slice(1, -1) : passage;
    if (!declared && !quote) {
      for (const match of inner.matchAll(/\b(faux|incorrect|erreur|juste|correct|correction)\s*:/giu)) {
        counterExample = /^(faux|incorrect|erreur)$/iu.test(match[1]);
      }
    }
    const language = counterExample ? 'fr' : quote && (looksEnglish(inner) || quotedEnglish(passages[pos-1] ?? '',passages[pos+1] ?? '')) ? 'en' : declared;
    for (const [i, part] of inner.split(blank).entries()) {
      if (i > 0) gap = true;
      for (const unit of spokenParts(part, language)) {
        if (!/[\p{L}\d]/u.test(unit.sentence)) continue;
        yield gap ? { ...unit, gapBefore: true } : unit;
        gap = false;
      }
    }
  }
}

function* spokenParts(text: string, declared?: string): Generator<ReadingUnit> {
  const language = declared?.split('-')[0].toLowerCase();
  if (language && !['fr', 'en', 'de', 'es', 'it', 'pt', 'el'].includes(language)) return;
  let counterExample = false;
  for (const sentence of voiceSentences(text, language)) {
    if (language) {
      yield* chunks(sentence, language);
      continue;
    }
    // Ne pas isoler un modèle volontairement faux comme expression à répéter.
    if (/\b(?:faux|incorrect|erreur)\s*:/iu.test(sentence)) counterExample = true;
    if (/\b(?:juste|correct|correction)\s*:/iu.test(sentence)) counterExample = false;
    const pieces = sentence.split(/([«“"][^»”"]+[»”"]|(?<=:)\s+)/u);
    const parts = pieces.map(piece => piece.replace(/^[«“"]|[»”"]$/gu, '').trim());
    if (!counterExample && parts.some(looksEnglish)) {
      for (const part of parts) {
        if (/\p{L}/u.test(part)) yield* chunks(part, looksEnglish(part) ? 'en' : 'fr');
      }
    } else {
      yield* chunks(sentence, 'fr');
    }
  }
}
