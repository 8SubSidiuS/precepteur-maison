import { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, PencilLine, Play } from 'lucide-react';
import type { Rule } from '@/shared/piko';
import { composeSelection, details, fromSide, readRemix, recipeText, selectVersion, sides, wishesMet,
  type Audition, type Recipe, type Side } from '@/engines/piko/audition';
import { choreography, instruction, labels } from './game';
import { WishLine } from './PromptTools';
import s from './piko.module.css';

type PlayRule = (rule: Rule) => void;
const colors = { lagon: '#2ee9e5', corail: '#ff7584', soleil: '#ffcf36', lilas: '#d1a2ff' };
const fields = { rhythm: 'Rythme', hue: 'Couleur', encore: 'Dernier geste' };

// Identical closed shells avoid hinting which source to pick.
function Oyster({ hue }: { hue?: Rule['hue'] }) {
  return <svg viewBox="0 0 108 88" aria-hidden="true">
    <ellipse cx="54" cy="79" rx="39" ry="5.5" fill="#134460" opacity=".14"/>
    <g stroke="#803b52" strokeWidth="2.6" strokeLinejoin="round">
      <path d="M37 67Q22 86 48 78L54 75L60 78Q86 86 71 67" fill="#ea7575"/>
      <path d="M39 72Q0 57 7 36Q8 31 16 28Q13 17 26 15Q30 4 43 9Q54 -1 65 9Q78 4 82 15Q95 17 92 28Q108 32 99 50Q92 63 69 72Z" fill="#ffa27e"/>
      <path d="M39 72L25 25Q29 15 37 19L50 71L45 18Q54 11 63 18L58 71L71 19Q79 15 83 25L69 72" fill="#ffe1a3" stroke="none"/>
      <path d="M16 28L42 65M26 15L46 65M43 9L51 66M65 9L57 66M82 15L62 65M92 28L66 65" fill="none" stroke="#c85a60" strokeLinecap="round"/>
      <path d="M36 67Q54 60 72 67L67 75H41Z" fill="#fff3cd"/>
      {hue && <>
        <path d="M8 52Q52 30 100 52C97 88 15 88 8 52Z" fill="#ffdec4"/>
        <ellipse cx="54" cy="54" rx="38" ry="12" fill="#b85b78"/>
        <circle cx="54" cy="44" r="22" fill={colors[hue]} stroke="#45395d"/>
        <path d="M37 47Q47 64 71 50Q59 69 42 57Z" fill="#665599" stroke="none" opacity=".26"/>
        <ellipse cx="47" cy="35" rx="7" ry="5" fill="white" stroke="none" transform="rotate(-25 47 35)"/>
      </>}
    </g>
    {!hue && <path d="M54 26L59 38L71 43L59 48L54 60L49 48L37 43L49 38Z" stroke="#803b52" strokeWidth="2.4" fill="#fff9dc"/>}
  </svg>;
}

export function ShellPair() {
  return <span aria-hidden="true" className={s.shellPair}><Oyster/><Oyster/></span>;
}

function Proof({ show }: { show: Audition }) {
  const author = show.codex;
  const source = author === 'none' ? 'Le jeu a créé les deux essais, sans Codex.'
    : (show.reused ? 'Codex avait déjà proposé ' : 'Codex a proposé ') + author +
      '. Le jeu a créé ' + (author === 'A' ? 'B' : 'A') + '.';
  const criteria = show.wish.hue || show.wish.rhythm;
  const fits = sides.filter(id => wishesMet(show[id], show.wish));
  return <div className={s.proof} role="status">
    <strong>{show.choice === 'neither' ? 'Tu as écarté les deux essais.' : 'Ton premier choix · ' + show.choice}</strong>
    <p>{source}</p>
    {show.earlier && <p>{show.earlier.choice === show.choice
      ? show.choice === 'neither' ? 'Tu as écarté les deux idées les deux fois.' : 'Tu préfères toujours le même essai.'
      : show.earlier.choice === 'neither' ? 'La dernière fois, tu avais écarté les deux essais.'
      : 'Ton avis a changé. La dernière fois, tu préférais l’essai qui porte aujourd’hui la lettre ' + show.earlier.choice + '.'}</p>}
    {criteria && <>
      <WishLine wish={show.wish}/>
      <p>{fits.length ? 'Seul ' + fits[0] + ' correspond à ton souhait.' :
        'Aucun des deux ne correspond à tout ce que tu voulais.'} Ton souhait n’a été envoyé à personne.</p>
    </>}
  </div>;
}

