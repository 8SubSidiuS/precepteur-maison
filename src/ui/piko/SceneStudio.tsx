import { useEffect, useRef, useState } from 'react';
import { Ban, Check, Dices, PencilLine, Pin, Play, Sparkles, Undo2 } from 'lucide-react';
import { useDisponibiliteCodex } from '@/ui/atelier-codex/disponibilite';
import { atelierErrorMessage } from '@/shared/atelier-codex-errors';
import { describeScene, describeStep, nextAdvice, suggestAct } from '@/engines/piko/scene';
import { PROMPT_LENGTH, sceneOf, sceneReply, type Scene, type SceneReply, type Step } from '@/shared/piko-scene';
import { privateText } from '@/shared/privateText';
import { triggers, type Trigger } from '@/shared/piko';
import { labels } from './game';
import { askCodex } from './askCodex';
import s from './piko.module.css';

export const sceneApi = '/api/atelier-codex/piko/scene';
type Attempt = { prompt: string; reply: Pick<SceneReply, 'steps' | 'trigger' | 'missing'> };
const seen = { calin: 'tu caresses Piko', gouter: 'Piko goûte', sieste: 'Piko se réveille', memoire: 'tu gagnes au mémo', revision: 'tu réponds au quiz' };
const sources = { dit: [Check, 'tu l’as demandé'], garde: [Pin, 'gardé de l’essai d’avant'], codex: [Dices, 'choisi par Codex'] } as const;

