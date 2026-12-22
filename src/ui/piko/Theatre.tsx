import { useEffect, useRef, useState } from 'react';
import { Check, Play, Undo2 } from 'lucide-react';
import { triggers, type Rule, type Trigger } from '@/shared/piko';
import { labels, type Island, type Show } from './game';
import { friends } from './reef';
import s from './piko.module.css';

const sets = { lagon: 'Lagon', fete: 'Fête', etoiles: 'Nuit étoilée' };
const stories = [
  'Le soleil se lève. Peux-tu commencer et finir par le même geste ?',
  'La fête commence. Fais répéter un geste avant le grand final.',
  'Une étoile traverse le ciel. Fais trois gestes pour la saluer.',
];

export function Theatre({ island, defaults, day, refused, onPlay, onDecor, onSave }: {
  island: Island; refused: boolean; defaults: Record<Trigger, Rule>; day: string;
  onPlay: (rule: Rule) => void; onDecor: (decor: Show['set']) => void; onSave: (show: Show) => void;
}) {
  const [blocks, edit] = useState<Rule[]>([]);
  const [decor, setDecor] = useState<Show['set']>(island.shows?.[0]?.set ?? 'lagon');
  const [playing, setPlaying] = useState(-1);
  const [message, say] = useState('');
  const running = playing >= 0;
  const play = useRef(onPlay);
  useEffect(() => { play.current = onPlay; }, [onPlay]);
  useEffect(() => {
    if (playing < 0) return;
    play.current(blocks[playing]);
    const timer = window.setTimeout(() => {
      if (playing + 1 < blocks.length) setPlaying(playing + 1);
      else {
        setPlaying(-1);
        say('Fin du spectacle. Quel bloc changerais-tu pour la prochaine fois ?');
      }
    }, 2150);
    return () => window.clearTimeout(timer);
  }, [blocks, playing]);
  const changeSet = (value: Show['set']) => { setDecor(value); onDecor(value); say(''); };
  const buddy = friends[island.lagoon?.friend ?? 0];
  const options = triggers.map(k => island.rules.find(r => r.trigger === k) ?? defaults[k]);
  return <>
    <h2>Le spectacle de Piko et {buddy.name}</h2>
    <p>{stories[Object.keys(sets).indexOf(decor)]} Ou invente ton histoire.</p>
    <fieldset disabled={running}>
      <legend>Décor</legend>
      <div className={s.choices}>
        {(Object.keys(sets) as Show['set'][]).map(k =>
          <button key={k} aria-pressed={decor === k} onClick={() => changeSet(k)}>{sets[k]}</button>)}
      </div>
    </fieldset>
    <fieldset disabled={running || blocks.length === 4}>
      <legend>Choisis 2 à 4 blocs, dans l’ordre</legend>
      <div className={s.choices}>
        {options.map(rule => <button key={rule.trigger} onClick={() => { edit([...blocks,rule]); say(''); }}>
          {labels[rule.move]} · {labels[rule.effect]}</button>)}
      </div>
    </fieldset>
    <div className={s.program} aria-label="Mon programme">
      {!blocks.length && <span>Ton premier bloc viendra ici.</span>}
      {blocks.map((b,i) => <span key={i} data-lit={i === playing}>{i+1}. {labels[b.move]} · {labels[b.effect]}</span>)}
    </div>
    <div role="status" hidden={!message && !running}>{running ? 'Bloc ' + (playing+1) + ' sur ' + blocks.length : message}</div>
    {running ? <button className={s.primary} onClick={() => { setPlaying(-1); say('Spectacle arrêté.'); }}>Arrêter</button> : <>
      {blocks.length >= 2 && <>
        <button className={s.primary} onClick={() => setPlaying(0)}><Play/> Jouer le spectacle</button>
        <button onClick={() => { onSave({day, set:decor, blocks}); say(refused ? 'Ton spectacle n’est pas enregistré. Préviens un adulte.' : 'Ton spectacle est gardé. Retrouve-le dans « Mes spectacles ».'); }}><Check/> Garder mon spectacle</button>
      </>}
      {!!blocks.length && <button onClick={() => { edit(blocks.slice(0,-1)); say(''); }}><Undo2/>Retirer le dernier bloc</button>}
      {!!island.shows?.length && <details>
        <summary>Mes spectacles ({island.shows.length})</summary>
        <small>Le jeu garde tes six derniers spectacles.</small>
        {island.shows.map((show,i) => <button key={i} onClick={() => {
          changeSet(show.set); edit(show.blocks); say('Spectacle repris. Tu peux modifier les blocs.');
        }}>{sets[show.set]} · {show.blocks.map(b=>labels[b.move]).join(' → ')}</button>)}
      </details>}
    </>}
  </>;
}
