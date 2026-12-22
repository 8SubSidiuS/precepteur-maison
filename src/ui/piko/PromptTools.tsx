import { useEffect, useId, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronRight, Paintbrush, Play, RotateCcw, Timer } from 'lucide-react';
import { hues, moves, rhythms, type Idea, type Rule } from '@/shared/piko';
import type { Wish } from '@/engines/piko/audition';
import { differences, readPrompt } from '@/engines/piko/prompts';
import { choreography, instruction, labels, type Trial } from './game';
import s from './piko.module.css';

/** Wait for a pause, so that a half-typed word is never reported as unknown. */
export function useSettled(text: string) {
  const [settled, settle] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => settle(text), 700);
    return () => clearTimeout(timer);
  }, [text]);
  return settled;
}

export function Ignored({ words }: { words: string[] }) {
  if (!words.length) return null;
  const shown = words.slice(0, 5).map(word => '« ' + word + ' »').join(', ');
  return <p className={s.wish}>Le jeu ne connaît pas {shown}{words.length > 5 && '…'}. Cela ne changera rien à l’essai.</p>;
}

export function PromptPad({ onUse, onBack, start, sentence: earlier, check }: {
  check?: (idea: Idea) => string | undefined; onUse: (idea: Idea, wish: Wish, sentence: string) => void;
  onBack: () => void; start?: Idea; sentence?: string;
}) {
  const [sentence, write] = useState(earlier ?? (start ? instruction(start) : ''));
  const settled = readPrompt(useSettled(sentence)).ignored;
  const id = useId();
  const reading = readPrompt(sentence);
  const untouched = start && check?.(start) && sentence === instruction(start);
  const advice = untouched ? 'Lis la lettre. Quel mot faut-il remplacer ?' : reading.idea && check?.(reading.idea);
  const fields = [
    ['Quand', reading.events], ['Geste', reading.gestures], ['Effet', reading.trails],
  ] as const;
  return <>
    <label htmlFor={id}>{check ? 'Modifie ton ancien prompt pour répondre à la lettre.' : 'Écris ce que Piko doit faire. Dis quand, quel geste et quel effet.'}</label>
    <textarea id={id} value={sentence} onChange={event => write(event.currentTarget.value)}
      autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={180} rows={3}
      placeholder="Au réveil, danse avec des bulles." aria-describedby={id + '-help'} className={s.prompt}/>
    <small id={id + '-help'}>Ici, le jeu cherche les mots qu’il connaît. Ce n’est pas une IA. Ta phrase n’est envoyée à personne. Elle s’efface quand tu quittes l’atelier.</small>
    <div className={s.marks}>
      {fields.map(([name, row]) => <span key={name} data-valid={row.length === 1}>
        {name}<strong>{row.length === 1 ? labels[row[0]] : row.length ? 'À choisir' : '?'}</strong>
      </span>)}
    </div>
    <div role="status">
      {advice ? <p>{advice}</p> : reading.idea ? <p>{reading.extra
        ? check ? 'Pour cette lettre, seuls les trois choix comptent. Vérifie le reste après l’essai.'
          : reading.wish.hue || reading.wish.rhythm
            ? 'Pour la couleur ou le rythme, tu vérifieras ton souhait après l’essai. Codex ne le reçoit pas.'
            : 'Le jeu ne connaît pas ce détail. Essaie « violet », « doré », « corail », « turquoise » ou « doucement ».'
        : 'Le jeu garde seulement ces trois choix. Est-ce bien ton idée ?'}</p>
        : <p>{sentence.trim() ? reading.hint : 'Un prompt, c’est la consigne que tu donnes à une IA.'}</p>}
      <Ignored words={settled.filter(word => reading.ignored.includes(word))}/>
    </div>
    {!check && reading.idea && (reading.wish.hue || reading.wish.rhythm) && <WishLine wish={reading.wish}/>}
    {reading.idea && !advice && <button className={s.primary} onClick={() => reading.idea && onUse(reading.idea, reading.wish, sentence.trim())}>
      Relire ces trois choix <ChevronRight/></button>}
    <button onClick={onBack}><ArrowLeft/> Choisir avec les boutons</button>
  </>;
}

type Tuning = 'hue' | 'rhythm' | 'encore';
const controls = {
  rhythm: { name: 'Le rythme', choices: rhythms, Icon: Timer },
  hue: { name: 'La couleur', choices: hues, Icon: Paintbrush },
  encore: { name: 'Le dernier geste', choices: moves, Icon: Play },
};

