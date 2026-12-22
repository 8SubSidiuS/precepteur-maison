import { friends } from './reef';
import s from './piko.module.css';

export function Friend({ index }: { index: number }) {
  const eyes = <g fill="#203549" stroke="none">
    {[-1, 1].map(n => <g key={n}>
      <ellipse cx={n * 9} cy="-1" rx="3" ry="3.9"/>
      <circle cx={n * 9 - .8} cy="-2" r="1" fill="white"/>
      <ellipse cx={n * 14} cy="4" rx="3.6" ry="1.8" fill="#fd9187"/>
    </g>)}
    <path d="M-3 3Q0 7 3 3" fill="none" stroke="#203549" strokeWidth="1.7"/>
  </g>;
  return <g strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
    {index === 0 && <g stroke="#984634" fill="#f46a51">
      {[-1, 1].map(n => <g key={n} transform={'scale(' + n + ' 1)'}>
        <path d="M16 4Q30 2 32 12M14 9Q22 9 25 17M19 3L29 -9" fill="none" strokeWidth="4"/>
        <path d="M23 -8Q17 -16 25 -24L30 -14L37 -21Q45 -3 29 -4Z"/>
      </g>)}
      <ellipse rx="23" ry="15" cy="2" fill="#ff8457"/>
      <path d="M-14 -7Q-9 -11 -3 -10" fill="none" stroke="#ffd394" strokeWidth="3"/>
    </g>}
    {index === 1 && <g stroke="#714b8a">
      <path d="M-14 3C-28 17 -8 16 -18 25M-4 4Q-9 13 -4 23M7 3C-1 20 18 12 8 26M15 5Q24 14 17 20" fill="none" stroke="#c491dd" strokeWidth="5"/>
      <path d="M-25 7C-25 -33 25 -33 25 7Q20 14 12 8Q5 16 0 9Q-9 15 -14 8Q-21 13 -25 7" fill="#e2bbff"/>
      <path d="M-15 -9Q-11 -15 -5 -15" fill="none" stroke="#ffedfc" strokeWidth="4"/>
    </g>}
    {index === 2 && <g fill="#8fda71" stroke="#216858">
      <path d="M-17 1Q-42 -14 -34 7Q-30 20 -14 11Q-20 26 -6 22L5 20Q20 26 15 10Q30 22 36 4Q40 -11 17 1Z"/>
      <ellipse rx="22" ry="20" cy="1" fill="#378e69"/>
      <path d="M-12 16L-6 10H6L13 16M0 10V20" fill="none" stroke="#afe77d"/>
      <ellipse rx="19" ry="15" fill="#bcf289" cy="-3"/>{eyes}
    </g>}
    {index === 3 && <g fill="#ffb135" stroke="#955329">
      <path d="M15 -1Q41 -27 36 -4L35 11Q36 23 15 6Z"/>
      <path d="M-11 -9Q-7 -26 10 -20L13 -12L5 -7Z"/>
      <ellipse rx="25" ry="17" cy="1" fill="#ff974b"/>
      <path d="M10 -12Q4 -1 11 15" fill="none" stroke="#fff4d5" strokeWidth="7"/>
      <g transform="translate(-8 0) scale(.8)">{eyes}</g>
    </g>}
    {index === 4 && <g fill="#ffd24d" stroke="#ba6134">
      <path d="M-11 -10Q0 -47 11 -10Q49 -11 19 8Q31 40 0 20Q-30 40 -18 8Q-49 -11 -11 -10Z"/>
      <path d="M-3 -14L0 -20" stroke="#fff4c4" strokeWidth="4"/>
      <circle r="2" cy="13" stroke="none" fill="#f69532"/>
    </g>}
    {index === 5 && <g fill="#7faeef" stroke="#31517b">
      <path d="M11 3Q27 8 28 -6Q16 -18 27 -22L32 -13Q44 -27 40 -12L35 -5Q30 24 -7 18Q-32 19 -31 -2C-31 -26 10 -27 11 3"/>
      <path d="M-29 5Q-10 15 17 11Q-17 28 -29 5" fill="#c8f2ff" stroke="none"/>
      <g transform="translate(-11 -2)">{eyes}</g>
    </g>}
    {index !== 2 && index !== 3 && index !== 5 && eyes}
  </g>;
}

export function Friends({ pearls, current, choose }: { pearls: number; current: number; choose: (index: number) => void }) {
  return <>
    <p className={s.kicker}>Mon lagon · {pearls} {pearls > 1 ? 'perles' : 'perle'}</p>
    <h2>Les amis de Piko</h2>
    <p>Choisis qui nage avec Piko. Tes perles restent dans ta collection.</p>
    <div className={s.friends}>
      {friends.map((f, index) => {
        const ready = pearls >= f.pearls;
        return <button key={f.name} disabled={!ready} aria-pressed={ready && current === index}
          onClick={() => choose(index)}>
          <svg viewBox="-45 -30 90 60" aria-hidden="true"><Friend index={index}/></svg>
          {f.name}<small>{ready ? f.kind : f.pearls + ' perles'}</small>
        </button>;
      })}
    </div>
  </>;
}
