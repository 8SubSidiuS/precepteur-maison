import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Dices, MessageCircle, PencilLine, Play } from 'lucide-react';
import { matches, type Idea, type Rule } from '@/shared/piko';
import { captionFor, chances, context, cueFor, examplesFor, moods, nextWord,
  type Caption, type Cue, type Example } from '@/engines/piko/captions';
import { defaults, labels, type Island } from './game';
import { Lagoon, type Reaction } from './Lagoon';
import s from './piko.module.css';

const moments = {
  calin: 'après un câlin', gouter: 'au goûter', sieste: 'au réveil',
  memoire: 'après le mémo', revision: 'après le quiz',
};
const voices = { joie: 'Youpi !', eau: 'Plouf !', calme: 'Chut…' };
const sources = { original: 'Jeu de départ', active: 'Ton jeu', past: 'Ancienne version' };
const capital = (word: string) => word[0].toUpperCase() + word.slice(1);
const effectText = (effect: Idea['effect']) => labels[effect].toLowerCase();
function phrase({ move, effect }: Idea) {
  return 'Je ' + move + ' avec des ' + effectText(effect) + ' !';
}

export function Speech({ line }: { line: Caption }) {
  return <div className={s.speech} data-mood={line.mood} role="status">
    <strong>{voices[line.mood]}</strong> {phrase(line)}
  </div>;
}

function Examples({ rows, total }: { rows: Example[]; total: number }) {
  return <details className={s.compare}>
    <summary>Voir les exemples ({rows.length}/{total})</summary>
    <ul className={s.corpus}>
      {rows.map((r, i) => <li key={i}>
        <small>{sources[r.source]} · {labels[r.trigger]}</small>
        <span>{phrase(r)}</span>
      </li>)}
    </ul>
    <p>Le jeu prend les cinq réactions actuelles. Pour chacune, il ajoute jusqu’à deux anciennes versions. Une même phrase compte une seule fois par moment.</p>
    <p>Un moment qui a trois exemples sort plus souvent qu’un moment qui en a un seul. C’est un biais. Il vient du choix des exemples.</p>
  </details>;
}

function Chances({ rows, rule }: { rows: Example[]; rule: Rule }) {
  const count = chances(rows, rule);
  return <p>{count === rows.length ? 'Chaque exemple restant donne la bonne phrase. Vérifie-la en jouant !'
    : 'Avec ce début, la bonne phrase a ' + count + (count > 1 ? ' chances' : ' chance') + ' sur ' + rows.length + ' de sortir.'}</p>;
}

function How() {
  return <details className={s.compare}>
    <summary>Et une grande IA comme Codex ?</summary>
    <p>Ici, la mini-IA choisit seulement deux mots : le geste, puis l’effet. Le jeu écrit le reste. Rien ne sort de ton appareil.</p>
    <p>Une grande IA a appris avec énormément de textes. Elle écrit morceau par morceau. Un morceau peut être un mot ou un bout de mot.</p>
    <p>Un prompt précis l’aide pour cette réponse. Mais il ne lui apprend rien de nouveau. Même une phrase qui a l’air juste peut être fausse.</p>
  </details>;
}

