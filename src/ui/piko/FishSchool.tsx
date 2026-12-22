import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronRight, Play } from 'lucide-react';
import { audit, candidates, changeOne, cueNames, cues, examples, expected, firstGoal, probes, readDance, sentence, train, visitors,
  type Addition, type Cue, type Gesture, type Goal, type Guest, type Lesson, type School } from '@/engines/piko/fish';
import { moves } from '@/shared/piko';
import { compose, keepSchool, labels, type Island } from './game';
import { DailyPair } from './DailyPair';
import { Lagoon, type Reaction } from './Lagoon';
import { description, Shoal, Visitor } from './Visitors';
import s from './piko.module.css';

function Prompt({ goal, set, start }: { goal: Goal; set: (g: Goal) => void; start: (g: Goal) => void }) {
  const [sentenceInput, write] = useState<string>();
  if (sentenceInput !== undefined) {
    const read = readDance(sentenceInput);
    return <>
      <label htmlFor="piko-dance">Donne une consigne en deux parties. Commence par « Si… » et ajoute « Sinon… ».</label>
      <textarea id="piko-dance" className={s.prompt} rows={3} value={sentenceInput} autoComplete="off"
        spellCheck={false} autoCorrect="off" maxLength={150} onChange={event => write(event.currentTarget.value)}/>
      <small>Ta phrase reste ici. Le jeu garde seulement l’indice et les deux gestes.</small>
      <div role="status">{read.goal ? <blockquote>{sentence(read.goal)}</blockquote> : read.hint}</div>
      {read.goal && <button className={s.primary} onClick={() => read.goal && start(read.goal)}>Utiliser ce prompt</button>}
      <button onClick={() => write(undefined)}>Choisir avec les boutons</button>
    </>;
  }
  const change = (key: 'yes' | 'no', move: Gesture) => {
    const other = key === 'yes' ? 'no' : 'yes';
    set({ ...goal, [key]: move, [other]: goal[other] === move ? goal[key] : goal[other] });
  };
  return <>
    <p>Apprends à Piko à saluer les poissons avec deux gestes différents. Ta consigne s’appelle un prompt.</p>
    <fieldset><legend>Quel indice doit-il suivre ?</legend><div className={s.row}>
      <button aria-pressed={goal.cue === 'mark'} onClick={() => set({ ...goal, cue: 'mark' })}>Le motif</button>
      <button aria-pressed={goal.cue === 'tail'} onClick={() => set({ ...goal, cue: 'tail' })}>La queue</button>
    </div></fieldset>
    {(['yes', 'no'] as const).map(key => <fieldset key={key}>
      <legend>{key === 'no' ? 'Sinon…' : goal.cue === 'mark' ? 'Si le poisson porte une étoile…' : 'Si le poisson a la queue ronde…'}</legend>
      <div className={s.gestures}>{moves.map(move => <button key={move} aria-pressed={goal[key] === move}
        onClick={() => change(key, move)}>{labels[move]}</button>)}</div>
    </fieldset>)}
    <button className={s.primary} onClick={() => start(goal)}>Relire mon prompt <ChevronRight/></button>
    <button className={s.linkAction} onClick={() => write(sentence(goal))}>Écrire avec mes mots</button>
  </>;
}

function Options({ goal, choose }: { goal: Goal; choose: (move: Gesture) => void }) {
  return <div className={s.row}>{[goal.yes, goal.no].map(move =>
    <button key={move} onClick={() => choose(move)}>{labels[move]}</button>)}</div>;
}

