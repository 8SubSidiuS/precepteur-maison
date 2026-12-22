'use client';

import { useId, useState, type ReactNode } from 'react';
import { Lightbulb, MessageCircleQuestion } from 'lucide-react';
import type { Suggestion } from '@/shared/correction';
import { Button } from '@/ui/kit';
import { useCodexHelp, type CodexHelp, type HelpNotice, type HelpTarget } from './useCodexHelp';

const notices: Record<HelpNotice, string> = {
  personal: 'Ton texte contient peut-être des informations personnelles, comme un nom. Il n’est pas envoyé à Codex.',
  long: 'Ton texte est trop long pour Codex. Essaie une version plus courte.',
  denied: 'Codex ne peut pas aider sur cet exercice. Un parent peut regarder l’Espace Parents.',
  busy: 'Codex est occupé. Tu peux réessayer dans un instant.',
  failed: 'Codex n’a pas répondu. Ton texte est gardé. Tu peux réessayer.',
};
export const codexCaution = 'Codex est une intelligence artificielle. Il peut se tromper.';

/** Un conseil pendant la recherche : ce qui va déjà et la prochaine petite chose à faire. */
export function CoachPanel({ help, children }: { help: CodexHelp; children?: ReactNode }) {
  const { pending, state } = help;
  const { suggestion, notice } = state;
  const ready = suggestion && (suggestion.status === 'solide' || suggestion.status === 'formulation');
  return <div role="group" aria-label="Conseil de Codex" aria-live="polite" className="empty:hidden [overflow-wrap:anywhere]">
    {pending ? <div className="space-y-2 rounded-btn bg-cap-soft p-3">
      <p className="font-semibold">Codex lit ton essai…</p>
      <Button type="button" size="sm" variant="secondary" onClick={help.stop}>Continuer sans attendre</Button>
    </div> : suggestion ? <div className={'space-y-2 rounded-btn p-3 ' + (ready ? 'bg-kelp-soft' : 'bg-cap-soft')}>
      <p className="flex items-center gap-2 font-semibold"><Lightbulb aria-hidden className="size-5 shrink-0" />
        {ready ? 'Ton idée est juste' : suggestion.status === 'incertain' ? 'Codex n’est pas sûr' : 'Un conseil pour avancer'}</p>
      <p>{suggestion.explanation}</p>
      {suggestion.status !== 'solide' && suggestion.hint && <p className="font-medium">{suggestion.hint}</p>}
      {children}
      <p className="text-sm text-ink-soft">{codexCaution}</p>
    </div> : notice ? <p role="status" className="rounded-btn bg-cap-soft p-3">{notices[notice]}</p> : null}
  </div>;
}

/**
 * Après un avis, l'enfant peut demander une autre explication ou défendre sa réponse. Une contestation
 * acceptée remplace l'avis. Deux contestations au plus : ensuite, un adulte tranche.
 */
export function ReviewDialogue({ target, answer, suggestion, onRevised }: {
  target: HelpTarget; answer: string; suggestion: Suggestion; onRevised?: (next: Suggestion) => void;
}) {
  const help = useCodexHelp(target);
  const [arguing, setArguing] = useState(false);
  const [remark, setRemark] = useState('');
  const [contests, setContests] = useState(0);
  const field = useId();
  if (!help.available || suggestion.status === 'solide') return null;
  const { suggestion: reply, notice, intent } = help.state;
  const last = reply ?? suggestion;
  const previous = [last.explanation, last.hint, last.example].filter(Boolean).join(' ');
  async function contest() {
    setContests(count => count + 1);
    const next = await help.ask({ answer, intent: 'contester', previous, remark });
    if (!next) return;
    setArguing(false);
    setRemark('');
    if (next.status === 'solide' || next.status === 'formulation') onRevised?.(next);
  }
  return <div className="space-y-2">
    <div aria-live="polite" className="space-y-2 empty:hidden">
      {help.pending ? <div className="space-y-2 rounded-btn bg-surface p-3">
        <p className="font-semibold">{intent === 'contester' ? 'Codex vérifie encore une fois…' : 'Codex cherche une autre explication…'}</p>
        <Button type="button" size="sm" variant="secondary" onClick={help.stop}>Arrêter</Button>
      </div> : reply ? <div className="space-y-1 rounded-btn bg-surface p-3">
        <p className="font-semibold">{intent !== 'contester' ? 'Autrement dit'
          : reply.status === 'solide' || reply.status === 'formulation' ? 'Tu as raison'
          : reply.status === 'incertain' ? 'Codex n’est pas sûr. Demande à un adulte.' : 'Codex a revérifié'}</p>
        <p>{reply.explanation}</p>
        {reply.status !== 'solide' && reply.hint && <p>{reply.hint}</p>}
      </div> : notice ? <p role="status">{notices[notice]}</p> : null}
    </div>
    {!help.pending && (arguing ? <form className="space-y-2 rounded-btn bg-surface p-3" onSubmit={event => {
      event.preventDefault();
      event.stopPropagation();
      void contest();
    }}>
      <label htmlFor={field} className="block font-medium">Pourquoi ta réponse est juste ? (facultatif)</label>
      <textarea id={field} rows={2} maxLength={400} value={remark} onChange={event => setRemark(event.target.value)}
        className="block w-full resize-y rounded-btn border border-line bg-raised p-3 text-ink" />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm">Faire revérifier</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setArguing(false)}>Annuler</Button>
      </div>
    </form> : <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="ghost" icon={<MessageCircleQuestion />}
        onClick={() => void help.ask({ answer, intent: 'autrement', previous })}>Explique-moi autrement</Button>
      {contests < 2 && <Button type="button" size="sm" variant="ghost"
        onClick={() => setArguing(true)}>Je ne suis pas d’accord</Button>}
    </div>)}
  </div>;
}