export function SceneStudio({ child, start, play, stop, keep, local }: {
  child: string | null; start?: Scene; play: (steps: Step[]) => void; stop: () => void; keep: (scene: Scene) => void; local: () => void;
}) {
  // Sentences and attempts live here only. Leaving the screen erases them.
  const [attempts, setAttempts] = useState<Attempt[]>(() => start ? [{ prompt: '', reply: {
    trigger: start.trigger, missing: [], steps: start.steps.map(step => ({ ...step, from: 'garde', words: '' })) } }] : []);
  const [writing, setWriting] = useState(true);
  const [sentence, write] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const pending = useRef<AbortController | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const access = useDisponibiliteCodex(child, sceneApi, true);
  useEffect(() => () => pending.current?.abort(), [child]);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, [writing, attempts.length]);

  const last = attempts.at(-1);
  const reply = last?.reply;
  const before = attempts.at(-2);
  const refining = !!reply;

  async function ask() {
    const prompt = sentence.trim();
    if (!child || !prompt || pending.current || !access.peutEnvoyer()) return;
    if (privateText(prompt, [])) return setNotice(atelierErrorMessage(422, { code: 'private' }));
    const controller = new AbortController();
    pending.current = controller;
    setNotice('');
    setBusy(true);
    stop();
    try {
      const response = await askCodex(sceneApi, { child,
        scene: { prompt, before: reply?.trigger ? sceneOf(reply.trigger, reply.steps) : null } }, controller.signal);
      const body: unknown = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (response.status === 403) access.retirerAcces();
      if (!response.ok) return setNotice(atelierErrorMessage(response.status, body) + ' Ta phrase est toujours là.');
      const next = sceneReply.parse(body);
      setAttempts(all => [...all, { prompt, reply: next }]);
      write('');
      setWriting(false);
      play(next.steps);
    } catch {
      if (!controller.signal.aborted) setNotice('Codex n’a pas répondu. Ta phrase est toujours là.');
    } finally {
      if (pending.current === controller) { pending.current = null; setBusy(false); }
    }
  }
  const choose = (trigger: Trigger) => setAttempts(all => all.map((item, i) =>
    i === all.length - 1 ? { ...item, reply: { ...item.reply, trigger } } : item));

  // The access check only starts here, when the child opens this screen.
  if (writing && access.verified && !access.disponible && !busy) return <>
    <h2 tabIndex={-1} ref={title}>Codex n’est pas ouvert pour toi</h2>
    <p>Un parent peut l’autoriser dans l’Espace Parents. En attendant, tu peux créer une réaction avec le jeu.</p>
    <button className={s.primary} onClick={local}>Créer une réaction</button>
  </>;
  if (writing) return <>
    <h2 tabIndex={-1} ref={title}>{refining ? 'Que doit changer Codex ?' : 'Écris à Codex'}</h2>
    {reply ? <blockquote><strong>En ce moment</strong> {describeScene(reply.steps)}</blockquote>
      : <p>Imagine d’abord la scène dans ta tête. Puis décris-la à Codex. Il va l’animer.</p>}
    <label htmlFor="piko-scene">{refining ? 'Dis seulement ce que tu veux changer.' : 'Ta phrase pour Codex'}</label>
    <textarea id="piko-scene" className={s.prompt} rows={3} maxLength={PROMPT_LENGTH} value={sentence} disabled={busy}
      placeholder={refining ? 'Exemple : plus vite, et sans les bulles' : 'Exemple : Au réveil, Piko s’étire puis…'}
      onChange={event => { write(event.target.value); setNotice(''); }}/>
    {!refining && <div className={s.marks}>
      <span>Quand ?<strong>au goûter</strong></span><span>Quoi ?<strong>il tourne</strong></span><span>Comment ?<strong>très vite</strong></span>
    </div>}
    {notice && <p role="status">{notice}</p>}
    {busy ? <>
      <p role="status">Codex lit ta phrase. Cela peut prendre une minute.</p>
      <button onClick={() => { pending.current?.abort(); pending.current = null; setBusy(false); }}>Annuler la demande</button>
    </> : access.disponible ? <>
      <button className={s.primary} disabled={!sentence.trim()} onClick={() => void ask()}><Sparkles/> Envoyer à Codex</button>
      <small>Codex est une intelligence artificielle. Il peut se tromper. N’écris jamais ton nom ni ton adresse.</small>
      <details className={s.compare}><summary>Que reçoit Codex ?</summary>
        <p>Ta phrase part chez OpenAI, l’entreprise qui fait Codex.{refining && ' La scène actuelle part aussi.'}</p>
        <p>Ton jeu garde la scène, mais pas ta phrase. Elle s’efface quand tu quittes cet écran.</p>
      </details>
    </> : <p role="status">Le jeu cherche Codex. Vérifie ta connexion si cela dure.</p>}
    {refining && !busy && last?.prompt && <button className={s.linkAction} onClick={() => { write(''); setNotice(''); setWriting(false); }}>Garder comme c’est</button>}
  </>;

  if (!last || !reply) return null;
  return <>
    <h2 tabIndex={-1} ref={title}>Codex a-t-il compris ?</h2>
    <blockquote><strong>Ta phrase</strong> « {last.prompt} »</blockquote>
    <div className={s.ticket}>
      <strong>La scène de Codex</strong>
      <ol className={s.steps}>
        {reply.steps.map((step, i) => {
          const [Icon, source] = sources[step.from];
          return <li key={i} data-from={step.from}>
          <Icon aria-hidden="true"/>
          <span>{step.together ? 'En même temps, ' + describeStep(step) : describeStep(step)}
            <small>{step.words ? 'tu as écrit « ' + step.words + ' »' : source}</small></span>
        </li>;
        })}
        {reply.missing.map(({ words, near }, i) => <li key={'missing' + i} data-from="absent">
          <Ban aria-hidden="true"/>
          <span>« {words} »<small>le jeu ne sait pas le faire{near && '. Le plus proche : ' + suggestAct(near)}</small></span>
        </li>)}
      </ol>
      {reply.trigger && <p>Moment : {labels[reply.trigger]}</p>}
    </div>
    <button onClick={() => play(reply.steps)}><Play/> Rejouer</button>
    {!reply.trigger && <fieldset className={s.verdict}>
      <legend>Ta phrase ne dit pas quand. Choisis le moment.</legend>
      <div className={s.choices}>{triggers.map(trigger => <button key={trigger} onClick={() => choose(trigger)}>{labels[trigger]}</button>)}</div>
    </fieldset>}
    <p><strong>Pour ton prochain prompt :</strong> {nextAdvice(reply)}</p>
    {reply.trigger && <div className={s.verdict}>
      <p>C’est ce que tu imaginais ?</p>
      <div className={s.row}>
        <button className={s.primary} onClick={() => keep(sceneOf(reply.trigger!, reply.steps))}><Check/> Oui, je la garde</button>
        <button onClick={() => { stop(); setWriting(true); }}><PencilLine/> Non, je précise</button>
      </div>
      <small>Si tu la gardes, tu la verras quand {seen[reply.trigger]}.</small>
    </div>}
    {before && <details className={s.compare}>
      <summary>Comparer avec l’essai d’avant</summary>
      <p>Avant : {describeScene(before.reply.steps)}</p>
      <p>Maintenant : {describeScene(reply.steps)}</p>
      <button onClick={() => play(before.reply.steps)}><Play/> Revoir l’essai d’avant</button>
      <button onClick={() => {
        setAttempts(all => all.slice(0, -1));
        play(before.reply.steps);
        if (!before.prompt) setWriting(true);
      }}><Undo2/> Reprendre l’essai d’avant</button>
    </details>}
  </>;
}
