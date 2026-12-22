import { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, Play, Shell } from 'lucide-react';
import type { Idea, Rule } from '@/shared/piko';
import { asIdea, compose, discoveries, instruction, labels, type Discovery, type Island, type Trial } from './game';
import s from './piko.module.css';

export const titles: Record<Discovery, string> = {
  prompt: 'Guider Piko avec un prompt',
  roles: 'Qui a choisi la couleur ?',
  check: 'Repérer une erreur',
  examples: 'Apprendre avec des exemples',
  bias: 'Trouver un biais',
  stereotype: 'Repérer un cliché',
  private: 'Protéger mes secrets',
  experiment: 'Tester une seule différence',
};

export function nextDiscovery(island: Island) {
  return discoveries.find(id => !island.discoveries?.includes(id));
}

type Play = (rule: Rule) => void;
type Choice = { text: string; why: string; correct?: true; rule?: Rule };
type Case = { story: string; question: string; choices: Choice[]; preview?: Rule; fix?: Rule };

// These situations are invented locally. Never present them as Codex output.
function investigation(id: Exclude<Discovery, 'examples'>, rule: Rule): Case {
  const other: Rule = { ...rule, effect: rule.effect === 'bulles' ? 'fleurs' : 'bulles' };
  const slower: Rule = { ...rule, rhythm: rule.rhythm === 'doux' ? 'vif' : 'doux' };
  const request = instruction(rule);
  switch (id) {
    case 'prompt':
      return {
        story: 'Tu veux voir « ' + labels[rule.move] + ' » et « ' + labels[rule.effect] + ' » ensemble.',
        question: 'Quel prompt te permet de vérifier le résultat ?',
        choices: [
          { text: 'Piko, fais un truc super !', why: 'Ça peut être amusant. Mais « super » ne dit ni le geste ni l’effet. Essaie l’autre prompt.', rule: other },
          { text: request, why: 'Un prompt, c’est la consigne que tu donnes à une IA. Tu as dit le moment, le geste et l’effet. Tu peux donc vérifier les trois.', correct: true, rule },
        ],
      };
    case 'roles':
      return {
        story: 'Ton prompt dit « ' + request + ' » Le jeu montre un effet ' + labels[rule.hue] + '.',
        question: 'Si tu crées avec Codex, une IA, qui choisit la couleur de départ ?',
        choices: [
          { text: 'Codex peut la proposer', correct: true, why: 'Codex écrit sa réponse morceau par morceau. Il s’aide de la consigne et des textes avec lesquels il a appris. Ici, le jeu lui laisse le choix entre quatre couleurs.' },
          { text: 'Moi, dans mon prompt', why: 'Relis ton prompt. Il dit quel effet tu veux. Où vois-tu sa couleur ?' },
        ], preview: rule,
      };
    case 'check':
      return {
        story: 'Imagine une IA qui répond « J’ai suivi ton prompt ! » Vérifie. Ton prompt était « ' + request + ' »',
        question: 'Quel détail faut-il corriger ?',
        choices: [
          { text: 'Le geste', why: 'Piko commence bien par « ' + labels[rule.move] + ' ». Regarde ce qui apparaît autour de lui.' },
          { text: 'L’effet', correct: true, why: 'Tu demandais « ' + labels[rule.effect] + ' ». Tu as obtenu « ' + labels[other.effect] + ' ». Une IA peut se tromper, même quand elle a l’air sûre d’elle.' },
        ], preview: other, fix: rule,
      };
    case 'stereotype':
      return {
        story: 'Une suggestion dit « Les petits axolotls ne peuvent pas gagner au mémo. Réserve le jeu aux grands. »',
        question: 'Que veux-tu essayer avant de décider ?',
        choices: [
          { text: 'Laisser petits et grands jouer', correct: true, why: 'La taille ne dit pas qui a une bonne mémoire. C’est un cliché, une idée toute faite. Une IA peut en répéter si ses exemples en contiennent.' },
          { text: 'Réserver le mémo aux grands', why: 'Et si un petit axolotl avait une très bonne mémoire ? Comment lui donner une chance de te le montrer ?' },
        ],
      };
    case 'private':
      return {
        story: 'Tu veux que Piko fête la fin du quiz. Imagine que tout ton texte parte vers une IA.',
        question: 'Quel prompt donne juste ce qu’il faut ?',
        choices: [
          { text: 'Je lui donne mon école et ma note pour expliquer le quiz.', why: 'Le nom de ton école et tes notes sont privés. Pour inventer la fête, il suffit de décrire le jeu.' },
          { text: 'Après le quiz, saute avec des étoiles.', correct: true, rule: { ...rule, trigger: 'revision', move: 'saute', effect: 'etoiles', encore: 'danse' },
            why: 'Dans ce jeu, l’IA Codex reçoit seulement le moment, le geste et l’effet. Il ne reçoit ni ta phrase ni tes résultats.' },
        ],
      };
    case 'experiment':
      return {
        story: 'Tu veux savoir si un autre rythme rend cette réaction plus amusante. Garde le premier essai en tête.',
        question: 'Quel deuxième essai te permettra de juger le rythme ?',
        preview: rule,
        choices: [
          { text: 'Changer seulement le rythme', correct: true, rule: slower, why: 'Le geste et l’effet n’ont pas changé. Tu peux juger le rythme. Même si l’IA propose une version, c’est toi qui décides laquelle te plaît.' },
          { text: 'Changer le rythme et l’effet', rule: { ...slower, effect: other.effect }, why: 'Tu aimes peut-être mieux cette réaction. Mais est-ce grâce au rythme ou à l’effet ? Change une seule chose à la fois.' },
        ],
      };
    case 'bias':
      return {
        story: 'Pour savoir ce que tout le lagon aime, une machine a reçu trois exemples. Tous viennent du club de danse.',
        question: 'Elle répond « Tout le monde préfère danser ». Comment vérifier ?',
        choices: [
          { text: 'Redemander au club de danse', why: 'Au club de danse, presque tout le monde aime danser. Qui manque dans ton enquête ?' },
          { text: 'Interroger aussi les autres plages', correct: true, why: 'Deux voisins préfèrent flotter, un autre aime sauter. On les avait oubliés : c’est un biais. Et six avis, ce n’est pas encore tout le lagon.' },
        ],
      };
  }
}

