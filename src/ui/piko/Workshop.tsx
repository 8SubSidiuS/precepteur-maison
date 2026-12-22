import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, Play, RotateCcw, Sparkles } from 'lucide-react';
import { effects, hues, matches, moves, proposalSchema, triggers, type Idea, type Rule } from '@/shared/piko';
import { useDisponibiliteCodex } from '@/ui/atelier-codex/disponibilite';
import { asIdea, compose, instruction, labels, suggest, when, type Island, type Trial } from './game';
import { audition, type Audition, type Wish } from '@/engines/piko/audition';
import { AuditionPanel, ShellPair } from './AuditionPanel';
import { Compare, MyWords, Prediction, PromptPad, ReviewTrial, Tune, Verdict, WishLine } from './PromptTools';
import { EditLetter, InspectLetter, Postcard, Rehearsals } from './Letters';
import { checkLetter, goalOf } from '@/engines/piko/letters';
import { askCodex } from './askCodex';
import s from './piko.module.css';

const api = '/api/atelier-codex/piko';
const steps = [
  { title: 'Quand réagit Piko ?', field: 'trigger', choices: triggers },
  { title: 'Que fait Piko ?', field: 'move', choices: moves },
  { title: 'Quel effet veux-tu voir ?', field: 'effect', choices: effects },
] as const;

