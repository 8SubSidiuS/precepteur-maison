import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { dailyPair, cueNames, examples, sentence, train, type School } from '@/engines/piko/fish';
import { Shoal } from './Visitors';
import s from './piko.module.css';

/** A short transfer task using the child's own model. Nothing is recorded or graded. */
export function DailyPair({ dance, day, play }: { dance: NonNullable<School['saved']>; day: string; play: () => void }) {
  const { guests, cue } = dailyPair(dance.day, day);
  const model = train(examples(dance.goal, dance.extra));
  const [a, b] = guests;
  const [guess, choose] = useState<boolean>();
  const same = model.predict(a) === model.predict(b);
  return <>
    <Shoal guests={guests} caption={guess === undefined ? undefined : name => 'Piko ' + model.predict(name)}/>
    <section className={s.panel} aria-label="Le duo du jour">
      <h2>Le duo du jour</h2>
      <blockquote>{sentence(dance.goal)}</blockquote>
      {guess === undefined ? <>
        <p>Regarde {a} et {b}. Un seul indice change. Piko fera-t-il le même geste pour les deux ?</p>
        <div className={s.row}>
          <button onClick={() => choose(true)}>Même geste</button>
          <button onClick={() => choose(false)}>Gestes différents</button>
        </div>
      </> : <>
        <p role="status">{same === guess ? 'Bien vu ! ' : 'Regarde les deux gestes. '}
          La seule différence, c’est {cueNames[cue]}. {same
            ? 'Piko garde le même geste car ton modèle suit ' + cueNames[model.cue] + '.'
            : 'C’est justement ce que ton modèle regarde. Le geste change !'}</p>
        <p>Essaie maintenant de changer un autre indice au bal.</p>
      </>}
      <button className={guess === undefined ? s.linkAction : s.primary} onClick={play}>Aller au bal <ArrowRight/></button>
    </section>
  </>;
}