type Sample = 'danse' | 'flotte' | 'saute';
function Samples({ moves }: { moves: Sample[] }) {
  return <ul className={s.samples} aria-label="Exemples de gestes">
    {moves.map((move, i) => <li data-sample={move} key={i}>{labels[move]}</li>)}
  </ul>;
}

function Machine({ rule, play, done }: { rule: Rule; play: Play; done: (move: Sample) => void }) {
  const [moves, set] = useState<Sample[]>([]);
  function teach(move: Sample) {
    const next = [...moves, move];
    set(next);
    if (next.length === 3) {
      const popular = next.filter(x => x === 'danse').length >= 2 ? 'danse' : 'flotte';
      if (popular === 'danse') play({ ...rule, move: popular, encore: 'saute' });
      done(popular);
    }
  }
  return <>
    <p>Cette petite machine copie le geste le plus fréquent. Donne-lui trois exemples pour faire flotter Piko.</p>
    {!!moves.length && <Samples moves={moves}/>}
    {moves.length === 3 ? <>
      <p role="status">La danse revient le plus souvent. Les exemples ont guidé la machine. Essaie de montrer plus souvent « Flotte ».</p>
      <button className={s.primary} onClick={() => set([])}>Changer mes exemples</button>
    </> : <>
      <p aria-live="polite">Exemple {moves.length + 1} sur 3</p>
      <div className={s.choices}>
        <button onClick={() => teach('danse')}>Danse</button>
        <button onClick={() => teach('flotte')}>Flotte</button>
      </div>
    </>}
  </>;
}