export function Workshop({ island, child, onChange, onTry, onKeep, onCloseLetter }: {
  island: Island; child: string | null; onChange: (idea: Idea, workshop: Island['workshop']) => void; onTry: (rule: Rule) => void;
  onCloseLetter: () => void;
  onKeep: (rule: Rule, codex: boolean, tuned?: true, audition?: Audition) => void;
}) {
  const idea = island.draft ?? suggest(island);
  const {index, trial, previous, variant} = island.workshop ?? {index:0,variant:0};
  const goal = island.workshop?.goal;
  const hueGoal = island.workshop?.hueGoal;
  const wish = { rhythm: goal, hue: hueGoal };
  const show = island.workshop?.audition;
  const preparing = show === 'prepare';
  const letter = island.workshop?.letter;
  const evidence = island.workshop?.evidence;
  const learning = letter && goalOf(letter).field === 'encore';
  const [tool, setTool] = useState<'write' | 'tune'>();
  // The child's sentence stays in memory while this workshop is open. It never enters the island or a request.
  const [written, setWritten] = useState<{ text: string; idea: Idea }>();
  const mine = written && instruction(written.idea) === instruction(idea) ? written.text : undefined;
  const step = steps[index];
  const prior = trial ? { previous: trial.rule, previousCodex: trial.codex, previousTuned: trial.tuned }
    : { previous, previousCodex: island.workshop?.previousCodex, previousTuned: island.workshop?.previousTuned };
  // La phrase grandit avec les choix. On ne montre pas l'effet proposé avant la troisième étape.
  const sentence = index === 0 ? `Quand ${when[idea.trigger]}, …`
    : index === 1 ? `Quand ${when[idea.trigger]}, ${idea.move}…` : instruction(idea);
  const title = useRef<HTMLHeadingElement>(null);
  const screen = show ? (preparing ? show : show.choice ? 'reveal' : 'compare') : tool ?? (trial ? 'trial' : index);
  const previousStep = useRef(screen);
  useEffect(() => {
    if (previousStep.current !== screen && title.current) {
      const panel = title.current.closest('section');
      if (panel) panel.scrollTop = 0;
      title.current.focus({ preventScroll: true });
    }
    previousStep.current = screen;
  }, [screen]);
  function setShow(value?: Audition | 'prepare', wants: Wish = wish) {
    setTool(undefined);
    setNotice('');
    onChange(asIdea(idea), { ...island.workshop, index: 3, variant, goal: wants.rhythm, hueGoal: wants.hue, audition: value });
  }
  function edit(next: number, draft = idea, wants: Wish = wish) {
    setNotice('');
    setTool(undefined);
    onChange(draft, { index: next, variant, ...(letter ? { letter } : { ...prior, goal: wants.rhythm, hueGoal: wants.hue }) });
  }
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const pending = useRef<AbortController | null>(null);
  const access = useDisponibiliteCodex(!step && (preparing || (!trial && !show)) && !notice && !learning ? child : null, api, true);
  useEffect(() => () => pending.current?.abort(), [child]);
  function present(next: Trial, nextVariant = variant, reused = false) {
    if (preparing) {
      // Do not play the first answer or identify its slot until both have been seen.
      onChange(asIdea(idea), { ...island.workshop, index: 3, variant: nextVariant,
        audition: audition(next.rule, next.codex, wish, reused) });
      return;
    }
    setTool(undefined);
    onChange(asIdea(next.rule), { index: 3, trial: next, variant: nextVariant, ...(letter ? { letter, evidence } : { ...prior, goal, hueGoal }) });
    onTry(next.rule);
  }
  function local(message = '') {
    setNotice(message);
    let next = compose(idea, island.built + variant);
    if (prior.previous && next.hue === prior.previous.hue && next.rhythm === prior.previous.rhythm &&
      next.encore === prior.previous.encore) next = compose(idea, island.built + variant + 1);
    present({ rule: next, codex: false }, (variant + 1) % 1000000);
  }
  async function ask() {
    if (!child || !access.peutEnvoyer() || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setNotice('');
    setBusy(true);
    try {
      const result = await askCodex(api, { child, idea: asIdea(idea) }, controller.signal);
      if (controller.signal.aborted) return;
      if (result.status === 403) access.retirerAcces();
      if (!result.ok) {
        local('Codex n’est pas disponible. Le jeu continue sans lui.');
        return;
      }
      const { rule } = proposalSchema.parse(await result.json());
      if (controller.signal.aborted) return;
      if (!matches(rule, idea) || rule.encore === rule.move) {
        local('L’idée de Codex ne respectait pas les règles. Le jeu l’a écartée et continue sans lui.');
        return;
      }
      if (result.headers.get('X-Piko-Reused') === '1') {
        setNotice('Tu as déjà fait ces trois choix. Le jeu a retrouvé la réponse sans redemander à Codex.');
      }
      present({ rule, codex: true }, variant, result.headers.get('X-Piko-Reused') === '1');
    } catch { if (!controller.signal.aborted) local('Codex n’a pas répondu. Le jeu continue sans lui.'); }
    finally {
      if (pending.current === controller) { pending.current = null; setBusy(false); }
    }
  }

  function adjust(rule: Rule) {
    setNotice('');
    present({ rule, codex: !!trial?.codex, tuned: true });
  }
  const generate = busy ? <>
    <p role="status">Codex cherche un rythme, une couleur et un dernier geste…</p>
    <button className={s.primary} onClick={() => {
      pending.current?.abort(); pending.current = null; setBusy(false); local('Tu continues sans Codex.');
    }}>Continuer sans attendre</button>
    <button onClick={() => { pending.current?.abort(); pending.current = null; setBusy(false); }}>Annuler la demande</button>
  </> : <>
    {access.disponible && <>
      <button className={s.primary} onClick={() => void ask()}><Sparkles /> {preparing ? 'Un essai de Codex et un du jeu' : 'Créer avec Codex'}</button>
      <small>Codex est une intelligence artificielle. Il peut se tromper. Il ajoute une couleur, un rythme et un dernier geste à tes trois choix.</small>
      <details className={s.compare}><summary>Que reçoit Codex ?</summary>
        <p>{labels[idea.trigger]} · {labels[idea.move]} · {labels[idea.effect]}</p>
        <p>Le dernier geste doit être différent du premier. Pour le réveil, le jeu conseille un rythme doux. Codex ne reçoit ni ta phrase ni tes résultats.</p>
        <p>Si tu renvoies les mêmes choix, le jeu peut te redonner la même réponse.</p>
      </details>
    </>}
    <button className={access.disponible ? '' : s.primary} onClick={() => local()}>
      <Play /> {preparing ? 'Deux essais sans Codex' : access.disponible ? 'Tester sans Codex' : 'Tester mon idée'}</button>
    {!access.disponible && <div>Le jeu complète ton idée lui-même, sans intelligence artificielle. <details className="child-options"><summary>Comment utiliser Codex ?</summary>Codex n’est pas disponible ici pour le moment. Tu peux continuer à tester et à modifier tes idées avec le jeu.</details></div>}
  </>;
  if (letter) return <>
    <h2 tabIndex={-1} ref={title}>{trial ? 'Vérifie ton essai' : learning ? 'Quel geste va suivre ?'
      : step ? 'Retouche ton prompt' : 'Relis ton prompt'}</h2>
    <Postcard letter={letter}/>
    {notice && <p role="status">{notice}</p>}
    {trial ? <InspectLetter letter={letter} trial={trial} play={onTry}
      explore={() => onChange(asIdea(trial.rule), { index: 3, trial, variant, previous: letter.original.rule,
        previousCodex: letter.original.codex, previousTuned: letter.original.tuned })}
      adjust={rule => {
        setNotice('');
        present({ rule, codex: checkLetter(letter, rule).fits ? letter.original.codex : trial.codex, tuned: true });
      }}
      keep={() => onKeep(trial.rule, trial.codex, trial.tuned)}/>
    : learning ? <Rehearsals letter={letter} evidence={evidence} play={onTry}
      gather={value => onChange(idea, { index: 0, variant, letter, evidence: value })}
      apply={rule => present({ rule, codex: letter.original.codex, tuned: true })}/>
    : step ? <EditLetter letter={letter} draft={idea} edit={value => edit(3, value)} play={onTry}/> : <>
      <blockquote>{instruction(idea)}</blockquote>
      {!busy && <p>Souviens-toi de ta réaction de départ. Après l’essai, cherche ce qui a changé.</p>}
      {generate}
      {!busy && <button onClick={() => edit(0)}><ArrowLeft/> Modifier le prompt</button>}
    </>}
    {!busy && <button className={s.linkAction} onClick={onCloseLetter}>Fermer sans rien changer</button>}
  </>;
  if (show === 'prepare') return <>
    <h2 tabIndex={-1} ref={title}>Les essais mystère</h2>
    <blockquote>{instruction(idea)}</blockquote>
    {!busy && <>
      <p>Tu vas voir deux essais, sans savoir qui les a faits. Avant, choisis ce qui compte pour toi.</p>
      <WishLine wish={wish}/>
      <Prediction goal={goal} choose={rhythm => setShow('prepare', { rhythm, hue: hueGoal })}/>
      <details className={s.compare}><summary>Choisir une couleur à vérifier</summary>
        <div className={s.choices}>
          {hues.map(hue => <button key={hue} aria-pressed={hue === hueGoal}
            onClick={() => setShow('prepare', { rhythm: goal, hue })}>{labels[hue]}</button>)}
          {hueGoal && <button onClick={() => setShow('prepare', { rhythm: goal })}>Sans préférence</button>}
        </div>
      </details>
    </>}
    {generate}
    {!busy && <button className={s.linkAction} onClick={() => setShow()}>Retour à mon idée</button>}
  </>;
  if (show) return <AuditionPanel show={show} play={onTry} change={setShow} keep={onKeep}
    exit={() => setShow()} notice={notice}/>;
  if (tool === 'write') return <>
    <h2 tabIndex={-1} ref={title}>Mon prompt avec mes mots</h2>
    <PromptPad start={island.draft} sentence={mine} onUse={(draft, details, text) => {
      setWritten({ text, idea: draft });
      edit(3, draft, details);
    }} onBack={() => setTool(undefined)}/>
  </>;
  if (tool === 'tune' && trial) return <>
    <h2 tabIndex={-1} ref={title}>Que veux-tu améliorer ?</h2>
    <Tune trial={trial} onApply={adjust} onRewrite={() => mine ? setTool('write') : edit(0)} onBack={() => setTool(undefined)}/>
  </>;
  return <>
    <p className={s.kicker}>Mon prompt · {index + 1} sur 4</p>
    <h2 tabIndex={-1} ref={title}>{step?.title ?? (trial ? 'Ça correspond à ton idée ?' : 'Relis ton prompt')}</h2>
    {index === 0 && <p>Un prompt, c’est la consigne que tu donnes à une IA. Choisis d’abord le moment.</p>}
    {step && <div className={s.choices}>
      {step.choices.map(option => <button key={option} type="button" aria-pressed={option === idea[step.field]}
        onClick={() => edit(index,{ ...idea, [step.field]: option })}>{labels[option]}</button>)}
    </div>}
    {!step && mine && <MyWords sentence={mine}/>}
    {!trial && <blockquote aria-live="polite" aria-atomic="true">« {sentence} »</blockquote>}
    {index === 1 && <small>Si tu écris « fais quelque chose », l’IA choisit à ta place. Demande un geste précis.</small>}
    {index === 2 && <small>Choisis un effet. Pendant l’essai, tu vérifieras qu’il apparaît.</small>}
    {!step && <>
      {trial && <ReviewTrial trial={trial} sentence={mine}/>}
      {notice && <p role="status">{notice}</p>}
      {trial ? <>
        <div className={s.row}>
          <button onClick={() => onTry(trial.rule)}><RotateCcw /> Rejouer</button>
          <button onClick={() => setTool('tune')}>Changer un détail</button>
        </div>
        {goal && <Verdict key={JSON.stringify([goal, trial])} trial={trial} goal={goal}
          adjust={() => adjust({ ...trial.rule, rhythm: goal })}/>}
        {hueGoal && <div className={s.verdict}>
          <p>Tu voulais un effet {labels[hueGoal]}. {hueGoal === trial.rule.hue ? 'C’est celui que tu vois.' :
            'Ici, il est ' + labels[trial.rule.hue] + '. Ton souhait n’a pas servi à créer cet essai.'}</p>
          {trial.rule.hue !== hueGoal && <button onClick={() => adjust({ ...trial.rule, hue: hueGoal })}>Passer en {labels[hueGoal]}</button>}
        </div>}
        {previous && <Compare key={JSON.stringify(trial)} before={previous} trial={trial} replay={onTry}
          select={island.workshop?.previousCodex === undefined ? undefined : () => {
            setNotice('');
            present({ rule: previous, codex: !!island.workshop?.previousCodex, tuned: island.workshop?.previousTuned });
          }}/>}
        <button className={s.primary} onClick={() => onKeep(trial.rule, trial.codex, trial.tuned)}><Check /> Garder cette réaction</button>
        <button className={s.linkAction} onClick={() => local()}>Essayer une autre version</button>
        <small>Le jeu crée les autres versions sans IA.</small>
      </> : <>
        <WishLine wish={wish}/>
        <Prediction goal={goal} choose={value => onChange(idea, { index: 3, variant, ...prior, goal: value, hueGoal })}/>
        {generate}
      </>}
    </>}
    {!busy && !step && <button className={s.blindDoor} onClick={() => setShow('prepare')}>
      <ShellPair/><span>Comparer deux idées<small>Regarde-les. Tu sauras ensuite qui les a faites.</small></span>
    </button>}
    {!busy && !trial && <div className={s.row}>
      {index === 0 && <button onClick={() => setTool('write')}>Avec mes mots</button>}
      {index > 0 && <button onClick={() => edit(index - 1)}><ArrowLeft /> Retour</button>}
      {step && <button className={s.primary} onClick={() => edit(index + 1)}>
        {index === 2 ? 'Relire' : 'Suite'} <ChevronRight /></button>}
    </div>}
  </>;
}