function Report({ goal, extra, hunch, next }: { goal: Goal; extra?: Addition; hunch?: Cue; next: (step: 'choose' | 'final') => void }) {
  const { model, tests, passed } = audit(goal, extra);
  const mismatch = extra && extra.move !== expected(goal, extra.guest);
  return <>
    <p>{!extra && hunch && (hunch === model.cue ? 'Bien vu ! ' : 'Tu pensais ' + (hunch === 'mark' ? 'au motif' : 'à ' + cueNames[hunch]) + '. ')}
      Piko suit <strong>{cueNames[model.cue]}</strong>.{!extra && ' Ce qu’il a appris s’appelle un modèle.'}</p>
    {extra && <small>Ton exemple · {extra.guest} → Piko {extra.move}</small>}
    <div className={s.observations} role="status">
      {tests.map(t => <div key={t.guest} data-ok={t.wanted === t.actual}>
        <strong>{t.guest}</strong>
        <span>Piko {t.actual}</span>
        {t.wanted === t.actual ? <span><Check/> Comme prévu</span> : <span>Tu voulais « {t.wanted} »</span>}
      </div>)}
    </div>
    {passed ? <>
      <p>Lio et {extra?.guest} sont jaunes tous les deux. Un seul détail change : {cueNames[goal.cue]}. Grâce à ton exemple, Piko regarde maintenant ce détail, avec le même prompt.</p>
      <button className={s.primary} onClick={() => next('final')}>Inviter Suki <ArrowRight/></button>
    </> : <>
      <p>{!extra ? 'Dans les exemples, seul Lio est jaune. C’est aussi le seul à ' + (goal.cue === 'mark' ? 'porter une étoile' : 'avoir la queue ronde') + '. Piko a donc pu choisir le mauvais indice. C’est un biais.'
        : mismatch ? 'Tu as montré « ' + extra.move + ' » pour ' + extra.guest + '. Relis ton prompt. Quel geste irait avec ' +
          (goal.cue === 'mark' ? 'son motif' : 'sa queue') + ' ?'
        : extra.guest + ' reçoit le même geste que Lio. La couleur marche encore sur tous les exemples. Essaie l’autre poisson jaune.'}</p>
      <button className={s.primary} onClick={() => next('choose')}>{extra ? 'Changer mon exemple' : 'Ajouter un exemple'}</button>
    </>}
    <details className={s.compare}><summary>Comment Piko a-t-il choisi ?</summary>
      {examples(goal, extra).map(e => <p key={e.guest}>{e.guest} · {description(e.guest)} → {e.move}</p>)}
      <p>Le jeu lui donne trois indices possibles. Piko garde celui qui marche avec le plus d’exemples. En cas d’égalité, il prend d’abord la couleur, puis le motif, puis la queue.</p>
      <p>{model.matches.length === 1 ? 'Un seul indice marche à chaque fois : ' + cueNames[model.cue] + '.' :
        'Ici, plusieurs indices marchent aussi bien. Par exemple, ' + cueNames[model.matches[0]] + ' et ' + cueNames[model.matches[1]] + '.'}</p>
      <p>Nami et Plume servent seulement à vérifier. Piko n’apprend rien avec ces deux poissons.</p>
    </details>
  </>;
}

