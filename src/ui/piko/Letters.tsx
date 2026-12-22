import { useState } from 'react';
import { ArrowRight, Check, ChevronRight, Play } from 'lucide-react';
import { effects, moves, type Idea, type Rule } from '@/shared/piko';
import { checkLetter, goalOf, promptHint, rehearsals, type Evidence } from '@/engines/piko/letters';
import { asIdea, instruction, labels, type Letter, type Trial } from './game';
import { Friend } from './Friends';
import { origin, PromptPad } from './PromptTools';
import s from './piko.module.css';

type PlayRule = (rule: Rule) => void;

export function Postcard({ letter }: { letter: Letter }) {
  const { name, message } = goalOf(letter);
  return <div className={s.postcard}>
    <svg viewBox="-45 -36 90 72" aria-hidden="true"><Friend index={letter.sender}/></svg>
    <div><strong>Lettre de {name}</strong><p>{message}</p></div>
  </div>;
}

export function EditLetter({ letter, edit, play, draft }: {
  letter: Letter; draft: Idea; edit: (idea: Idea) => void; play: PlayRule;
}) {
  const [typing, setTyping] = useState(true);
  const [hint, say] = useState('');
  const { field } = goalOf(letter);
  const original = letter.original.rule;
  function check(idea: Idea) {
    const advice = promptHint(letter, idea);
    if (advice) say(advice);
    else edit(asIdea(idea));
  }
  if (typing) return <PromptPad start={draft} onUse={check} check={idea => promptHint(letter, idea)}
    onBack={() => { say(''); setTyping(false); }}/>;
  return <>
    <p>Ton dernier prompt</p>
    <blockquote>{instruction(original)}</blockquote>
    <button onClick={() => play(original)}><Play/> Revoir ma réaction</button>
    <p>Quel mot veux-tu mettre dans ton prompt ?</p>
    <div className={s.choices}>
      {(field === 'effect' ? effects : moves).map(value =>
        <button key={value} onClick={() => check({ ...original, [field]: value })}>{labels[value]}</button>)}
    </div>
    {!!hint && <p role="status">{hint}</p>}
    <button onClick={() => setTyping(true)}>Avec mes mots</button>
  </>;
}

export function Rehearsals({ letter, evidence, gather, play, apply }: {
  letter: Letter; evidence: Evidence; gather: (stage: Evidence) => void; play: PlayRule; apply: (rule: Rule) => void;
}) {
  const first = letter.original.rule;
  const { name } = goalOf(letter);
  const { club, other, beach, end, size, frequency } = rehearsals(letter, evidence);
  function run(stage: Evidence) {
    gather(stage);
    const prediction = rehearsals(letter, stage).end;
    if (prediction) play({ ...first, encore: prediction });
  }
  const mixed = evidence === 'all' || evidence === 'context';
  return <>
    <p>{name} répète son spectacle sur {beach}. Une petite machine cherche le geste qui vient après « {labels[first.move]} ». Elle choisit le plus fréquent dans ses exemples.</p>
    <div className={s.rehearsals}>
      <strong>Derniers gestes au club</strong>
      <ul className={s.samples} data-ignored={evidence === 'context' || evidence === 'unknown'}>{club.map((move, i) =>
        <li key={i}>{labels[move]}</li>)}</ul>
      {mixed && <>
        <strong>Sur {beach}</strong>
        <ul className={s.samples}>{other.map((move, i) => <li key={i} data-place="outside">{labels[move]}</li>)}</ul>
      </>}
    </div>
    {!evidence ? <>
      <p>Que va-t-elle choisir ? Compare ensuite avec la demande de {name}.</p>
      <button className={s.primary} onClick={() => run('club')}>Voir son choix</button>
      <small>Les exemples sont inventés. Rien n’est envoyé à une IA.</small>
    </> : <>
      <blockquote role="status">
        <strong>{end ? labels[end] + ' · ' + frequency + ' sur ' + size : 'Aucun exemple ici'}</strong>
        <p>{evidence === 'club' ? 'La machine n’a que des exemples du club. Elle peut se tromper sur les goûts des autres. C’est un biais.'
          : evidence === 'unknown' ? 'La machine n’a que des exemples du club. Elle ne sait rien sur ' + beach + '. Ajoute les autres répétitions.'
          : evidence === 'all' ? 'Deux exemples de plus, mais la même réponse ! Le club a encore le plus d’exemples. Qu’est-ce qui est différent entre les deux groupes ?'
          : 'La machine compte seulement les exemples de cet endroit. Deux exemples, c’est encore peu. Vérifie avec la lettre.'}</p>
      </blockquote>
      {!mixed && <button className={s.primary} onClick={() => run(evidence === 'club' ? 'all' : 'context')}>Ajouter les autres répétitions</button>}
      {evidence === 'club' && <button onClick={() => run('unknown')}>Tenir compte du lieu</button>}
      {evidence === 'all' && <button className={s.primary} onClick={() => run('context')}>Tenir compte du lieu</button>}
      {evidence === 'context' && end && <>
          <button className={s.primary} onClick={() => apply({ ...first, encore: end })}>Essayer ce dernier geste <ChevronRight/></button>
          <button onClick={() => run('all')}>Comparer sans le lieu</button>
        </>}
      <details className={s.compare}><summary>Et comment fait une IA ?</summary>
        <p>Ici, la machine compte les gestes. Une IA qui écrit cherche les mots qui ont le plus de chances de venir ensuite. Sa phrase peut quand même être fausse.</p>
      </details>
    </>}
  </>;
}

