import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Lightbulb, Play, RotateCcw, Shell, Undo2 } from 'lucide-react';
import { Friend } from './Friends';
import { PikoFace } from './PikoFace';
import { canSwim, cells, columns, directions, friends, position, reefOfDay, route, type Reef } from './reef';
import s from './piko.module.css';

export function ShellArt() {
  return <svg viewBox="-50 -50 100 100" aria-hidden="true">
    <g strokeLinejoin="round" strokeWidth="3" stroke="#88385b">
      <path d="M-26 24Q-56 -4 -36 -13Q-37 -29 -22 -28Q-11 -46 0 -33Q14 -46 22 -28Q37 -29 36 -13Q56 -4 26 24Z" fill="#ec7da0"/>
      <path d="M-36 -13L-18 17M-22 -28L-9 13M0 -33V3M22 -28L10 15M36 -13L20 16" stroke="#ffc2ce"/>
      <ellipse cy="21" rx="33" ry="13" fill="#ffb5a8"/>
      <ellipse cy="19" rx="24" ry="7" fill="#982b58"/>
      <circle r="20" cy="1" fill="#fffdf3" stroke="#d792c8"/>
      <path d="M-10 10Q7 19 14 2" fill="none" stroke="#ded9ff" strokeWidth="5" strokeLinecap="round"/>
      <path d="M13 -22L17 -34L21 -22L33 -18L21 -14L17 -3L13 -14L2 -18Z" stroke="#fff9cd" fill="#ffd442"/>
    </g>
  </svg>;
}

export function Rock() {
  return <svg viewBox="0 0 100 100" aria-hidden="true">
    <ellipse cx="50" cy="65" rx="42" ry="18" fill="#195666" opacity=".55"/>
    <path d="M11 59L23 34L43 21L72 25L91 56L79 72L43 77L17 69Z" fill="#62708a" stroke="#344862" strokeWidth="3"/>
    <path d="M13 57L24 35L44 22L71 26L56 45L33 48L26 63Z" fill="#a0adc0"/>
    <path d="M57 45L71 28L88 56L78 69L64 58Z" fill="#45516b"/>
    <path d="M26 32Q39 9 65 21L73 27L57 34L37 35Z" fill="#a4d75e" stroke="#50895a" strokeWidth="3"/>
    <path d="M41 23Q53 19 61 24" fill="none" stroke="#dfeca0" strokeWidth="4" strokeLinecap="round"/>
  </svg>;
}

