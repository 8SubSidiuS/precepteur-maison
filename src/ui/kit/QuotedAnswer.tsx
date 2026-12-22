'use client';

import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

type Quote = { answer: string; excerpt?: string; labelled?: boolean };

/** Ne montrer que des mots écrits par l’enfant. Une citation imprécise
 * ne doit jamais remplacer le texte original, même dans l’aperçu. */
function previewOf(answer: string, excerpt: string) {
  if (answer.length <= 160 && answer.split('\n').length <= 4) return answer;

  const start = excerpt ? answer.indexOf(excerpt) : -1;
  const at = start < 0 ? answer.search(/\S/u) : start;
  if (at < 0) return answer;
  const end = at + (start < 0 ? 1 : excerpt.length);
  const sentences = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('fr', { granularity: 'sentence' }).segment(answer)
    : null;
  const sentence = sentences?.containing(at);
  if (sentence && sentence.index + sentence.segment.length >= end && sentence.segment.length <= 140) {
    return sentence.segment.trim();
  }

  // Une dictée peut n'avoir aucune ponctuation. Garder les mots entourant
  // le passage sans couper un mot, une unité ou un caractère en deux.
  const before = at <= 44 ? answer.slice(0, at) : answer.slice(at - 44, at).replace(/^\S*/u, '');
  const after = end + 60 >= answer.length ? answer.slice(end) : answer.slice(end, end + 60).replace(/\S*$/u, '');
  const snippet = answer.slice(at - before.length, end + after.length).trim();
  return snippet.length > 1 || start >= 0 ? snippet : '';
}

function Highlight({ answer, excerpt }: Quote) {
  const i = excerpt ? answer.indexOf(excerpt) : -1;
  if (!excerpt || i < 0) return <>{answer}</>;
  return <>{answer.slice(0, i)}<mark className="rounded bg-cap-soft text-ink underline decoration-2 underline-offset-4">
    {excerpt}</mark>{answer.slice(i + excerpt.length)}</>;
}

export function QuotedAnswer({ answer, excerpt, labelled }: Quote) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const preview = previewOf(answer, excerpt ?? '');
  const shortened = preview !== answer;
  const text = expanded ? answer : preview;
  return <div className="space-y-1">
    {(!labelled || shortened) && <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm font-medium text-ink-soft">
      <span>{shortened && !expanded && preview ? 'Un passage de ta réponse' : 'Ta réponse'}</span>
      {shortened && <button type="button" aria-expanded={expanded} aria-controls={id}
        aria-label={expanded ? 'Replier ma réponse' : 'Voir toute ma réponse'}
        onClick={() => setExpanded(open => !open)}
        className="tap inline-flex items-center gap-1 font-semibold text-ink underline underline-offset-4">
        {expanded ? 'Replier' : 'Voir tout'}
        <ChevronDown aria-hidden size={16} className={expanded ? 'rotate-180' : undefined} />
      </button>}
    </div>}
    <blockquote id={id} className="whitespace-pre-wrap border-l-4 border-line pl-3 [overflow-wrap:anywhere] empty:hidden">
      <Highlight answer={text} excerpt={excerpt} />
    </blockquote>
  </div>;
}
