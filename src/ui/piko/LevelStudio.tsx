import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, PencilLine, Play, RotateCcw, Undo2 } from 'lucide-react';
import type { Brief } from '@/shared/piko-level';
import { boardOf, goalCell, inspect, layoutOf, phrase, players, sample, sameRocks,
  toggleRock, trap, type Layout, type Levels } from '@/engines/piko/levels';
import { keepLevel, type Island } from './game';
import { cells, directions, position } from './reef';
import { Dive, Rock, ShellArt } from './Dive';
import { PikoFace } from './PikoFace';
import { Friend } from './Friends';
import { LevelPrompt } from './LevelPrompt';
import s from './piko.module.css';

const example = layoutOf(sample, 'example', trap);
const sources = { hand: 'Ton dessin', local: 'Plan du jeu', example: 'Exemple à réparer', codex: 'Plan de Codex' };
type Mode = 'home' | 'prompt' | 'test' | 'edit' | 'play';

function Board({ plan, trail, edit }: { plan: Layout; trail: number[]; edit?: (cell: number) => void }) {
  return <div className={s.reef} role="group" aria-label="Ton parcours, de A1 à E4" data-builder="true">
    {cells.map(cell => {
      const rock = plan.rocks.includes(cell);
      const goal = goalCell(plan.brief) === cell;
      const player = players.find(p => p.start === cell);
      const n = trail.indexOf(cell);
      const dir = n >= 0 ? directions.find(d => d.delta === trail[n + 1] - cell) : undefined;
      const name = player?.name ?? (rock ? 'Rocher' : goal ? 'Perle' : 'Eau');
      return <button key={cell} disabled={!edit || !!player || goal} className={s.tile}
        data-path={n >= 0} data-rock={rock} data-goal={goal} onClick={() => edit?.(cell)}
        aria-label={position(cell) + ' · ' + name + (n > 0 ? ' · pas ' + n : '')}>
        <small>{position(cell)}</small>
        {rock ? <Rock/> : goal ? <ShellArt/> : player ?
          cell === 0 ? <svg viewBox="-112 -91 224 182" aria-hidden="true"><PikoFace/></svg> :
            <svg viewBox="-45 -30 90 60" aria-hidden="true"><Friend index={0}/></svg>
          : dir && <span>{dir.symbol}</span>}
      </button>;
    })}
  </div>;
}

const lengthOf = (path: number[]) => path.length ? path.length - 1 + ' pas' : 'Bloqué';