export function Tune({ trial, onApply, onRewrite, onBack }: {
  trial: Trial; onApply: (rule: Rule) => void; onRewrite: () => void; onBack: () => void;
}) {
  const [key, choose] = useState<Tuning>();
  const r = trial.rule;
  return <>
    {key ? <>
      <p>{controls[key].name} · {labels[r[key]]}</p>
      <p>Change ce détail, puis rejoue les deux essais pour les comparer.</p>
      <div className={s.choices}>
        {controls[key].choices.filter(x => x !== r[key] && (key !== 'encore' || x !== r.move)).map(x =>
          <button key={x} onClick={() => onApply({ ...r, [key]: x })}>{labels[x]}</button>)}
      </div>
      <button onClick={() => choose(undefined)}><ArrowLeft/> Autre détail</button>
    </> : <>
      <p>Tu peux modifier ton prompt. Tu peux aussi changer toi-même un détail, sans IA.</p>
      <button className={s.primary} onClick={onRewrite}>Modifier mon prompt <ChevronRight/></button>
      {(Object.keys(controls) as Tuning[]).map(field => {
        const { Icon, name } = controls[field];
        return <button key={field} onClick={() => choose(field)}><Icon/> {name} · {labels[r[field]]}</button>;
      })}
    </>}
    <button onClick={onBack}>Revenir à mon essai</button>
  </>;
}

export function origin(trial: Trial) {
  return trial.codex ? trial.tuned ? 'Idée de Codex retouchée par toi' : 'Idée de Codex'
    : trial.tuned ? 'Essai du jeu retouché par toi' : 'Essai créé par le jeu';
}

export function Compare({ before, trial, replay, select }: {
  before: Rule; trial: Trial; replay: (rule: Rule) => void; select?: () => void;
}) {
  const diff = differences(before, trial.rule);
  const [watchingPrevious, preview] = useState(false);
  return <details className={s.compare}>
    <summary>Comparer mes deux essais</summary>
    {diff.length ? <ul>
      {diff.map(d => <li key={d.key}><strong>{d.name}</strong> {d.from} <ArrowRight aria-label="devient"/> {d.to}</li>)}
    </ul> : <p>Les deux réactions sont identiques. Le même prompt peut redonner le même résultat.</p>}
    <button onClick={() => { preview(true); replay(before); }}><RotateCcw/> Rejouer le précédent</button>
    <button onClick={() => { preview(false); replay(trial.rule); }}><Play/> Rejouer le nouveau</button>
    {watchingPrevious && select && diff.length > 0 && <p role="status">Tu regardes le précédent. Le nouveau reste sélectionné.</p>}
    {select && diff.length > 0 && <button onClick={select}><Check/> Je préfère le précédent</button>}
  </details>;
}

/** The child's sentence next to what the game kept from it. */
export function MyWords({ sentence }: { sentence: string }) {
  return <>
    <blockquote><strong>Ta phrase</strong> « {sentence} »</blockquote>
    <Ignored words={readPrompt(sentence).ignored}/>
  </>;
}

export function ReviewTrial({ trial, sentence }: { trial: Trial; sentence?: string }) {
  return <div className={s.ticket} role="status">
    <strong>{sentence ? 'Ce que le jeu a gardé' : 'Ton prompt'}</strong>
    <p>{instruction(trial.rule)}</p>
    <strong>{origin(trial)}</strong>
    <p>{choreography(trial.rule)}</p>
  </div>;
}

export function WishLine({ wish }: { wish: Wish }) {
  const values = [wish.rhythm && labels[wish.rhythm], wish.hue && labels[wish.hue]].filter(Boolean);
  return values.length ? <p className={s.wish}>À vérifier · {values.join(' · ')}</p> : null;
}

type Rhythm = Rule['rhythm'];
export function Prediction({ goal, choose }: { goal?: Rhythm; choose: (value?: Rhythm) => void }) {
  return <details className={s.compare}>
    <summary>Choisir un rythme à vérifier</summary>
    <p>Quel rythme aimerais-tu ? Tu vérifieras après l’essai. Codex ne reçoit pas ce souhait.</p>
    <div className={s.choices}>
      {rhythms.map(value => <button key={value} aria-pressed={value === goal}
        onClick={() => choose(value)}>{labels[value]}</button>)}
      {goal && <button onClick={() => choose()}>Sans préférence</button>}
    </div>
  </details>;
}

export function Verdict({ trial, goal, adjust }: { trial: Trial; goal: Rhythm; adjust: () => void }) {
  const [answer, set] = useState<boolean>();
  const ok = trial.rule.rhythm === goal;
  const why = trial.tuned ? 'Tu peux régler le rythme toi-même.'
    : trial.codex ? 'Codex ne connaissait pas ton souhait.' + (trial.rule.trigger === 'sieste'
      ? ' Pour un réveil, le jeu lui conseille un rythme doux.' : ' Il a choisi un rythme avec les règles du jeu.')
    : 'Le jeu a choisi ce rythme sans regarder ton souhait.';
  return <div className={s.verdict}>
    <p>Tu voulais « {labels[goal]} ». Le rythme te semble-t-il juste ?</p>
    <div className={s.choices}>
      <button onClick={() => set(true)} aria-pressed={answer === true}>Oui</button>
      <button onClick={() => set(false)} aria-pressed={answer === false}>Non</button>
    </div>
    {answer !== undefined && <>
      <p role="status">{ok === answer ? 'Bien observé ! ' : 'Regarde le premier geste. '}
        {ok ? 'Le rythme correspond. ' : 'Tu as obtenu « ' + labels[trial.rule.rhythm] + ' ». '}{why}</p>
      {!ok && <button onClick={adjust}>Essayer « {labels[goal]} »</button>}
    </>}
  </div>;
}