function Listen({ show, play }: { show: Audition; play: PlayRule }) {
  return <div className={s.row}>{sides.map(side =>
    <button key={side} onClick={() => play(show[side])}><Play/> Revoir {side}</button>)}</div>;
}

export function AuditionMemory({ show, play }: { show: Audition; play: PlayRule }) {
  return <details className={s.compare}>
    <summary>Comment j’ai choisi</summary>
    <Proof show={show}/>
    {sides.map(id => <button key={id} onClick={() => play(show[id])}>
      <Play/> {id} · {choreography(show[id])}</button>)}
    {show.recipe && <p>Ta version finale · {recipeText(show.recipe)}</p>}
    <button onClick={() => play(composeSelection(show)!.rule)}>Revoir mon choix final</button>
  </details>;
}

function Remix({ show, recipe, apply, back, accept }: {
  show: Audition; recipe: Recipe; apply: (next: Recipe) => void; back: () => void; accept: (next: Recipe) => void;
}) {
  const [text, write] = useState<string>();
  if (text !== undefined) {
    const read = readRemix(text, recipe, show.wish);
    const candidate = read.recipe && composeSelection({ ...show, recipe: read.recipe });
    return <>
      <label htmlFor="piko-remix">Indique le détail et sa lettre. Le reste ne change pas.</label>
      <textarea className={s.prompt} rows={3} id="piko-remix" maxLength={140} value={text}
        placeholder="Prends la couleur de B et le dernier geste de A." onChange={e => write(e.currentTarget.value)}
        autoComplete="off" autoCorrect="off" spellCheck={false}/>
      <div role="status">{candidate ? <blockquote>{choreography(candidate.rule)}</blockquote> : read.hint}</div>
      {read.recipe && <button className={s.primary} onClick={() => read.recipe && accept(read.recipe)}>Tester mon mélange</button>}
      <button onClick={() => write(undefined)}>Choisir avec les boutons</button>
    </>;
  }
  return <>
    <p>Les deux essais ont le même début. Choisis la suite, détail par détail.</p>
    {details.map(key => <fieldset key={key} className={s.blend}>
      <legend>{fields[key]}</legend>
      <div className={s.row}>
        {sides.map(id => <button key={id} aria-pressed={recipe[key] === id}
          onClick={() => apply({ ...recipe, [key]: id })}><b>{id}</b> {labels[show[id][key]]}</button>)}
        {key !== 'encore' && show.wish[key] && !sides.some(id => show[id][key] === show.wish[key]) && <button aria-pressed={recipe[key] === 'wish'}
          onClick={() => apply({ ...recipe, [key]: 'wish' })}>Mon souhait · {labels[show.wish[key]!]}</button>}
      </div>
    </fieldset>)}
    <blockquote>{recipeText(recipe)}</blockquote>
    <button className={s.primary} onClick={back}>Revoir ma version <ChevronRight/></button>
    <button onClick={() => write('')}><PencilLine/> Avec mes mots</button>
  </>;
}