export function Dive({ day, pearls, collected, calm, collect, home, crew, custom }: {
  custom?: { board: Reef; crab: boolean; swap: () => void };
  day: string; pearls: number; collected: boolean; calm: boolean; collect: () => void; home: () => void; crew: () => void;
}) {
  const [round, setRound] = useState(collected ? 1 : 0);
  const [board, setBoard] = useState(() => custom?.board ?? reefOfDay(day, round));
  const hero = custom?.crab ? 'Pince' : 'Piko';
  const [path, setPath] = useState([board.start]);
  const [hint, setHint] = useState(false);
  const [message, setMessage] = useState('');
  const [tick, setTick] = useState<number>();
  const [won, setWon] = useState(false);
  const [earned, setEarned] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const end = path.at(-1)!;
  const ready = end === board.goal;
  const running = tick !== undefined;
  const next = hint ? route(board, end)[1] : undefined;
  const current = won ? board.goal : path[tick ?? 0];
  const minimum = route(board).length - 1;
  const direction = (from: number, to: number) => directions.find(d => d.delta === to - from)!;
  const hintIndex = next !== undefined ? path.indexOf(next) : -1;
  const cue = next === undefined ? '' : hintIndex >= 0 ? 'Reviens sur la case ' + position(next) + '.' :
    'Essaie « ' + direction(end, next).name + ' » vers ' + position(next) + '.';

  useEffect(() => {
    wrap.current?.focus({ preventScroll: true });
    wrap.current?.scrollIntoView?.({ block: 'start' });
  }, [round]);
  useEffect(() => {
    if (tick === undefined) return;
    if (tick === path.length - 1) {
      setTick(undefined);
      setWon(true);
      if (!custom && !collected) { setEarned(true); collect(); }
      return;
    }
    const timer = window.setTimeout(() => setTick(tick + 1), 335);
    return () => clearTimeout(timer);
  }, [tick, path, collect, collected, custom]);

  function swim(to: number) {
    if (running || won) return;
    setHint(false);
    setMessage('');
    const back = path.indexOf(to);
    if (back >= 0) { setPath(path.slice(0, back + 1)); return; }
    if (ready) { setMessage('Le chemin est prêt. Lance ' + hero + ' !'); return; }
    if (!canSwim(board, end, to)) {
      setMessage(board.rocks.includes(to) ? 'Un rocher ! Essaie de le contourner.' : 'Avance d’une case, sans diagonale.');
      return;
    }
    setPath([...path, to]);
  }
  function again() {
    const next = reefOfDay(day, round + 1);
    setBoard(next);
    setPath([next.start]);
    setRound(round + 1);
    setHint(false);
    setMessage('');
    setWon(false);
    setEarned(false);
  }

  return <div ref={wrap} className={s.dive} tabIndex={-1} onKeyDown={event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const dir = directions.find(d => d.key === event.key);
    if (dir) { event.preventDefault(); if (!event.repeat) swim(end + dir.delta); }
  }}>
    <div className={s.reefWrap}>
      <div className={s.reefTop}>
        <button className={s.back} onClick={home}><ArrowLeft/> {custom ? 'Mes parcours' : 'Mon île'}</button>
        <span><Shell/> {custom ? 'Mon parcours' : round > 0 ? 'Parcours libre' : 'La perle du jour'}</span>
      </div>
      <div className={s.reef} role="group" aria-label="Le lagon, cinq colonnes de A à E et quatre lignes">
        {cells.map(i => {
          const index = path.indexOf(i);
          const rock = board.rocks.includes(i);
          const label = i === current ? hero : i === board.goal ? 'Perle' : rock ? 'Rocher' : index < 0 ? 'Eau' : 'Étape ' + index;
          return <button key={i} className={s.tile} data-hint={next === i} data-path={index >= 0}
            data-head={end === i && !won} data-goal={board.goal === i} data-rock={rock}
            disabled={won || running} aria-label={position(i) + ' · ' + label} onClick={() => swim(i)}>
            <small>{position(i)}</small>
            {rock ? <Rock/> : i === board.goal && !won ? <ShellArt/> :
              index >= 0 && index < path.length - 1 && <span>{direction(i, path[index + 1]).symbol}</span>}
            {end === i && i !== board.goal && index > 0 && <span>●</span>}
            {next === i && <b>?</b>}
          </button>;
        })}
        <svg className={s.swimmer} viewBox="-112 -91 224 182" aria-hidden="true"
          style={{ transform: 'translate(' + current % columns * 100 + '%, ' + Math.floor(current / columns) * 100 + '%)' }}>
          {custom?.crab ? <g transform="scale(2.4)"><Friend index={0}/></g> : <PikoFace happy={won}/>}
        </svg>
      </div>
    </div>
    <section className={s.panel} aria-label="La pêche aux perles">
      {won && custom ? <>
        <h2 role="status">{hero} a trouvé ta perle !</h2>
        <p>Ton chemin fait {path.length - 1} pas. Le plus court en fait {minimum}.</p>
        <button className={s.primary} onClick={custom.swap}>Jouer avec {custom.crab ? 'Piko' : 'Pince'}</button>
        <button onClick={home}>Mes parcours</button>
      </> : won ? <Treasure {...{ collected: earned, pearls, minimum, steps: path.length - 1, crew, home, again }}/> : <>
        <h2>Guide {hero} jusqu’à la perle</h2>
        <p>Touche les cases voisines ou utilise les flèches. Évite les rochers.</p>
        <div className={s.arrows}>
          {directions.map(dir => <button key={dir.key} disabled={running} aria-label={dir.name}
            onClick={() => swim(end + dir.delta)}>{dir.symbol}</button>)}
        </div>
        <div className={s.program} aria-label="Ton programme">
          {path.length === 1 ? <span>Départ {position(board.start)} · Perle {position(board.goal)}</span> :
            path.slice(1).map((cell, i) => <span key={cell} data-lit={i < (tick ?? 0)}>{direction(path[i], cell).symbol}</span>)}
        </div>
        <p role="status">{running ? hero + ' suit ton chemin…' : message || cue ||
          (ready ? 'Le chemin est prêt. Lance ' + hero + ' !' : hero + ' est en ' + position(end) + '. Choisis la case suivante.')}</p>
        <div className={s.row}>
          <button disabled={running || path.length === 1} onClick={() => swim(path[path.length - 2])}><Undo2/> Annuler</button>
          <button disabled={running || ready} onClick={() => { setMessage(''); setHint(true); }}><Lightbulb/> Indice</button>
        </div>
        <button className={s.primary} disabled={!ready || running}
          onClick={() => {
            wrap.current?.scrollIntoView?.({ block: 'start' });
            setTick(calm ? path.length - 1 : 0);
          }}><Play/> Lancer {hero}</button>
      </>}
    </section>
  </div>;
}

function Treasure({ collected, pearls, minimum, steps, crew, home, again }: {
  collected: boolean; pearls: number; minimum: number; steps: number; crew: () => void; home: () => void; again: () => void;
}) {
  const newcomer = friends.findIndex(f => f.pearls === pearls);
  const next = friends.find(f => f.pearls > pearls);
  return <>
    <p className={s.kicker}><Shell/> {steps} pas {steps === minimum && '· Chemin le plus court !'}</p>
    <h2 role="status">{collected ? 'Une perle pour ton île !' : 'Traversée réussie !'}</h2>
    {collected && newcomer >= 0 ? <>
      <svg viewBox="-45 -30 90 60" className={s.newFriend} aria-hidden="true"><Friend index={newcomer}/></svg>
      <p>{friends[newcomer].name} rejoint ton île !</p>
    </> : <p>{!collected && 'Tu as déjà la perle du jour. '}{next ? 'Prochain ami à ' + next.pearls + ' perles.' :
      'Tous les amis de Piko habitent sur ton île.'}</p>}
    <button className={s.primary} onClick={crew}>Voir mes amis</button>
    <button onClick={again}><RotateCcw/> Autre parcours</button>
    <button onClick={home}>Revenir à Piko</button>
  </>;
}