export function Discoveries({ island, play, finish, create, test, memory, school }: {
  island: Island; play: Play; finish: (id: Discovery) => void; create: (idea?: Idea) => void;
  test: (trial: Trial) => void; memory: () => void; school: () => void;
}) {
  const [id, select] = useState<Discovery>(() => nextDiscovery(island) ?? 'prompt');
  const [choice, answer] = useState<Choice>();
  const [seen, watch] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  // Keep the evidence stable even if a different device updates the album mid-round.
  const [basis, setBasis] = useState(() => island.album[0]);
  const rule = basis?.rule ?? compose({ trigger: 'sieste', move: 'saute', effect: 'etoiles' }, 0);
  const example = id === 'examples' ? null : investigation(id, rule);
  const solved = !!choice?.correct;
  const next = nextDiscovery(island);
  useEffect(() => {
    const panel = title.current?.closest('section');
    if (panel) panel.scrollTop = 0;
    title.current?.focus({ preventScroll: true });
  }, [id]);
  function start(value: Discovery) {
    setBasis(island.album[0]);
    select(value);
    answer(undefined);
    watch(false);
  }
  function choose(candidate: Choice) {
    answer(candidate);
    if (candidate.rule) play(candidate.rule);
    if (candidate.correct) finish(id);
  }
  return <>
    <div className={s.trail} aria-label={(island.discoveries?.length ?? 0) + ((island.discoveries?.length ?? 0) > 1 ? ' défis réussis sur ' : ' défi réussi sur ') + discoveries.length} role="img">
      {discoveries.map(d => <Shell key={d} aria-hidden="true" data-found={island.discoveries?.includes(d)} data-here={id === d}/>)}
    </div>
    <h2 tabIndex={-1} ref={title}>{titles[id]}</h2>
    <small>Défi sur l’IA, l’intelligence artificielle</small>
    {!example ? !solved && <Machine rule={rule} play={play} done={move => {
      if (move === 'flotte') choose({ text: '', correct: true, rule: { ...rule, move, encore: 'saute' },
        why: 'La machine a suivi tes exemples. Une grande IA a appris avec beaucoup plus d’exemples. Ton prompt lui dit quoi faire, mais il ne lui apprend rien de nouveau.' });
    }}/> : <>
      {id === 'bias' && <Samples moves={solved ? ['danse', 'danse', 'danse', 'flotte', 'flotte', 'saute'] : ['danse', 'danse', 'danse']}/>}
      {!solved && <>
        <p>{example.story}</p>
        {example.preview && <button className={seen ? '' : s.primary} onClick={() => {
          watch(true);
          play(example.preview!);
        }}><Play/> {seen ? 'Revoir le premier essai' : 'Voir l’essai de Piko'}</button>}
        {seen && example.preview && <small>Premier essai · {labels[example.preview.move]} · {labels[example.preview.effect]} · {labels[example.preview.rhythm]}</small>}
        {(!example.preview || seen) && <>
          <p><strong>{example.question}</strong></p>
          {example.choices.map(option => <button key={option.text} onClick={() => choose(option)}>{option.text}</button>)}
        </>}
      </>}
    </>}
    {choice && <blockquote role="status">{choice.why}</blockquote>}
    {solved && <>
      {example?.fix && <button onClick={() => play(example.fix!)}><Play/> Voir la correction</button>}
      {island.draft ? <button className={s.primary} onClick={() => create()}>Reprendre mon idée</button>
        : id === 'stereotype' ? <button className={s.primary} onClick={memory}>Faire jouer Piko au mémo</button>
        : id === 'bias' ? <>
          <p>Essaie un geste oublié par le club.</p>
          <div className={s.choices}>
            {(['flotte', 'saute'] as const).map(move => <button key={move}
              onClick={() => create({ ...asIdea(rule), move })}>{labels[move]}</button>)}
          </div>
        </> : (id === 'experiment' || id === 'examples') && choice.rule
          ? <button className={s.primary} onClick={() => test({ rule: choice.rule!, codex: !!basis?.codex, tuned: true })}>
            Essayer dans mon jeu <ChevronRight/></button>
          : <button className={s.primary} onClick={() => create(asIdea(choice.rule ?? example?.fix ?? rule))}>
            Essayer ce prompt <ChevronRight/></button>}
      {(id === 'examples' || id === 'bias') && <button onClick={school}>Entraîner Piko au bal des poissons</button>}
      {next ? <button onClick={() => start(next)}>Défi suivant</button>
        : <p>Tu as trouvé les huit coquillages ! Tu peux rejouer un défi avec ta dernière réaction.</p>}
    </>}
    <details key={id} className={s.compare}>
      <summary>Les huit défis IA</summary>
      {discoveries.map(d => <button key={d} onClick={e => {
        if (d !== id) return start(d);
        e.currentTarget.closest('details')?.removeAttribute('open');
        title.current?.focus();
      }} aria-current={id === d ? 'step' : undefined}>
        {island.discoveries?.includes(d) && <Check aria-label="Fait"/>}{titles[d]}</button>)}
    </details>
  </>;
}