export function InspectLetter({ letter, trial, play, adjust, keep, explore }: {
  letter: Letter; trial: Trial; play: PlayRule; adjust: (next: Rule) => void; keep: () => void; explore: () => void;
}) {
  const { name, field, change } = goalOf(letter);
  const { delta, fits } = checkLetter(letter, trial.rule);
  const [answer, setAnswer] = useState<'one' | 'many' | 'help'>();
  const [clue, say] = useState('');
  function restore(key: keyof Rule) {
    if (key === field) {
      say('Relis la lettre. C’est le changement que ' + name + ' aimerait garder.');
      return;
    }
    say('');
    adjust({ ...trial.rule, [key]: letter.original.rule[key] });
  }
  const prompt = field !== 'encore';
  return <>
    <p>{origin(trial)}</p>
    <div className={s.row}>
      <button onClick={() => play(letter.original.rule)}><Play/> Avant</button>
      <button onClick={() => play(trial.rule)}><Play/> Après</button>
    </div>
    {answer === undefined && prompt ? <>
      <p>Est-ce que seul le détail demandé a changé ?</p>
      <div className={s.choices}>
        <button onClick={() => setAnswer('one')}>Oui, lui seul</button>
        <button onClick={() => setAnswer('many')}>Je vois autre chose</button>
      </div>
      <button className={s.linkAction} onClick={() => setAnswer('help')}>Voir les différences</button>
    </> : <>
      <div className={s.proof} role="status">
        {fits ? <p>Seul le détail demandé a changé.</p> : <>
          <p>Quel changement veux-tu retirer ?</p>
          <div className={s.restore}>{delta.map(d => <button key={d.key} onClick={() => restore(d.key)}>
            <strong>{d.name}</strong> {d.from} <ArrowRight aria-label="devient"/> {d.to}</button>)}</div>
          {clue && <p>{clue}</p>}
        </>}
      </div>
      {fits ? <>
        <p>Tu as réussi le changement « {change} ». Tu veux le garder ?</p>
        <button className={s.primary} onClick={keep}><Check/> Garder dans mon jeu</button>
      </> : <>
        <small>{answer === 'one' ? 'Un autre détail a changé aussi. ' : ''}{trial.codex
          ? 'Codex a créé cette idée à partir de trois choix. Il ne connaissait ni ton ancienne réaction ni la lettre.'
          : 'Le jeu a complété ton prompt sans savoir quels détails garder.'}</small>
        <button onClick={explore}>Continuer sans la lettre</button>
      </>}
    </>}
  </>;
}
