'use client';

import { SaveNotice, usePendingWrite } from '@/ui/SaveNotice';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookHeart, Brain, Check, Cherry, Fish, Flower2, Heart, Mail, Map, MessageCircle, MoonStar, PencilLine, Play, Shell, Sparkles, Sun } from 'lucide-react';
import type { Rule, Trigger } from '@/shared/piko';
import { Memory, Puzzle, Quiz, type quizOfDay } from './Challenges';
import { challenges, choreography, defaults, discover, dropScene, findPearl, instruction, invite, keep, keepScene, labels, revisit,
  saveShow, stage, suggest, visit, winPuzzle, type Island, type Show, type Trial } from './game';
import { Dive } from './Dive';
import { CaptionStudio, Speech } from './CaptionStudio';
import { captionFor, setCaption } from '@/engines/piko/captions';
import { FishSchool } from './FishSchool';
import { LevelStudio } from './LevelStudio';
import { Friend, Friends } from './Friends';
import { friends } from './reef';
import { Lagoon, type Reaction } from './Lagoon';
import type { Task } from './plan';
import { Theatre } from './Theatre';
import { Workshop } from './Workshop';
import { SceneStudio } from './SceneStudio';
import type { Beat } from './SceneLayers';
import { beats, describeScene, sceneFor } from '@/engines/piko/scene';
import type { Scene, Step } from '@/shared/piko-scene';
import { Discoveries, nextDiscovery, titles } from './Discoveries';
import type { Audition } from '@/engines/piko/audition';
import { AuditionMemory } from './AuditionPanel';
import { Compare, origin } from './PromptTools';
import { checkLetter, goalOf, nextLetter, startLetter } from '@/engines/piko/letters';
import s from './piko.module.css';

type Mode = 'scene' | 'captions' | 'school' | 'levels' | 'discover' | 'stage' | 'home' | 'workshop' | 'memory' | 'puzzle' | 'quiz' | 'album' | 'dive' | 'crew';
const reactions = {
  calin: 'Piko adore tes câlins !', gouter: 'Miam, une cerise !', sieste: 'Bonjour, Piko !',
  memoire: 'Piko fête ta victoire !', revision: 'Une fleur pour ton île !',
};