export function LevelStudio({ island, update, child, day, calm, home, refused }: {
  island: Island; update: (fn: (value: Island) => Island) => void; child: string | null;
  day: string; calm: boolean; home: () => void; refused: boolean;
}) {
  const { draft, saved } = island.levels ?? { saved: [] };
  const [mode, screen] = useState<Mode>('home');
  const [active, select] = useState<Layout>();
  const [player, setPlayer] = useState(0);
  const [seen, mark] = useState(0);
  const [preview, setPreview] = useState<Brief['goal']>();
  const [guess, predict] = useState<number>();
  const [hypothesis, setHypothesis] = useState<number>();
  const [experiment, compare] = useState<{ goal: string; before: Layout }>();
  const plan = draft ?? active ?? saved[0]?.plan ?? example;
  const reason = experiment?.goal;
  const before = experiment && inspect(experiment.before);
  const moved = experiment && plan.rocks.length === experiment.before.rocks.length &&
    plan.rocks.filter(cell => !experiment.before.rocks.includes(cell)).length === 1;
  const [notice, say] = useState('');
  const [undo, remember] = useState<number[][]>([]);
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const display = mode === 'prompt' ? layoutOf({ ...plan.brief, goal: preview ?? plan.brief.goal }, 'hand', []) : plan;
  const report = inspect(plan);
  const possible = report.paths.filter(path => path.length > 0).length;
  const identity = JSON.stringify([plan.brief, plan.rocks]);
  useEffect(() => { mark(0); predict(undefined); setHypothesis(undefined); }, [identity]);
  const reviewed = seen === 3;
  const edited = !sameRocks(plan.rocks, plan.original);
  const testing = mode === 'test';
  const editing = mode === 'edit';
  const atHome = mode === 'home';

  useEffect(() => {
    if (mode === 'play') return;
    if (panel.current) panel.current.scrollTop = 0;
    root.current?.focus({ preventScroll: true });
    root.current?.scrollIntoView?.({ block: 'nearest' });
  }, [mode]);

  function change(fn: (levels: Levels) => Levels) {
    update(s => ({ ...s, levels: fn(s.levels ?? { saved: [] }) }));
  }
  function go(to: Mode) {
    say('');
    mark(0);
    predict(undefined);
    setHypothesis(undefined);
    if (to !== 'edit' && to !== 'test') compare(undefined);
    screen(to);
  }
  function begin(next: Layout, message = '') {
    change(levels => ({ ...levels, draft: next }));
    remember([]);
    select(undefined);
    go(next.source === 'hand' && !next.rocks.length ? 'edit' : 'test');
    say(message);
  }
  function revise(next: Layout, past = [...undo, plan.rocks].slice(-24)) {
    if (next === plan) { say('Retire un rocher avant d’en ajouter un autre.'); return; }
    change(levels => ({ ...levels, draft: next }));
    remember(past);
    mark(0);
    say('');
  }
  function archive() {
    if (!reviewed || report.hint) return;
    update(s => keepLevel(s, day, plan));
    select(undefined);
    remember([]);
    go('home');
    say(refused ? 'Ton parcours n’est pas enregistré. Préviens un adulte.' : 'Parcours prêt ! Essaie-le avec les deux amis.');
  }
  function play(next: Layout, who: number) {
    select(next); setPlayer(who); go('play');
  }
  if (mode === 'play' && active) return <Dive key={player} {...{ day, calm }} pearls={0} collected
    collect={() => {}} crew={home} home={() => go('home')}
    custom={{ board: boardOf(active, player), crab: player === 1, swap: () => setPlayer(1 - player) }}/>;

  return <div ref={root} tabIndex={-1} className={s.dive}>
    <div className={s.reefWrap}>
      <div className={s.reefTop}>
        <button className={s.back} onClick={atHome ? home : () => go('home')}><ArrowLeft/> {atHome ? 'Mon île' : 'Mes parcours'}</button>
        <span>{mode === 'prompt' ? 'Grille de départ' : editing ? plan.rocks.length + ' / ' + plan.brief.count + ' rochers' :
          testing && seen ? players[player].name + ' · ' + lengthOf(report.paths[player]) : 'Le lagon à deux départs'}</span>
      </div>
      <Board plan={display} trail={testing && seen ? report.paths[player] : []}
        edit={editing ? cell => revise(toggleRock(plan, cell)) : undefined}/>
      <div className={s.mapKey}><span>Piko · A1</span><span>Pince · A3</span><span>Perle · {display.brief.goal}</span></div>
    </div>
    <section className={s.panel} aria-label="Atelier des parcours" ref={panel}>
      {notice && <p role="status">{notice}</p>}
      {atHome && <>
        <h2>{draft ? 'Ton parcours en cours' : saved.length ? 'Mes parcours' : 'Un parcours pour deux'}</h2>
        {!draft && !saved.length ? <>
          <p>Le jeu propose ce plan. Piko peut atteindre la perle. Et Pince, le petit crabe ?</p>
          <button className={s.primary} onClick={() => begin(example)}>Vérifier le plan</button>
        </> : <>
          <p>{phrase(plan.brief)}</p>
          {draft ? <button className={s.primary} onClick={() => go('test')}>Reprendre mes tests</button> :
            <div className={s.row}>{players.map((who, i) => <button key={i} className={s.primary}
              onClick={() => play(plan, i)}><Play/> Jouer avec {who.name}</button>)}</div>}
          <button onClick={() => { remember([]); go('edit'); }}><PencilLine/> Déplacer des rochers</button>
        </>}
        <button className={s.lab} onClick={() => go('prompt')}><PencilLine/>
          <span>{draft || saved.length ? 'Améliorer mon prompt' : 'Inventer avec un prompt'}
            <small>Choisis la perle, les rochers et la règle.</small></span></button>
        {!!saved.length && <details className={s.compare}><summary>Mes parcours gardés ({saved.length}/6)</summary>
          <small>Le jeu garde tes six derniers parcours. Y jouer ne donne pas de perle.</small>
          {saved.map(({ day: date, plan: level }, i) => <div key={i} className={s.entry}>
            <strong>{date.split('-').reverse().join('/')} · {sources[level.source]}{!sameRocks(level.rocks, level.original) && ' retouché'}</strong>
            <p>{phrase(level.brief)}</p>
            <button onClick={() => play(level, 0)}>Jouer au parcours {saved.length - i}</button>
            {!draft && <button onClick={() => begin(level)}>Modifier ce parcours</button>}
          </div>)}
        </details>}
        {draft && <small>Ton parcours en cours ne change pas tes parcours gardés.</small>}
      </>}
      {mode === 'prompt' && <LevelPrompt child={child} preview={setPreview} initial={plan.brief} replacing={!!draft} back={() => go('home')} propose={begin}/>}
      {editing && <>
        <h2>{reason ?? 'À toi de dessiner'}</h2>
        {experiment && <p>{moved ? 'Un rocher a changé de place. Teste ton idée.' :
          'Pour comparer, déplace un seul rocher et garde la perle au même endroit.'}</p>}
        <p>{phrase(plan.brief)}</p>
        <p>Touche un rocher pour l’enlever. Touche l’eau pour en poser un. Les deux amis jouent chacun leur tour.</p>
        <button className={s.primary} onClick={() => go('test')}>Tester mes changements</button>
        <div className={s.row}>
          <button disabled={!undo.length} onClick={() => revise({ ...plan, rocks: undo.at(-1)! }, undo.slice(0,-1))}><Undo2/> Annuler</button>
          {edited && <button onClick={() => revise({ ...plan, rocks: plan.original })}><RotateCcw/> Plan de départ</button>}
        </div>
      </>}
      {testing && <>
        <p className={s.kicker}>{plan.source === 'hand' ? 'Ton dessin' : plan.source === 'codex' ? 'Codex a proposé ce plan.' : 'Ce plan vient du jeu.'}{edited && ' Tu l’as ensuite modifié.'}</p>
        <h2>Qui peut passer ?</h2>
        <blockquote>{phrase(plan.brief)}</blockquote>
        {!reviewed && <p>{seen ? 'Un seul test ne suffit pas. Teste aussi l’autre ami.' :
          'Observe les rochers. Devine qui va passer, puis teste les deux amis.'}</p>}
        {!seen && <details className={s.compare}><summary>Deviner avant de tester{guess === undefined ? '' : ' · ' + guess + ' sur 2'}</summary>
          <p>Combien d’amis arriveront à la perle ?</p>
          <div className={s.choices}>{[0,1,2].map(n => <button key={n} aria-pressed={guess === n}
            onClick={() => predict(n === guess ? undefined : n)}>{['Aucun', 'Un seul', 'Les deux'][n]}</button>)}</div>
          {guess === 1 && <div className={s.choices}>{players.map((who, i) =>
            <button key={i} aria-pressed={hypothesis === i} onClick={() => setHypothesis(i)}>{'Je pense à ' + who.name}</button>)}</div>}
        </details>}
        <div className={s.row}>{players.map((who, i) =>
          <button key={i} aria-pressed={!!seen && player === i} onClick={() => {
            setPlayer(i); mark(value => value | 1 << i);
          }}>{seen & 1 << i ? who.name + ' · ' + lengthOf(report.paths[i]) : 'Tester ' + who.name}</button>)}</div>
        {reviewed && guess !== undefined && <small>{guess === 1 && hypothesis !== undefined && possible === 1
          ? (report.paths[hypothesis].length ? 'Tu as trouvé qui passe !' : 'C’est l’autre ami qui passe. Quel rocher fait la différence ?')
          : guess === possible ? 'Tu avais bien deviné !' :
          'Tu avais dit ' + guess + ' sur 2. Le test montre ' + possible + ' sur 2. Observe les chemins.'}</small>}
        {reviewed && <p role="status">{report.hint ?? (plan.brief.challenge === 'egalite'
          ? 'Même distance pour les deux ! Le jeu a compté le chemin le plus court depuis chaque départ.'
          : 'Les deux chemins respectent ton prompt !')}</p>}
        {reviewed && before && experiment && !sameRocks(plan.rocks, experiment.before.rocks) &&
          <div className={s.compare}>
            <strong>{reason}</strong>
            <p>{moved ? 'Tu as changé un seul rocher. Quel chemin a changé ?' :
              'Plusieurs choses ont changé. Comment tester l’effet d’un seul rocher ?'}</p>
            {before.paths.map((path, i) => <p key={i}>{players[i].name} · {lengthOf(path)} → {lengthOf(report.paths[i])}</p>)}
            <p>Explique ton choix à voix haute. « Je garde ce plan parce que… »</p>
          </div>}
        {reviewed && !report.hint && <button className={s.primary} onClick={archive}><Check/> Garder mon parcours</button>}
        <button className={reviewed && report.hint ? s.primary : ''} onClick={() => go('edit')}>Déplacer des rochers</button>
        {reviewed && <details className={s.compare}><summary>Changer une chose et expliquer pourquoi</summary>
          <p>Garde la perle au même endroit. Déplace un seul rocher, puis teste les deux chemins. Quel est ton objectif ?</p>
          <div className={s.choices}>{['Débloquer un chemin', 'Réduire un détour', 'Équilibrer les distances'].map(choice =>
            <button key={choice} aria-pressed={reason === choice} onClick={() => compare({ goal: choice, before: plan })}>{choice}</button>)}</div>
          {reason && <p role="status">{reason} · {reason === 'Débloquer un chemin' ? 'Vérifie que chacun peut arriver.' :
            reason === 'Réduire un détour' ? 'Compte les pas avant et après.' : 'Compare la différence de pas entre les deux amis.'}</p>}
        </details>}
        {reviewed && edited && <details className={s.compare}><summary>Qu’ai-je amélioré ?</summary>
          {inspect({ ...plan, rocks: plan.original }).paths.map((path, i) => <p key={i}>
            <strong>{players[i].name}</strong> · {lengthOf(path)} → {lengthOf(report.paths[i])}</p>)}
        </details>}
        {reviewed && <details className={s.compare}><summary>Pourquoi tester les deux ?</summary>
          <p>Si on teste seulement Piko, on peut oublier un obstacle pour Pince. C’est un biais. Même le plan d’une IA doit être testé pour chaque ami.</p>
          <p>Le jeu cherche les chemins les plus courts, sans diagonale. Deux chemins de même longueur peuvent avoir plus ou moins de virages. Lequel est le plus facile ?</p>
        </details>}
      </>}
    </section>
  </div>;
}
