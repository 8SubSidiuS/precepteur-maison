import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Sparkles } from 'lucide-react';
import { challenges, goals, levelResponse, validLayout, type Brief } from '@/shared/piko-level';
import { ignoredInLevel, layoutOf, localPlan, objective, phrase, readLevel, type Layout } from '@/engines/piko/levels';
import { cells, position } from './reef';
import { askCodex } from './askCodex';
import { Ignored, useSettled } from './PromptTools';
import { useDisponibiliteCodex } from '@/ui/atelier-codex/disponibilite';
import s from './piko.module.css';

const api = '/api/atelier-codex/piko/parcours';

export function LevelPrompt({ child, initial, replacing, back, propose, preview }: {
  child: string | null; initial: Brief; preview: (goal?: Brief['goal']) => void; replacing: boolean; back: () => void;
  propose: (plan: Layout, message?: string) => void;
}) {
  const [sentence, write] = useState(phrase(initial));
  const [confirmed, confirm] = useState<Brief>();
  const [busy, wait] = useState(false);
  const [helper, guide] = useState(false);
  const [choices, choose] = useState(initial);
  const read = readLevel(sentence);
  const unknown = ignoredInLevel(sentence);
  const settled = ignoredInLevel(useSettled(sentence));
  const goal = helper ? choices.goal : read.brief?.goal;
  useEffect(() => preview(goal), [goal, preview]);
  const access = useDisponibiliteCodex(confirmed ? child : null, api, true);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), [child]);

  async function ask(brief: Brief) {
    if (!child || !access.peutEnvoyer() || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    wait(true);
    try {
      const result = await askCodex(api, { child, level: brief }, controller.signal);
      if (controller.signal.aborted) return;
      if (result.status === 403) access.retirerAcces();
      if (!result.ok) throw Error();
      const reply = levelResponse.parse(await result.json());
      if (controller.signal.aborted) return;
      if (!validLayout(brief, reply)) throw Error();
      const rocks = reply.rocks.map(name => cells.find(c => position(c) === name)!);
      propose(layoutOf(brief, 'codex', rocks), result.headers.get('X-Piko-Reused') === '1'
        ? 'Tu as déjà fait ces trois choix. Le jeu a retrouvé le plan de Codex.' : undefined);
    } catch {
      if (!controller.signal.aborted) propose(localPlan(brief),
        'Codex n’a pas pu donner un bon plan. Voici un plan créé par le jeu.');
    } finally { pending.current = null; }
  }

  if (confirmed) return <>
    <h2>Relis ton prompt</h2>
    <blockquote>{phrase(confirmed)}</blockquote>
    {busy ? <>
      <p role="status">Codex cherche où placer les rochers…</p>
      <button onClick={() => { pending.current?.abort(); propose(localPlan(confirmed)); }}>Continuer sans Codex</button>
    </> : <>
      {replacing && <small>Le nouveau plan remplacera ton parcours en cours. Tes parcours gardés ne changent pas.</small>}
      <details className={s.compare}><summary>Comment fait l’IA ?</summary>
        <p>Codex est une intelligence artificielle. Il peut se tromper. Son plan peut sembler parfait et bloquer Pince !</p>
        <p>Sans Codex, le jeu essaie des places au hasard et teste les chemins. Il garde un plan qui respecte tes trois choix.</p>
        <p>À toi de juger en jouant. Deux trajets de cinq pas sont-ils aussi faciles l’un que l’autre ?</p>
      </details>
      {access.disponible && <>
        <p>Codex reçoit ces trois choix et les règles de la grille. Il ne reçoit ni ta phrase ni tes anciens parcours.</p>
        <details className={s.compare}><summary>Que demande le jeu à Codex ?</summary>
          <p>Piko part de la case A1 et Pince de la case A3. Codex doit placer les rochers, laisser passer les deux amis et suivre ta règle. Tu vérifieras sa réponse.</p>
        </details>
        <button className={s.primary} onClick={() => void ask(confirmed)}><Sparkles/> Demander un plan à Codex</button>
      </>}
      <button className={access.disponible ? '' : s.primary} onClick={() => propose(localPlan(confirmed))}>Demander un plan au jeu</button>
      <button onClick={() => propose(layoutOf(confirmed, 'hand', []))}>Placer moi-même les rochers</button>
      {!access.disponible && <details className={s.compare}><summary>Comment utiliser Codex ?</summary>
        Codex n’est pas disponible ici pour le moment. Tu peux demander un plan au jeu ou dessiner ton parcours. Tes créations restent disponibles.
      </details>}
      <button className={s.linkAction} onClick={() => confirm(undefined)}>Modifier le prompt</button>
    </>}
  </>;
  if (helper) return <>
    <h2>Construis ton prompt</h2>
    <fieldset><legend>Où est la perle ?</legend><div className={s.row}>
      {goals.map(goal => <button key={goal} aria-pressed={choices.goal === goal}
        onClick={() => choose({ ...choices, goal })}>{goal}</button>)}
    </div></fieldset>
    <fieldset><legend>Combien de rochers ?</legend><div className={s.row}>
      {[3,4,5,6].map(count => <button key={count} aria-pressed={choices.count === count}
        onClick={() => choose({ ...choices, count })}>{count}</button>)}
    </div></fieldset>
    <fieldset><legend>Quelle règle veux-tu tester ?</legend><div className={s.row}>
      {challenges.map(challenge => <button key={challenge} aria-pressed={choices.challenge === challenge}
        onClick={() => choose({ ...choices, challenge })}>{objective[challenge]}</button>)}
    </div></fieldset>
    <blockquote>{phrase(choices)}</blockquote>
    <button className={s.primary} onClick={() => { write(phrase(choices)); guide(false); }}>Utiliser cette phrase</button>
    <button onClick={() => guide(false)}>Revenir à ma phrase</button>
  </>;
  return <>
    <h2>Imagine ton parcours</h2>
    <label htmlFor="piko-level">Écris ton prompt, c’est-à-dire ta consigne. Dis où est la perle, combien de rochers et quelle règle.</label>
    <textarea id="piko-level" className={s.prompt} rows={3} maxLength={180} value={sentence}
      onChange={event => write(event.currentTarget.value)} autoComplete="off" autoCorrect="off" spellCheck={false}/>
    <small>Le jeu cherche ces trois choix. Ta phrase n’est envoyée à personne. Elle s’efface quand tu quittes cet écran.</small>
    <div role="status">{read.brief ? <div className={s.marks}>
      <span data-valid="true">Perle<strong>{read.brief.goal}</strong></span>
      <span data-valid="true">Rochers<strong>{read.brief.count}</strong></span>
      <span data-valid="true">Règle<strong>{objective[read.brief.challenge]}</strong></span>
    </div> : read.hint}<Ignored words={settled.filter(word => unknown.includes(word))}/></div>
    {read.brief && <button className={s.primary} onClick={() => confirm(read.brief)}>Relire les trois choix <ChevronRight/></button>}
    <button onClick={() => { choose(read.brief ?? choices); guide(true); }}>Aide-moi à écrire</button>
    <button className={s.linkAction} onClick={back}>Revenir à mes parcours</button>
  </>;
}