type Attempt = { move?: Idea['move']; effect?: Idea['effect'] };
export function CaptionStudio({ island, rule, reaction, play, close, save, create }: {
  island: Island; rule: Rule; reaction?: Reaction; play: () => void; close: () => void;
  save: (mood?: Caption['mood']) => void; create: (idea: Idea) => void;
}) {
  const { trigger } = rule;
  const existing = captionFor(island, rule);
  const [mood, style] = useState<Caption['mood']>(existing?.mood ?? 'joie');
  const [cue, setCue] = useState<Cue>('short');
  const [editing, edit] = useState<Cue>();
  const [attempt, write] = useState<Attempt>({});
  const [guess, predict] = useState<Idea['move' | 'effect']>();
  const [inspected, inspect] = useState(false);
  const [verdict, answer] = useState<boolean>();
  const [previous, remember] = useState<Idea>();
  const { move, effect } = attempt;
  const all = examplesFor(island, defaults);
  const pool = context(all, trigger, cue);
  const rows = move ? pool.filter(row => row.move === move) : pool;
  const gestures = nextWord(pool, 'move');
  const effects = nextWord(rows, 'effect');
  const words = move ? effects.words : gestures.words;
  const generated = move && effect ? { trigger, move, effect } : undefined;
  const correct = !!generated && matches(rule, generated);
  const decided = verdict !== undefined && correct === verdict;
  const moment = moments[trigger];
  const cueText = {
    short: 'Je', live: 'Dans mon jeu actuel, je', moment: capital(moment) + ', je', current: 'Dans mon jeu actuel, ' + moment + ', je',
  };
  const step = editing ? 'edit' : decided ? 'result' : inspected ? 'verify' : effect ? 'test' : move ? 'effect' : 'move';
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const panel = heading.current?.closest('section');
    if (panel) panel.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
    panel?.parentElement?.scrollIntoView?.({ block: 'start' });
  }, [step, cue]);

  function restart(next: Cue) {
    if (generated) remember(generated);
    edit(undefined);
    setCue(next);
    write({});
    answer(undefined);
    inspect(false);
    predict(undefined);
  }
  const starts = <button className={s.linkAction} onClick={() => edit(cue)}>Modifier mon prompt</button>;
  const filtered = editing && context(all, trigger, editing);
  const recent = editing === 'current' || editing === 'live';
  const specific = editing === 'moment' || editing === 'current';

  return <div className={s.grid} data-bubbles>
    <div className={s.play}>
      <div className={s.view}>
        <Lagoon days={island.days} decor={island.shows?.[0]?.set} friend={island.lagoon?.friend}
          flower={false} asleep={false} reaction={reaction}/>
        {!editing && decided && correct ? <Speech line={{ ...rule, mood }}/> :
          <div className={s.speech} role="status">{cueText[editing ?? cue]} {!editing && move && <>{move} avec des </>}
            {!editing && effect ? effectText(effect) + ' !' : <b className={s.blank}>…</b>}</div>}
      </div>
      <p className={s.note}>{inspected && !editing ? 'Dans ton jeu, Piko ' + rule.move + ' avec des ' + effectText(rule.effect) + '.'
        : 'Raconte ce que fait Piko ' + moment + '.'}</p>
    </div>
    <section className={s.panel} aria-label="La bulle de Piko">
      <button className={s.back} onClick={close}><ArrowLeft/> Mon île</button>
      <p className={s.kicker}><MessageCircle/> Ma bulle de BD · Mini-IA</p>
      <h2 tabIndex={-1} ref={heading}>{editing ? 'Quels indices ajouter ?' : decided ? correct ? 'Choisis le ton de Piko' : 'Une phrase à corriger'
        : inspected ? 'La phrase dit-elle vrai ?' : effect ? 'Vérifie avec Piko' : move ? 'Et le mot suivant ?' : 'Quel mot va sortir ?'}</h2>
      {editing && filtered ? <>
        <p>Ajoute ou retire des mots. Regarde quels exemples restent.</p>
        <div className={s.row}>
          <button aria-pressed={specific} onClick={() => edit(cueFor(!specific, recent))}>
            {specific && <Check/>}{capital(moment)}</button>
          <button aria-pressed={recent} onClick={() => edit(cueFor(specific, !recent))}>
            {recent && <Check/>}Dans mon jeu actuel</button>
        </div>
        <div className={s.filter} role="status">
          <strong>{filtered.length === 1 ? '1 exemple gardé' : filtered.length + ' exemples gardés'} sur {all.length}</strong>
          <div>{all.map((r, i) => <span key={i} aria-hidden={!filtered.includes(r)} data-kept={filtered.includes(r)}>
            {labels[r.trigger]}{r.source === 'past' && ' · avant'}
          </span>)}</div>
          <Chances rows={filtered} rule={rule}/>
        </div>
        <button className={s.primary} onClick={() => restart(editing)}>Essayer ce prompt</button>
        <button className={s.linkAction} onClick={() => edit(undefined)}>Revenir à mon essai</button>
      </> : !generated ? <>
        {!move ? <>
          <p>{cue === 'short' ? 'Une mini-IA, c’est une toute petite intelligence artificielle. Elle tire un mot au sort dans ses exemples. Ton prompt dit seulement « Je… » : elle les prend tous.'
            : 'Avec « ' + cueText[cue] + '… », il reste ' + pool.length + (pool.length > 1 ? ' exemples.' : ' exemple.')}</p>
          {gestures.words.length > 1 && <small>Plus un mot a de perles, plus il a de chances de sortir. Touche un mot pour deviner.</small>}
        </> : <>
          <p>{guess && (guess === move ? 'Tu l’avais deviné ! ' : 'Tu pensais à « ' + guess + ' ». ')}
            Après « {move} », la mini-IA cherche l’effet dans les phrases qui ont ce geste.</p>
        </>}
        <div className={s.odds} aria-label={move ? 'Effets possibles' : 'Gestes possibles'} role="group">
          {words.map(({ word, count }) => {
            const content = <>
              <span>{labels[word]}</span>
              <span className={s.dots} aria-hidden="true">{rows.map((_, i) => <i key={i} data-full={i < count}/>)}</span>
              <span>{count} sur {rows.length}</span>
            </>;
            return !move && words.length > 1
              ? <button key={word} aria-pressed={guess === word} onClick={() => predict(guess === word ? undefined : word)}>{content}</button>
              : <div key={word}>{content}</div>;
          })}
        </div>
        <button className={s.primary} onClick={() => move ? write({ move, effect: effects.draw() }) : write({ move: gestures.draw() })}>
          <Dices/> {move ? 'Tirer un effet au sort' : 'Tirer un geste au sort'}</button>
        {move && guess && guess !== move && <small>La mini-IA tire au sort. Le mot le plus fréquent ne sort pas à tous les coups.</small>}
        <Examples key={'examples-' + step} rows={rows} total={all.length}/>
        {starts}
        <How/>
      </> : <>
        <blockquote>{phrase(generated)}</blockquote>
        {!inspected && <p>Une phrase peut sembler vraie. Regarde le premier geste et ce qui apparaît autour de Piko.</p>}
        {!decided && <button className={inspected ? '' : s.primary} onClick={() => { inspect(true); play(); }}>
          <Play/> {inspected ? 'Revoir la réaction' : 'Voir la vraie réaction'}</button>}
        {inspected && !decided && <>
          <div className={s.row}>
            <button onClick={() => answer(true)}>Ça correspond</button>
            <button onClick={() => answer(false)}>Je vois une erreur</button>
          </div>
          {verdict !== undefined && <p role="status">{correct ? 'Compare le premier geste et l’effet. Le dernier geste ne compte pas ici.'
            : rule.move !== move ? 'Observe le premier geste. Piko ' + rule.move + '.' : 'Observe l’effet. Piko fait apparaître des ' + effectText(rule.effect) + '.'}</p>}
        </>}
        {decided && <>
          {correct ? <>
            <p>{cue === 'short' ? 'Cette fois, la phrase est juste, par chance. La mini-IA ne savait pas de quel moment tu parlais.' :
              'La phrase décrit bien la réaction. Ton prompt a guidé le choix des exemples.'}</p>
            <div className={s.row}>{moods.map(key => <button key={key} aria-pressed={mood === key}
              onClick={() => style(key)}>{voices[key]}</button>)}</div>
            <button className={s.primary} onClick={() => save(mood)}>Garder la bulle dans mon jeu</button>
          </> : <>
            <p>Bien vu ! {rows.some(r => r.trigger === trigger && r.effect === effect)
              ? 'Cette phrase décrit une ancienne version de ta réaction.' : 'Cette phrase va avec un autre moment du jeu.'}
              {cue === 'moment' ? ' La mini-IA a aussi vu tes anciennes réactions.' : ' Ton prompt ne dit pas quand.'}</p>
            <button className={s.primary} onClick={() => edit(cue)}>
              <PencilLine/> Préciser mon prompt</button>
            {!island.draft && <details className={s.compare}><summary>Et si cette erreur me plaît ?</summary>
              <p>Tu peux en faire une nouvelle réaction. Tu la testeras avant de changer ton jeu.</p>
              <button onClick={() => create(generated)}>En faire mon prompt</button>
            </details>}
          </>}
          {previous && <div className={s.wish}>Avant · {phrase(previous)}</div>}
          {correct && starts}
          <button className={s.linkAction} onClick={() => restart(cue)}>Retenter avec le même prompt</button>
          <How/>
        </>}
      </>}
      {existing && <button className={s.linkAction} onClick={() => save()}>Retirer la bulle du jeu</button>}
    </section>
  </div>;
}