export function AuditionPanel({ show, change, keep, play, exit, notice }: {
  show: Audition; change: (show: Audition) => void; play: PlayRule; exit: () => void; notice: string;
  keep: (rule: Rule, codex: boolean, tuned: true | undefined, audition: Audition) => void;
}) {
  const [active, select] = useState<Side>();
  const [editing, edit] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const final = composeSelection(show);
  const step = !show.choice ? 'blind' : editing ? 'mix' : 'result';
  useEffect(() => {
    const panel = title.current?.closest('section');
    if (panel) panel.scrollTop = 0;
    title.current?.focus({ preventScroll: true });
  }, [step]);
  function watch(side: Side) {
    select(side);
    change({ ...show, seen: show.seen | (side === 'A' ? 1 : 2) });
    play(show[side]);
  }
  function choose(choice: NonNullable<Audition['choice']>) {
    change(selectVersion(show, choice));
    if (choice !== 'neither') play(show[choice]);
  }
  function apply(recipe: Recipe) {
    const next = { ...show, recipe };
    change(next);
    play(composeSelection(next)!.rule);
  }
  return <>
    <h2 tabIndex={-1} ref={title}>{step === 'blind' ? 'Les essais mystère' :
      step === 'mix' ? 'Compose ta version' : 'Qui a proposé quoi ?'}</h2>
    {!show.choice ? <>
      <blockquote>{instruction(show.A)}</blockquote>
      <WishLine wish={show.wish}/>
      {notice && <small role="status">{notice}</small>}
      {show.earlier && <small>Ce sont tes deux essais gardés. Les lettres A et B ont pu changer de place. L’IA n’a rien refait.</small>}
      <p>{show.seen === 3 ? 'Quel essai préfères-tu ? Tu pourras le modifier.' :
        !show.seen ? 'Ouvre les deux coquillages. Observe le rythme, la couleur et le dernier geste.' : 'Ouvre aussi l’autre coquillage pour comparer.'}</p>
      <div className={s.shells}>{sides.map((side, i) => {
        const rule = show[side];
        const seen = !!(show.seen & (1 << i));
        return <button key={side} aria-pressed={active === side} onClick={() => watch(side)}>
          <Oyster hue={seen ? rule.hue : undefined}/><strong>{seen ? 'Revoir' : 'Voir'} {side}</strong>
          {seen && <small>{labels[rule.rhythm]}<br/>{labels[rule.hue]}<br/>puis {rule.encore}</small>}
        </button>;
      })}</div>
      {show.seen === 3 && <>
        <div className={s.row}>{sides.map(side => <button key={side} onClick={() => choose(side)}>Je choisis {side}</button>)}</div>
        <button className={s.linkAction} onClick={() => choose('neither')}>Aucun des deux</button>
      </>}
    </> : editing && show.recipe && final ? <>
      <Remix show={show} recipe={show.recipe} apply={apply} accept={r => { edit(false); apply(r); }}
        back={() => { edit(false); play(final.rule); }}/>
      <small>Le jeu assemble tes choix sans IA. Ta phrase n’est envoyée à personne.</small>

    </> : <>
      <Proof show={show}/>
      <details className={s.compare}><summary>{show.codex === 'none' ? 'Pourquoi cacher les noms ?' : 'Le nom de Codex change ton avis ?'}</summary>
        <p>Parfois, on aime une idée juste parce qu’elle vient d’une IA. Parfois, on la rejette pour la même raison. C’est un biais : le nom change ton avis, pas l’idée.</p>
        <p>Ici, tu as choisi sans connaître les noms. Qu’est-ce qui te plaît vraiment ? Tu peux encore changer d’avis.</p>
        <Listen show={show} play={play}/>
        <div className={s.row}>{sides.map(side => <button key={side}
          onClick={() => apply(fromSide(side))}>Prendre {side}</button>)}</div>
      </details>
      {show.earlier && <button onClick={() => apply(show.earlier!.recipe)}>Reprendre ma version précédente</button>}
      {final && <div className={s.ticket}>
        <strong>{final.tuned ? 'Ton mélange' : 'Ta version'}</strong>
        <p>{choreography(final.rule)}</p>
        {(show.wish.rhythm || show.wish.hue) && <small>{wishesMet(final.rule, show.wish)
          ? 'Ton souhait est respecté.' : 'Cette version ne suit pas ton souhait. C’est toi qui décides.'}</small>}
      </div>}
      <div className={s.row}>
        {final && <button onClick={() => play(final.rule)}><Play/> Rejouer</button>}
        <button className={final ? undefined : s.primary} onClick={() => {
          if (!show.recipe) apply({ rhythm: 'A', hue: 'B', encore: 'A' });
          edit(true);
        }}>Mélanger A et B</button>
      </div>
      {final && <button className={s.primary} onClick={() => keep(final.rule, final.codex, final.tuned, show)}><Check/> Garder dans mon jeu</button>}
    </>}
    {!editing && <button className={s.linkAction} onClick={exit}>Revenir à mon idée de départ</button>}
  </>;
}
