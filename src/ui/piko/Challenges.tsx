import { useState } from 'react';
import { Cherry, Leaf, Shell } from 'lucide-react';
import { daysBetweenIsoDays } from '@/engines/daily-life/day-clock';
import type { LessonEchoQuestion } from '@/ui/mission-end/lesson-echoes';
import type { Rule } from '@/shared/piko';
import { choreography, labels, sequence } from './game';
import s from './piko.module.css';

const symbols = [Cherry, Leaf, Shell];
const names = ['Cerises', 'Feuille', 'Coquillage'];
export function Memory({ wins, onWin }: { wins: number; onWin: () => void }) {
  const [pattern, setPattern] = useState(() => sequence(wins));
  const [mode, setMode] = useState<'show' | 'copy' | 'again' | 'won'>('show');
  const [count, setCount] = useState(0);
  const copy = mode === 'copy';
  const won = mode === 'won';
  return <>
    <p className={s.kicker}>Mémo · {wins} {wins > 1 ? 'victoires' : 'victoire'}</p>
    <h2>{won ? 'Bravo pour la suite !' : copy ? 'À toi de jouer' : mode === 'again' ? 'On regarde encore ?' : 'Garde la suite en tête'}</h2>
    <p>{won ? 'Tu peux essayer une nouvelle suite.' : copy ? 'Touche les dessins dans le même ordre.' : 'De gauche à droite, à ton rythme.'}</p>
    <ol className={s.pattern} aria-label="Suite à retenir">{pattern.map((id, i) => {
      const Icon = symbols[id];
      const hidden = copy && i >= count;
      return <li key={i} style={{ color: hidden ? 'inherit' : ['#bf374d', '#177153', '#6f4a9d'][id] }}>
        {hidden ? <span>?</span> : <><Icon aria-hidden/><span className="sr-only">{names[id]}</span></>}
      </li>;
    })}</ol>
    <p role="status" className="sr-only">{copy ? count + ' sur ' + pattern.length : mode === 'again' ? 'Essaie encore' : won ? 'Gagné' : ''}</p>
    {copy ? <>
      <div className={s.row}>{symbols.map((Icon, id) => <button key={id} aria-label={names[id]} onClick={() => {
        if (pattern[count] !== id) { setMode('again'); return; }
        if (count + 1 === pattern.length) { setMode('won'); onWin(); }
        setCount(count + 1);
      }}><Icon /></button>)}</div>
      <button onClick={() => setMode('show')}>Revoir la suite</button>
    </> : won ? <button className={s.primary} onClick={() => { setPattern(sequence(wins)); setMode('show'); }}>Nouvelle suite</button> :
      <button className={s.primary} onClick={() => { setCount(0); setMode('copy'); }}>Cacher les dessins</button>}
  </>;
}

type Question = Pick<LessonEchoQuestion, 'question' | 'answers'> & { explanation?: string };
export function quizOfDay(day: string, questions: Question[]): Question {
  const number = Math.abs(daysBetweenIsoDays('2020-01-01', day));
  if (questions.length) {
    const q = questions[number % questions.length];
    const start = number % q.answers.length;
    return { ...q, answers: [...q.answers.slice(start), ...q.answers.slice(0, start)] };
  }
  const a = 2 + number % 8;
  const b = 3 + Math.floor(number / 8) % 7;
  const n = a * b;
  const choices = [n - a, n, n + b];
  const rotate = (number + 1) % choices.length;
  return { question: 'Piko plante ' + a + ' rangées de ' + b + ' fleurs. Combien de fleurs en tout ?',
    answers: [...choices.slice(rotate), ...choices.slice(0,rotate)].map(v => ({ label: String(v), isCorrect: v === n })),
    explanation: a + ' × ' + b + ' = ' + n + '.' };
}
export function Quiz({ quiz, onAnswer, onClose }: { quiz: Question; onAnswer: () => void; onClose: () => void }) {
  const [checked, setChecked] = useState<number[]>([]);
  const [done, finish] = useState(false);
  const [question] = useState(quiz);
  const answers = question.answers.filter(a=>a.isCorrect);
  const exact = question.answers.every((a,i)=>checked.includes(i)===a.isCorrect);
  // Les réponses d’une leçon finissent parfois déjà par un point.
  const solution = answers.map(a=>a.label.trim().replace(/(?<!\.)\.$/,'')).join(' et ');
  function validate() { finish(true); onAnswer(); }
  return <>
    <p className={s.kicker}>La fleur du jour</p>
    <h2>Un petit quiz ?</h2>
    <p>{question.question}</p>
    {!done ? answers.length>1 ? <>
      <p>Choisis toutes les bonnes réponses.</p>
      {question.answers.map((answer,i)=><button key={i} aria-pressed={checked.includes(i)}
        onClick={()=>setChecked(checked.includes(i) ? checked.filter(n=>n!==i) : [...checked,i])}>
        {checked.includes(i) && '✓ '}{answer.label}
      </button>)}
      <button className={s.primary} disabled={!checked.length} onClick={validate}>Valider mes réponses</button>
    </> : question.answers.map((answer, i) =>
      <button key={i} onClick={() => { setChecked([i]); validate(); }}>{answer.label}</button>) :
      <>
        <p role="status">{exact ? 'Bien vu ! ' : answers.length > 1 ? 'Les bonnes réponses : ' : 'La bonne réponse : '}
          {solution}{/[!?…]$/.test(solution) ? '' : '.'} {question.explanation}</p>
        <p>Tu as essayé, une fleur a poussé sur l’île !</p>
        <button className={s.primary} onClick={onClose}>Revenir à Piko</button>
      </>}
  </>;
}

// Les règles créées deviennent les énigmes. Deux gestes identiques acceptent les deux réponses.
export function Puzzle({ rules, wins, play, onWin }: {
  rules: Rule[]; wins: number; play: (r: Rule) => void; onWin: () => void;
}) {
  const [target, setTarget] = useState(() => rules[Math.floor(Math.random() * rules.length)]);
  const [reply, setReply] = useState<Rule>();
  const clue = (rule: Rule) => choreography(rule) + ' ' + labels[rule.effect];
  const won = reply && clue(target) === clue(reply);
  return <>
    <p className={s.kicker}>Mes devinettes · {wins} {wins > 1 ? 'réussites' : 'réussite'}</p>
    <h2>Quelle action fait réagir Piko comme ça ?</h2>
    <blockquote>{choreography(target)} Regarde les {labels[target.effect].toLowerCase()}.</blockquote>
    <button onClick={() => play(target)}>Voir la réaction</button>
    <p role="status">{won ? 'Trouvé ! Tu connais bien ton jeu.' :
      reply ? 'Regarde ce que fait Piko. Essaie une autre action.' : 'Les réponses sont dans tes créations.'}</p>
    {won ? <button className={s.primary} onClick={() => {
      const other = rules.filter(r => r.trigger !== target.trigger);
      setTarget(other[Math.floor(Math.random() * other.length)]);
      setReply(undefined);
    }}>Nouvelle devinette</button> :
      <div className={s.choices}>{rules.map(r => <button key={r.trigger} onClick={() => {
        setReply(r);
        play(r);
        if (clue(target) === clue(r)) onWin();
      }}>{labels[r.trigger]}</button>)}</div>}
  </>;
}