export function IslandGame({ create = false, levels = false, school = false, child, island, update, task, canPlan, day, quiz, calm, refused }: {
  create?: boolean; levels?: boolean; school?: boolean; child: string | null; island: Island; update: (next: (s: Island) => Island) => void; task: Task | null; canPlan?: boolean;
  day: string; quiz: ReturnType<typeof quizOfDay>; calm: boolean; refused: boolean;
}) {
  const writing = usePendingWrite('outils');
  const [mode, setMode] = useState<Mode>(() => {
    if (task) return 'home';
    if (school) return 'school';
    if (levels) return 'levels';
    return create && (island.draft || (!island.album.length && island.lastBuild !== day)) ? 'workshop' : 'home';
  });
  const [reaction, setReaction] = useState<Reaction>();
  const [captionScene, chooseScene] = useState<Trigger>();
  const [speaking, speak] = useState<Rule>();
  const target = island.rules.find(r => r.trigger === captionScene);
  const line = speaking && captionFor(island, speaking);
  const [performance, perform] = useState<{ id: number; steps: Step[]; at: number }>();
  const [improving, setImproving] = useState<Scene>();
  const [asleep, setAsleep] = useState(false);
  const [note, setNote] = useState('');
  const [decor, setDecor] = useState<Show['set']>();
  const [selected, setSelected] = useState<Rule>();
  const scene = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const serial = useRef(0);
  const flower = day === island.flower;
  const made = island.lastBuild === day;
  const next = nextDiscovery(island);
  const letter = task ? undefined : nextLetter(island);
  const currentLetter = island.workshop?.letter;
  const returning = !!letter && !made;
  const replay = returning && !!island.album[0]?.audition;
  const needsFreeTime = ['scene', 'captions', 'workshop', 'stage', 'discover', 'levels', 'school'].includes(mode);
  const turn = (task && needsFreeTime) || (mode === 'captions' && !target) ||
    (mode === 'puzzle' && island.rules.length < 2) ? 'home' : mode;
  const pearls = island.lagoon?.pearls ?? 0;
  const buddy = island.lagoon?.friend;
  const collected = !!island.lagoon && island.lagoon.day >= day;
  const collect = useCallback(() => update(s => findPearl(s, day)), [day, update]);
  const previous = useRef(turn);
  useEffect(() => {
    if (previous.current === turn) return;
    previous.current = turn;
    panel.current?.focus({ preventScroll: true });
    if (panel.current) panel.current.scrollTop = 0;
    if (turn === 'home' && mode === 'home' && speaking) scene.current?.scrollIntoView?.({ block: 'nearest' });
    if (turn !== 'home') panel.current?.scrollIntoView?.({ block: 'nearest', behavior: calm ? 'instant' : 'smooth' });
  }, [turn, calm, speaking, mode]);

  useEffect(() => {
    if (!reaction) return;
    const t = setTimeout(() => setReaction(undefined), 2100);
    return () => clearTimeout(t);
  }, [reaction]);
  const parts = performance && beats(performance.steps);
  const part = parts?.[performance!.at];
  const beat: Beat | undefined = part && { id: performance!.id + '-' + performance!.at, steps: part.steps,
    stays: parts!.slice(0, performance!.at).flatMap(p => p.steps.map(step => step.act))
      .filter(act => ['arcenciel', 'crabe', 'poisson', 'chapeau', 'lunettes'].includes(act)) };
  const wait = part?.ms;
  useEffect(() => {
    if (!performance || !wait) return;
    const t = setTimeout(() => perform(now => now && now.at + 1 < beats(now.steps).length ? { ...now, at: now.at + 1 } : undefined), wait);
    return () => clearTimeout(t);
  }, [performance, wait]);
  function playScene(steps: Step[], preview = true) {
    speak(undefined);
    setAsleep(false);
    setReaction(undefined);
    perform({ id: ++serial.current, steps, at: 0 });
    if (preview) scene.current?.scrollIntoView?.({ block: 'nearest' });
  }
  function askCodex(from?: Scene) {
    setImproving(from);
    setNote('');
    open('scene');
  }
  function open(next: Mode) {
    perform(undefined);
    speak(undefined);
    if (next === 'captions' || mode === 'captions') { setAsleep(false); setReaction(undefined); setNote(''); }
    if (next === 'discover' || next === 'workshop') { setAsleep(false); setReaction(undefined); }
    if (next === 'dive' || next === 'levels' || next === 'school') { setAsleep(false); setReaction(undefined); setNote(''); }
    setMode(next);
    setSelected(undefined);
  }
  function narrate(trigger: Trigger) {
    chooseScene(trigger);
    open('captions');
  }
  function show(rule: Rule, preview = false) {
    perform(undefined);
    speak(turn === 'home' || !preview ? rule : undefined);
    setAsleep(false);
    setReaction({ id: ++serial.current, rule, preview });
    if (preview) scene.current?.scrollIntoView?.({ block: 'nearest' });
  }
  function act(trigger: Trigger) {
    const rule = island.rules.find(r => r.trigger === trigger);
    const made = sceneFor(island.scenes, trigger);
    update(s => visit(s, day, trigger));
    if (made) {
      playScene(made.steps, false);
      setNote(reactions[trigger] + ' ' + describeScene(made.steps));
      return;
    }
    show(rule ?? defaults[trigger]);
    setNote(reactions[trigger] + (rule ? ' ' + choreography(rule) : ''));
  }
  function improve(trial: Trial & { audition?: Audition }) {
    const swap = !!trial.audition && Math.random() < 0.5;
    update(s => revisit(s, trial, swap));
    open('workshop');
    if (!trial.audition) show(trial.rule, true);
  }
  function adopt(rule: Rule, codex: boolean, tuned?: true, audition?: Audition) {
    const delivered = currentLetter && checkLetter(currentLetter, rule).fits ? currentLetter : undefined;
    update(s => keep(s, day, rule, codex, tuned, delivered, audition));
    open('home');
    setNote(delivered ? 'Retrouve la lettre de ' + goalOf(delivered).name + ' dans « Mes créations ».' :
      rule.trigger === 'sieste' ? 'Fais dormir Piko et réveille-le pour voir sa nouvelle réaction.' :
      rule.trigger === 'revision' ? 'Réponds au quiz pour voir sa nouvelle réaction.' :
      rule.trigger === 'memoire' ? 'Gagne au mémo pour voir sa nouvelle réaction.' :
      'Nouvelle réaction ! Essaie « ' + labels[rule.trigger] + ' ».');
    show(rule, true);
  }
  function nap() {
    if (asleep) return act('sieste');
    setReaction(undefined);
    perform(undefined);
    speak(undefined);
    setAsleep(true);
    setNote('Piko dort au calme. Touche-le pour le réveiller.');
  }

  const exploring = turn === 'discover';
  const creating = turn === 'scene' || turn === 'captions' || turn === 'workshop' || turn === 'levels' || turn === 'school' || exploring;
  const last = island.album[0];
  const latest = last && island.rules.find(r => r.trigger === last.rule.trigger);
  const planCount = island.levels?.saved.length ?? 0;
  const showCount = island.shows?.length ?? 0;
  const creationCount = island.rules.length + planCount + showCount + (island.scenes?.length ?? 0) + Number(!!island.school?.saved);
  const games = <>
    {!task && <button onClick={() => { setDecor(undefined); open('stage'); }}><Sparkles/>Mon spectacle</button>}
    {island.rules.length >= 2 ? <button onClick={() => open('puzzle')}><Sparkles/> Jouer aux devinettes</button> :
      island.rules.length === 1 && <small>Crée une réaction pour une autre action. Tu pourras alors jouer aux devinettes.</small>}
    <div className={s.divider}/>
    <button className={s.quiz} onClick={() => open('quiz')}><Flower2/> {flower ? 'Revoir le quiz' : 'Faire fleurir mon île'} {flower ? <Check/> : <ArrowRight/>}</button>
    <small>{flower ? 'Ta fleur du jour est là.' : 'Une question, sans note. Il suffit d’essayer.'}</small>
  </>;
  return <div className={s.game} data-calm={calm} data-workshop={creating || undefined}>
    <header className={s.heading}>
      <div>
        <a href="/hors-piste/studio" className={s.back}><ArrowLeft/> Studio d’idées</a>
        <h1>L’île de Piko</h1>
      </div>
      {!creating && <button onClick={() => open('album')} className={s.book}><BookHeart/> Mes créations ({creationCount})</button>}
    </header>
    {writing && <SaveNotice text="Ton jeu a changé, mais il n’est pas encore enregistré."/>}
    {turn === 'captions' && target ? <CaptionStudio key={JSON.stringify([target, island.rules, island.album])}
      {...{ island, rule: target, reaction }} play={() => show(target, true)} close={() => open('home')}
      create={idea => {
        update(s => s.draft ? s : { ...s, draft: idea, workshop: { index: 3, variant: 0 } });
        open('workshop');
      }}
      save={mood => {
        update(s => setCaption(s, target, mood));
        open('home');
        if (mood) { show(target, true); speak(target); }
        setNote(mood ? 'Ta bulle accompagne « ' + labels[target.trigger] + ' ».' : 'Bulle retirée. La réaction reste dans ton jeu.');
      }}/> :
    turn === 'school' ? <FishSchool {...{ island, update, day }} home={() => open('home')}/> :
    turn === 'levels' ? <LevelStudio {...{ island, update, child, day, calm, refused }} home={() => open('home')}/> :
    turn === 'dive' ? <Dive key={day} {...{ day, collected, collect, calm, pearls }} home={() => open('home')} crew={() => open('crew')}/> :
    <div className={s.grid}>
      <div className={s.play}>
        <div ref={scene} className={s.view}>
          <Lagoon decor={turn === 'stage' ? decor ?? island.shows?.[0]?.set : island.shows?.[0]?.set}
            duet={turn === 'stage'} friend={turn === 'stage' ? buddy ?? 0 : buddy} days={island.days} flower={flower} reaction={reaction} beat={beat} asleep={asleep} onTouch={creating ? undefined : () => asleep ? nap() : act('calin')}/>
          {line && !creating && <Speech line={line}/>}
          {!creating && <span className={s.tag}>{stage(island.days)} · {island.days ? island.days + (island.days > 1 ? ' jours' : ' jour') : 'Bienvenue !'}</span>}
        </div>
        <p role="status" className={s.note} data-intro={creating && !reaction?.preview && !performance || undefined}>
          {performance && creating ? describeScene(performance.steps)
          : reaction?.preview ? choreography(reaction.rule)
          : exploring ? 'Les exemples de ces défis sont inventés. Rien n’est envoyé à une IA.'
          : creating ? island.workshop?.trial ? 'Rejoue la réaction pour vérifier ton idée.' : 'Piko essaiera ton idée ici.'
            : note || 'Touche Piko pour lui faire un câlin.'}</p>
        {!creating && <>
          <div className={s.dock}>
            <button onClick={() => act('calin')}><Heart/> Câlin</button>
            <button onClick={() => act('gouter')}><Cherry/> Goûter</button>
            <button onClick={nap}>{asleep ? <Sun/> : <MoonStar/>}{asleep ? 'Réveil' : 'Sieste'}</button>
            <button onClick={() => open('memory')} aria-pressed={turn === 'memory'}><Brain/> Mémo</button>
          </div>
          <div className={s.explore}>
            <button onClick={() => open('dive')}><Shell/> {collected ? 'Parcours libre' : 'La perle du jour'}</button>
            <button onClick={() => open('crew')}>
              {buddy !== undefined ? <svg viewBox="-45 -30 90 60" aria-hidden="true"><Friend index={buddy}/></svg> : <Sparkles/>}
              Mes amis
            </button>
          </div>
        </>}
      </div>
      <section ref={panel} data-stage={turn === 'stage'} tabIndex={-1} aria-label="Activités de Piko" className={s.panel}>
        {turn !== 'home' && <button className={s.back} onClick={() => open('home')}><ArrowLeft/> Mon île</button>}
        {turn === 'home' && <>
          <p className={s.kicker}><Sparkles/> {task ? 'Ma prochaine étape' : made ? 'Mon jeu a changé' : 'Mon idée du jour'}</p>
          {task ? <>
            <h2>{task.kind === 'devoir' ? 'Ton prochain devoir' : 'Ta prochaine leçon'}</h2>
            <p>{task.title}</p>
            <a className={s.primary} href={task.href}>Continuer <ArrowRight/></a>
            {canPlan && <a href="/parents#planning">Planifier avec un adulte</a>}
            <small>Tu peux déjà jouer avec Piko. Quand tout le travail de ta page d’accueil sera fini, tu pourras inventer ses réactions.</small>
          </> : <>
            <h2>{currentLetter ? 'La lettre de ' + goalOf(currentLetter).name : island.draft ? 'On finit ton idée ?'
              : made ? 'Essaie ta création' : replay ? 'Ton avis a-t-il changé ?' : returning ? 'Une lettre du lagon' : 'Et si Piko…'}</h2>
            <p>{currentLetter ? goalOf(currentLetter).message : island.draft ? instruction(island.draft)
              : replay ? 'Retrouve tes deux essais, sans savoir qui les a faits. Tu peux refaire ton mélange.' : returning ? 'Un ami aimerait changer un détail de ta dernière réaction.' : made && last ? instruction(last.rule) : challenges[suggest(island).trigger]}</p>
            {child && <button onClick={() => askCodex()} className={s.lab}><Sparkles/>
              <span>Améliorer Piko avec Codex<small>Écris ta scène, l’IA l’anime</small></span></button>}
            {made && latest && !island.draft && <div className={s.postcardActions}>
              <button onClick={() => show(latest, true)}><Play/> Rejouer la réaction</button>
              <button className={s.primary} onClick={() => narrate(latest.trigger)}>
                <MessageCircle/> {captionFor(island, latest) ? 'Ma bulle de BD' : 'Faire parler Piko'}</button>
            </div>}
            {replay && <button className={s.primary} onClick={() => improve(last)}><Shell/> Reprendre mes essais mystère</button>}
            {letter && <button className={returning && !replay ? s.primary : s.letterLink} onClick={() => { update(startLetter); open('workshop'); }}>
              <Mail/> Lire la lettre de {goalOf(letter).name}</button>}
            <button className={returning || (made && !island.draft) ? '' : s.primary} onClick={() => open('workshop')}><PencilLine/>
              {currentLetter ? 'Reprendre la lettre' : island.draft ? 'Reprendre mon idée' : made ? 'Inventer une autre réaction' : 'Créer une réaction'}</button>
            {last && !island.draft && !replay && <button onClick={() => improve(last)}>
              {last.audition ? 'Reprendre mes essais mystère' : 'Améliorer ma réaction'}</button>}
            <button onClick={() => open('levels')} className={s.levelDoor}><Map/>
              {island.levels?.draft ? 'Reprendre mon parcours' : island.levels?.saved.length ? 'Mes parcours' : 'Créer un parcours'}</button>
            <div className={s.aiDoors}>
              <button onClick={() => open('school')} className={s.lab}><Fish/>
                <span>{island.school?.draft ? 'Reprendre le bal' : island.school?.saved ? 'Mon bal' : 'Entraîner une IA'}
                  <small>{island.school?.saved && !island.school.draft ?
                    island.school.saved.day < day ? 'Le duo du jour' : 'Devine le geste de Piko' : 'Le bal des poissons'}</small></span>
              </button>
              <button onClick={() => open('discover')} className={s.lab}><Shell/>
                <span>Défis IA<small>{next ? titles[next] : 'Rejouer les huit défis'}</small></span>
              </button>
            </div>
          </>}
          {last && !task ? <details className={s.compare}>
            <summary>{island.rules.length >= 2 ? 'Spectacle, devinettes et quiz' : 'Spectacle et quiz'}</summary>
            {games}
          </details> : games}
        </>}
        {turn === 'stage' && <Theatre refused={refused} island={island} day={day} defaults={defaults} onDecor={setDecor}
          onPlay={rule => show(rule, true)} onSave={program => update(s => saveShow(s, program))}/>}
        {turn === 'crew' && <>
          <Friends pearls={pearls} current={buddy ?? -1} choose={friend => {
            update(s => invite(s, friend));
            open('home');
            setNote(friends[friend].name + ' nage avec Piko !');
            scene.current?.scrollIntoView?.({ block: 'nearest' });
          }}/>
          <small>Tu peux gagner une perle par jour. Reviens quand tu veux.</small>
          <button className={s.primary} onClick={() => open('dive')}>{collected ? 'Explorer un autre parcours' : 'Chercher la perle'}</button>
        </>}
        {exploring && <Discoveries school={() => open('school')} island={island} test={improve} memory={() => open('memory')} play={rule => show(rule, true)}
          finish={id => update(s => discover(s, id))}
          create={idea => {
            if (idea) update(s => s.draft ? s : { ...s, draft: idea, workshop: { index: 3, variant: 0 } });
            open('workshop');
          }}/>}
        {turn === 'scene' && <SceneStudio child={child} start={improving} play={steps => playScene(steps)} stop={() => perform(undefined)} local={() => open('workshop')}
          keep={next => {
            update(s => keepScene(s, day, next));
            open('home');
            setNote(next.trigger === 'sieste' ? 'Scène gardée ! Fais dormir Piko, puis réveille-le.' : next.trigger === 'revision' ? 'Scène gardée ! Réponds au quiz pour la voir.'
              : next.trigger === 'memoire' ? 'Scène gardée ! Gagne au mémo pour la voir.' : 'Scène gardée ! Essaie « ' + labels[next.trigger] + ' ».');
            playScene(next.steps);
          }}/>}
        {turn === 'workshop' && <Workshop child={child} island={island} onChange={(draft,workshop) => update(s => ({ ...s, draft, workshop }))}
          onTry={rule => show(rule, true)} onKeep={adopt}
          onCloseLetter={() => {
            update(s => {
              if (!s.workshop?.letter) return s;
              const { workshop: _w, draft: _d, ...rest } = s;
              return rest;
            });
            open('home');
            setNote('Ta réaction n’a pas changé.');
          }}/>}
        {turn === 'puzzle' && <Puzzle rules={island.rules} wins={island.puzzles ?? 0} play={r => show(r, true)}
          onWin={() => update(s => winPuzzle(s, day))}/>}
        {turn === 'memory' && <Memory wins={island.wins} onWin={() => act('memoire')}/>}
        {turn === 'quiz' && <Quiz key={day} quiz={quiz} onAnswer={() => act('revision')} onClose={() => open('home')}/>}
        {turn === 'album' && <>
          <h2>Mes créations</h2>
          {island.scenes?.map(({ day: _day, ...made }) => <div key={made.trigger} className={s.entry}>
            <small>Scène créée avec Codex · {labels[made.trigger]}</small>
            <p>{describeScene(made.steps)}</p>
            <button onClick={() => playScene(made.steps)}><Play/> Rejouer</button>
            {!task && <button onClick={() => askCodex(made)}><Sparkles/> Améliorer avec Codex</button>}
            <button className={s.linkAction} onClick={() => update(s => dropScene(s, made.trigger))}>Retirer cette scène de mon jeu</button>
          </div>)}
          {creationCount > island.rules.length + (island.scenes?.length ?? 0) && (task ? <small>Après ton travail, tu pourras retrouver tes autres créations sur ton île.</small> : <>
            {island.school?.saved && <button onClick={() => open('school')}><Fish/> {island.school.draft ? 'Reprendre le bal' : 'Le bal des poissons'}</button>}
            {planCount > 0 && <button onClick={() => open('levels')}><Map/> Mes parcours ({planCount})</button>}
            {showCount > 0 && <button onClick={() => { setDecor(undefined); open('stage'); }}><Sparkles/> Mes spectacles ({showCount})</button>}
          </>)}
          {island.rules.length ? <p>Piko a une seule réaction par action. Tu peux reprendre une ancienne version.</p>
            : !creationCount && <p>Tes futures créations seront gardées ici.</p>}
          {island.rules.map(rule => <button key={rule.trigger} onClick={() => { setSelected(undefined); show(rule, true); }}>
            <Play/> {labels[rule.trigger]} · {labels[rule.move]} · {labels[rule.effect]}</button>)}
          {!task && !!island.rules.length && <details className={s.compare}>
            <summary>Faire parler Piko · Mes bulles de BD</summary>
            <p>Une mini-IA invente une phrase, mot par mot. Vérifie-la avant de la mettre dans ton jeu.</p>
            {island.rules.map(rule => <button key={rule.trigger} onClick={() => narrate(rule.trigger)}>
              <MessageCircle/> {labels[rule.trigger]} · {captionFor(island, rule) ? 'Revoir ma bulle' : 'Créer une bulle'}</button>)}
          </details>}
          {!!island.album.length && <details>
            <summary>Mes derniers essais gardés</summary>
            {island.album.map(({ rule, day, codex, tuned, letter, audition }, i) => <div key={i} className={s.entry}>
              <small>{day.split('-').reverse().join('/')} · {origin({ rule, codex, tuned })}</small>
              <p>{instruction(rule)} {choreography(rule)}</p>
              {audition && <AuditionMemory show={audition} play={r => show(r, true)}/>}
              {letter && <>
                <small>Lettre de {goalOf(letter).name} · {goalOf(letter).change}</small>
                <Compare before={letter.original.rule} trial={{ rule, codex, tuned }} replay={r => show(r, true)}/>
              </>}
              {selected === rule && !task && !island.draft ? <>
                <button onClick={() => improve({ rule, codex, tuned, audition })}>{audition ? 'Reprendre ces deux essais' : 'Améliorer cette version'}</button>
                <button onClick={() => adopt(rule, codex, tuned, audition)}>Remettre dans mon jeu</button>
              </> :
                <button onClick={() => { setSelected(rule); show(rule, true); }}>Essayer</button>}
            </div>)}
          </details>}
        </>}
      </section>
    </div>}
    <footer>
      {!creating && <small>{island.days < 3 ? 'À 3 jours de jeu, Piko aura un foulard.' : island.days < 7 ? 'À 7 jours de jeu, tu verras le coucher de soleil.' :
        island.days < 14 ? 'À 14 jours de jeu, Piko aura une couronne.' : 'Ton île continue de changer avec tes idées.'} Tu peux revenir quand tu veux.</small>}
      <small role="status">{refused ? 'Ton jeu ne s’enregistre plus sur cet appareil. Préviens un adulte.' : 'Ton jeu s’enregistre tout seul sur cet appareil.'}</small>
    </footer>
  </div>;
}
