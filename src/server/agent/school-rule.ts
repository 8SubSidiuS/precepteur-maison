import { draftAiBan, explicitAiBan, schoolInstruction } from '@/shared/homeworkAnswer';
import type { Draft, AgentData } from './storage';

// La portée est la fiche entière. On garde seulement l'origine de la restriction.
export function retainSchoolRule(d: Draft, source?: AgentData['transcriptions'][number], previous?: Draft) {
  if (!d.payload || 'observatory' in d.payload) return;
  const confirmed = source && source.child === d.child && source.id === d.payload.transcription_id
    ? source.data.segments.filter(s => s.status === 'sure') : [];
  const segments = confirmed.map(s => schoolInstruction(s.text)).join(' ');
  const ban = confirmed.find(s => s.school_restriction === 'forbidden' || explicitAiBan(s.text));
  const limit = confirmed.find(s => s.school_restriction === 'conditional' || limitedUse(schoolInstruction(s.text)));
  const origin = ban ?? limit;
  if (origin && (ban || !previous?.schoolEvidence && !d.schoolEvidence))
    d.schoolEvidence = {image:origin.image_index,segment:origin.id};
  else if (previous?.schoolEvidence) d.schoolEvidence ??= previous.schoolEvidence;
  const inherited = previous?.schoolRule;
  if (ban || explicitAiBan(segments) || inherited === 'source') d.schoolRule = 'source';
  else if (draftAiBan(d.payload) || inherited === 'instruction' || previous?.review?.school_ai_policy === 'forbidden')
    d.schoolRule = d.schoolRule === 'source' ? 'source' : 'instruction';
  else {
    const p = d.payload;
    const instructions = 'steps' in p
      ? [p.title, p.statement_for_child, ...p.steps.flatMap(s=>[s.instruction, s.instruction_short])]
      : [p.chapter_title, p.objective, ...p.stopovers.flatMap(s=>[s.summary, s.fog_question]), p.role_reversal.wrong_claim];
    if (limit || inherited === 'clarify' || [segments, ...instructions].some(text => limitedUse(schoolInstruction(text ?? ''))))
      d.schoolRule ??= 'clarify';
  }
}

function limitedUse(text: string) {
  const plain = text.replace(/\bj[’']ai\b/giu,'').normalize('NFD').replace(/\p{M}/gu,'');
  if (/\b(?:accord|permission|autorisation|uniquement|seulement|only|sauf pour)\b[^.!?\n]{0,80}\b(?:IA|ChatGPT|AI|intelligence artificielle)\b/iu.test(plain)) return true;
  return /\b(?:IA|ChatGPT|intelligence artificielle|AI(?: tools?)?)\b[^.!?\n]{0,80}\b(?:uniquement|seulement|sous condition|avec (?:l[’']|mon |un )?accord|limitee?s?|reservee?s?|soumise?s? a|only|requires? permission|with permission)\b/iu.test(plain);
}

export function schoolPolicy(d: Draft, proposed: 'allowed' | 'unknown' | 'forbidden') {
  return d.schoolRule === 'source' || d.schoolRule === 'instruction' ||
    (!('observatory' in d.payload) && draftAiBan(d.payload)) ? 'forbidden' : proposed;
}