function Party({ dance, island, change }: {
  dance: NonNullable<School['saved']>; island: Island; change: (g: Goal) => void;
}) {
  const { goal, extra } = dance;
  const [guest, invite] = useState<Guest>('Zazou');
  const [comparison, compare] = useState<{ from: Guest; cue: Cue }>();
  const [reaction, play] = useState<Reaction>();
  const [guess, predict] = useState<Gesture>();
  const index = visitors.indexOf(guest);
  const model = train(examples(goal, extra));
  const move = model.predict(guest);
  // A greeting is a single gesture. A second gesture would make a prediction ambiguous.
  function show(choice?: Gesture, target = guest) {
    predict(choice);
    const gesture = model.predict(target);
    const rule = compose({ trigger: 'calin', move: gesture, effect: gesture === goal.yes ? 'etoiles' : 'bulles' }, 0);
    play(old => ({ rule: { ...rule, rhythm: 'doux' }, id: (old?.id ?? 0) + 1, preview: true }));
  }
  return <>
    <div className={s.play}>
      <Lagoon days={island.days} decor="fete" flower={false} asleep={false} guest={guest} reaction={reaction}/>
      <p className={s.note}>{guest} · {description(guest)}</p>
    </div>
    <section className={s.panel} aria-label="Le bal des poissons">
      <h2>{guest} arrive au bal !</h2>
      <blockquote>{sentence(goal)}</blockquote>
      {reaction ? <>
        {comparison ? <>
          <div className={s.fishPair}>
            {[comparison.from, guest].map(f => <figure key={f}><Visitor guest={f}/><figcaption>{f} · {model.predict(f)}</figcaption></figure>)}
          </div>
          <p role="status">Tu as changé {cueNames[comparison.cue]}. {model.predict(comparison.from) === move
            ? 'Même geste ! Ton modèle suit ' + cueNames[model.cue] + '.'
            : 'Le geste change aussi ! C’est cet indice que ton modèle suit.'}</p>
        </> : <p role="status">{guess ? guess === move ? 'Bien vu ! ' : 'Tu pensais à « ' + guess + ' ». ' : ''}
          Piko {move}. Ton modèle regarde {cueNames[model.cue]}.</p>}
        <button className={s.primary} onClick={() => {
          invite(visitors[(index + 1) % visitors.length]); play(undefined); predict(undefined); compare(undefined);
        }}>Invité suivant <ArrowRight/></button>
        <button onClick={() => show(guess)}><Play/> Revoir le geste</button>
        <details className={s.compare}><summary>Changer un seul indice</summary>
          <p>À ton avis, quel changement fera réagir Piko autrement ?</p>
          <div className={s.row}>{cues.map(cue => <button key={cue} onClick={() => {
            const other = changeOne(guest, cue);
            compare({ from: guest, cue }); invite(other); show(undefined, other);
          }}>{cue === 'color' ? 'Couleur' : cue === 'mark' ? 'Motif' : 'Queue'}</button>)}</div>
        </details>
      </> : <>
        <p>Devine le geste de Piko.</p>
        <Options goal={goal} choose={show}/>
        <button onClick={() => show()}><Play/> Voir le geste</button>
      </>}
      <details className={s.compare}><summary>Améliorer mon bal</summary>
        <p>Tu peux changer l’indice ou les gestes. Ton bal reste en place jusqu’à ce que tu gardes la nouvelle version.</p>
        <button onClick={() => change({ ...goal, cue: goal.cue === 'mark' ? 'tail' : 'mark' })}>Essayer avec {goal.cue === 'mark' ? 'la queue' : 'le motif'}</button>
        <button onClick={() => change(goal)}>Modifier mon prompt</button>
      </details>
    </section>
  </>;
}

const headings: Record<Lesson['step'], string> = {
  brief: 'Le bal des poissons', train: 'Ton prompt devient des exemples', report: 'Piko suit-il ton idée ?',
  choose: 'Un exemple qui change tout', final: 'Et pour Suki ?', reveal: 'Ton modèle est prêt !',
};

