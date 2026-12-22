'use client';

import { useState } from 'react';
import { canReview, lessonAiBan } from '@/shared/homeworkAnswer';
import { partLabel } from '@/ui/lecons/lessonParts';
import { Button, Card } from '@/ui/kit';
import type { Draft } from '@/server/agent/storage';
import { agentFetch } from './client';

type Props = {
  kind: 'lesson' | 'mission';
  drafts: Draft[];
  family: { key: string; name: string }[];
  reload: () => Promise<void>;
};

export function CorrectionChoices({ kind, drafts, family, reload }: Props) {
  const homework = kind === 'mission';
  const label = homework ? 'devoirs' : 'leçons';
  const choices = drafts.flatMap(d => {
    const previous = d.review?.correctionPolicy ?? d.review?.school_ai_policy;
    if (d.schoolRule === 'source' || d.schoolRule === 'instruction' || d.kind !== kind || d.status !== 'published' || !d.delivery ||
        !previous || previous === 'forbidden' || d.review?.school_ai_policy === 'forbidden' ||
        !family.some(c => c.key === d.child)) return [];
    const { lesson, mission } = d.delivery;
    const title = homework
      ? mission?.steps.some(step => canReview(mission, step)) && mission.title
      : lesson && !lessonAiBan(lesson) && [lesson.chapterTitle, partLabel(lesson.part)].filter(Boolean).join(' · ');
    if (!title) return [];
    return [{ child: d.child, title, objective: lesson?.objective,
      clarify: d.schoolRule === 'clarify' && previous === 'unknown',
      optedOut: d.review?.correctionPolicy === 'unknown',
      ref: { draft_id: d.id, version: d.version, previous } }];
  });
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [stale, setStale] = useState(false);
  if (!choices.length) return null;
  const localCount = choices.filter(item => item.ref.previous === 'unknown').length;
  const key = (item: typeof choices[number]) => JSON.stringify(item.ref);
  const selected = choices.filter(item => picked.includes(key(item)));
  const current = selected[0]?.ref.previous;
  const disabling = current === 'allowed';
  const save = async () => {
    if (!selected.length || busy || stale) return;
    setBusy(true);
    setMessage('');
    try {
      await agentFetch('correction-policy', {
        [homework ? 'missions' : 'lessons']: selected.map(item => item.ref), policy: disabling ? 'unknown' : 'allowed',
      });
      setPicked([]);
      await reload();
      setMessage(disabling ? 'Correction avec Codex désactivée pour la sélection.' : 'Correction avec Codex autorisée pour la sélection.');
    } catch {
      setStale(true);
      setMessage('Nous ne savons pas si votre choix a été enregistré. Actualisez la page pour le vérifier.');
    } finally { setBusy(false); }
  };
  const messageLocal = homework
    ? `Codex, une IA, ne corrige pas ${localCount === 1 ? 'un devoir envoyé' : `${localCount} devoirs envoyés`}.`
    : `Codex, une IA, ne corrige pas ${localCount === 1 ? 'une leçon envoyée' : `${localCount} leçons envoyées`}.`;
  return <Card className="space-y-2 p-5">
    {localCount > 0 && <p className="text-sm text-ink-soft">{messageLocal} Vous pouvez changer ce choix ci-dessous.</p>}
    <details>
      <summary className="cursor-pointer font-semibold">Correction des {label} avec Codex · {choices.length - localCount} sur {choices.length} {homework ? 'autorisés' : 'autorisées'}</summary>
      <div className="mt-3 space-y-3">
        <p>Codex est une IA de la société OpenAI. Choisissez les {label} où l’enseignant autorise cette correction. Il lit la réponse, écrite ou dictée, quand l’enfant la valide ou demande un conseil. Pour bien juger, il reçoit aussi la consigne, le texte du document et le corrigé. L’enregistrement de la voix et le profil ne sont pas envoyés. Les questions à choix restent sur l’appareil.</p>
        <p className="text-sm text-ink-soft">Une autorisation concerne seulement la version affichée. Pour la retirer, cochez une ligne « Avec Codex », puis touchez « Retirer l’autorisation ».</p>
        {family.map(member => {
          const rows = choices.filter(item => item.child === member.key);
          if (!rows.length) return null;
          const local = rows.filter(item => item.ref.previous === 'unknown' && !item.optedOut && !item.clarify);
          return <fieldset key={member.key} disabled={busy || stale} className="space-y-1">
            <legend className="font-bold">{member.name}</legend>
            {local.length > 1 && local.length <= 100 && !selected.length &&
              <Button size="sm" variant="secondary" onClick={() => setPicked(local.map(key))}>
                Sélectionner les {local.length} {label} sans Codex
              </Button>}
            {rows.map(item => <label key={key(item)} className="flex min-h-11 items-center gap-3 rounded-btn bg-paper px-3 py-2">
              <input type="checkbox" className="size-5 shrink-0" checked={picked.includes(key(item))}
                disabled={!!current && (current !== item.ref.previous || selected[0].child !== member.key ||
                  (selected.length >= 100 && !picked.includes(key(item))))}
                onChange={event => {
                  setPicked(event.target.checked ? [...picked, key(item)] : picked.filter(id => id !== key(item)));
                  setMessage('');
                }} />
              <span className="min-w-0 flex-1 break-words">{item.title} · version {item.ref.version}
                {item.clarify && <span className="block text-sm">Vérifiez les conditions de l’enseignant avant de cocher cette fiche.</span>}
                {item.objective && <span className="block text-sm text-ink-soft">{item.objective}</span>}
              </span>
              <span className="text-sm">{item.ref.previous === 'allowed' ? 'Avec Codex' : item.optedOut ? 'Codex désactivé' : 'Sans Codex'}</span>
            </label>)}
          </fieldset>;
        })}
        {!!selected.length && <div className="flex flex-wrap gap-2">
          <Button disabled={busy || stale} onClick={() => void save()}>{disabling ? 'Retirer l’autorisation' :
            'Je confirme l’accord de l’enseignant et j’autorise Codex'} ({selected.length})</Button>
          <Button disabled={busy} variant="ghost" onClick={() => setPicked([])}>Annuler</Button>
        </div>}
        {message && <p role="status">{message}</p>}
      </div>
    </details>
  </Card>;
}