export function FishSchool({ island, update, day, home }: {
  island: Island; update: (fn: (value: Island) => Island) => void; day: string; home: () => void;
}) {
  const { draft, saved } = island.school ?? {};
  const { goal, extra, step } = draft ?? { goal: firstGoal, step: 'brief' };
  const [selected, select] = useState<Addition['guest']>();
  const [guess, predict] = useState<Gesture>();
  const [hunch, pick] = useState<Cue>();
  const [playedOn, play] = useState<string>();
  const party = saved && !draft;
  const daily = party && saved.day < day && playedOn !== day;
  const root = useRef<HTMLDivElement>(null);
  const stage = daily ? 'daily' : party ? 'play' : step;
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
    const panel = root.current?.querySelector('section');
    if (panel) panel.scrollTop = 0;
    root.current?.scrollIntoView?.({ block: 'nearest' });
  }, [stage]);
  function edit(next?: Lesson) {
    select(undefined);
    predict(undefined);
    if (next?.step !== 'report') pick(undefined);
    update(s => ({ ...s, school: { ...s.school, draft: next } }));
  }
  const brief = (idea: Goal) => edit({ goal: idea, step: 'brief' });
  const result = audit(goal, extra);
  const guests: readonly Guest[] = step === 'report' ? probes : step === 'choose' ? candidates :
    step === 'final' || step === 'reveal' ? ['Suki'] : ['Lio', 'Iris'];
  const actual = result.model.predict('Suki');
  const before = train(examples(goal)).predict('Suki');
  return <div ref={root} tabIndex={-1} className={s.school}>
    <button className={s.back} onClick={home}><ArrowLeft/> Mon île</button>
    <div className={s.grid}>
      {saved && daily ? <DailyPair key={day} dance={saved} day={day} play={() => play(day)}/> :
      saved && party ? <Party dance={saved} island={island} change={brief}/> : <>
        <div>
          <Shoal guests={guests} caption={step === 'train' || step === 'brief' ? guest => 'Piko ' + expected(goal, guest) : undefined}/>
          <p className={s.fishLegend}>{step === 'brief' || step === 'train' ? 'Les deux premiers exemples' :
            step === 'choose' ? 'À toi de choisir un exemple' :
            step === 'report' ? 'Ces poissons ne servent qu’aux tests' : 'Suki ne sert qu’au test'}</p>
        </div>
        <section className={s.panel} aria-label="Entraîner le modèle de Piko">
          <h2>{headings[step]}</h2>
          {step !== 'brief' && <blockquote>{sentence(goal)}</blockquote>}
          {step === 'brief' && <Prompt goal={goal} set={brief} start={g => edit({ goal: g, step: 'train' })}/>}
          {step === 'train' && <>
            <p>Le jeu a changé ton prompt en deux exemples, Lio et Iris. Ici, Piko est une toute petite intelligence artificielle. Pour chaque poisson, il voit trois indices et le geste à faire.</p>
            <fieldset><legend>À ton avis, quel indice va-t-il retenir ?</legend>
              <div className={s.row}>{cues.map(cue => <button key={cue} aria-pressed={cue === hunch}
                onClick={() => pick(hunch === cue ? undefined : cue)}>
                {cue === 'color' ? 'Couleur' : cue === 'mark' ? 'Motif' : 'Queue'}
              </button>)}</div>
            </fieldset>
            <button className={s.primary} onClick={() => edit({ goal, step: 'report' })}>Entraîner et tester Piko</button>
            <button onClick={() => brief(goal)}>Modifier mon prompt</button>
            <details className={s.compare}><summary>Et Codex ?</summary>
              <p>Codex est une grande IA qui a déjà appris. Ton prompt lui dit quoi faire. Ici, tu fais autre chose : tu choisis les exemples pour apprendre à Piko.</p>
            </details>
          </>}
          {step === 'report' && <Report goal={goal} extra={extra} hunch={hunch} next={next => edit({ goal, extra, step: next })}/>}
          {step === 'choose' && <>
            <p>Comme Lio, ces deux poissons sont jaunes. Trouve celui que Piko doit saluer avec un autre geste.</p>
            <div className={s.row}>{candidates.map(name => <button key={name}
              aria-pressed={selected === name} onClick={() => select(name)}>{name}</button>)}</div>
            {selected && <>
              <strong>Quel geste montrer pour {selected} ?</strong>
              <Options goal={goal} choose={move => edit({ goal, step: 'report', extra: { guest: selected, move } })}/>
              <small>Piko apprendra avec ton exemple. Puis le jeu refera les deux tests.</small>
            </>}
            <details className={s.compare}><summary>Revoir les exemples de départ</summary>
              {examples(goal).map(e => <p key={e.guest}>{e.guest} · {description(e.guest)} → {e.move}</p>)}
            </details>
          </>}
          {step === 'final' && <>
            <p>Piko n’a encore jamais vu Suki. Que va-t-il faire ?</p>
            <Options goal={goal} choose={move => { edit({ goal, step: 'reveal', extra }); predict(move); }}/>
            <button onClick={() => edit({ goal, step: 'reveal', extra })}>Vérifier sans deviner</button>
          </>}
          {step === 'reveal' && <>
            <p role="status">{guess && (guess === actual ? 'Bien vu ! ' : 'Tu pensais à « ' + guess + ' ». ')}
              Pour Suki, Piko aurait choisi « {before} ». Avec ton exemple, il choisit « {actual} ».</p>
            <p>Au début, Piko suivait la couleur. Maintenant, ton modèle suit {cueNames[result.model.cue]}.</p>
            <button className={s.primary} onClick={() => update(s => keepSchool(s, day))}>
              {saved ? 'Remplacer mon bal' : 'Ouvrir mon bal'}</button>
            <button onClick={() => brief(goal)}>Modifier mon prompt</button>
          </>}
          {(step === 'report' || step === 'choose' || step === 'final') &&
            <button className={s.linkAction} onClick={() => brief(goal)}>Repartir de mon prompt</button>}
          {saved && <button className={s.linkAction} onClick={() => edit()}>Retrouver mon bal sans changer</button>}
        </section>
      </>}
    </div>
  </div>;
}
