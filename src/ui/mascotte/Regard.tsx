import { mix, PELAGE } from '@/ui/illustrations/atelier';
import type { MascotMood, MascotStage } from './contract';
import type { PartFn } from './parts';

const eyes = {
  moussaillon: { left: 48.2, right: 71.8, y: 31.7, w: 5.5, h: 4.8 },
  navigateur: { left: 49, right: 71, y: 31.4, w: 5.0, h: 3.45 },
  hublot: { left: 46.5, right: 73.5, y: 62, w: 6.8, h: 7.3 },
};

const oval = (x: number, y: number, w: number, h: number) =>
  `M${x-w} ${y}a${w} ${h} 0 1 0 ${2*w} 0a${w} ${h} 0 1 0 ${-2*w} 0Z`;

/** L'ouverture reste attachée au crâne. Seuls les iris se déplacent entre les deux commissures. */
export function Regard({ stage, mood, notebook = false, fromRight, P }: {
  stage: MascotStage; mood: MascotMood; notebook?: boolean; fromRight: boolean; P: PartFn;
}) {
  const { left, right, y, w, h } = eyes[stage];
  const centers = [left, right];
  const wink = stage === 'navigateur' && mood === 'joie';
  const shut = mood === 'joie' || mood === 'fier' || mood === 'endormi';
  const open = shut ? (wink ? [left] : []) : centers;
  const closed = shut ? (wink ? [right] : centers) : [];
  const lift = mood === 'endormi' ? .52 : mood === 'fier' ? -.65 : -1;
  const direction = fromRight ? 1 : -1;
  const rx = w * (stage === 'hublot' ? .81 : .71);
  const height = (cx: number) => h * (mood === 'soutien' ? .85 : mood === 'curieux' && cx === right ? .91 : 1);
  const centerX = (cx: number) => cx + (mood === 'curieux' ? w * .11 : 0);
  const centerY = y + (notebook ? .7 : mood === 'ecoute' ? -.48 : -.12);
  const aperture = (x: number) => {
    const a = height(x);
    return `M${x-w} ${y+.25}C${x-w} ${y-a*.71} ${x-w*.42} ${y-a} ${x} ${y-a}C${x+w*.75} ${y-a} ${x+w} ${y-a*.43} ${x+w} ${y}Q${x+w*.78} ${y+a} ${x} ${y+a}Q${x-w*.82} ${y+a} ${x-w} ${y+.25}Z`;
  };
  const line = closed.map(x => `M${x-w} ${y+1}q${w} ${h*lift*1.35} ${2*w} 0`).join('');
  return P('paupieres', [60,y], <>
    {open.length > 0 && <path d={open.map(aperture).join('')} fill="var(--eye-corner)" />}
    {/* The eye socket is smaller than a unit of head travel. Scale only the displacement, preserving the painted iris size. */}
    <g transform="scale(.32)">{P('yeux', [0,0], open.length > 0 && <g transform="scale(3.125)">
      <path d={open.map(x => oval(centerX(x),centerY,rx,height(x)*.85)).join('')} fill={PELAGE.encre} />
      <path d={open.map(x => {
        const cx = centerX(x), cy = centerY, a = height(x);
        return `M${cx-rx*.83} ${cy+.1}q${rx*.9} ${a*.92} ${rx*1.69} ${a*.01}q${-rx*.3} ${a*.76} ${-rx*.9} ${a*.7}q${-rx*.6} 0 ${-rx*.79} ${-a*.71}Z`;
      }).join('')} fill={mix(PELAGE.base, 62, PELAGE.encre)} />
      <path d={open.map(x => oval(centerX(x)+direction*rx*.32,centerY-height(x)*.34,rx*.3,rx*.26)).join('')} fill="var(--glass-light)" />
      {stage === 'moussaillon' && <path d={open.map(x => oval(centerX(x)-direction*rx*.42,centerY+height(x)*.36,.48,.4)).join('')} fill="var(--glass-light)" />}
    </g>)}</g>
    {open.length > 0 && stage !== 'hublot' && <path d={open.map(x => {
      const a = height(x), sign = x === left ? 1 : -1;
      return `M${x-sign*w} ${y+.6}q${sign*w*.18} ${-a*1.4} ${sign*w*1.16} ${-a*1.22}q${sign*w*.58} 0 ${sign*w*.84} ${a*.63}q${-sign*w*.62} ${-a*.53} ${-sign*w*.96} ${-a*.39}q${-sign*w*.69} ${a*.04} ${-sign*w*1.04} ${a*.98}Z`;
    }).join('')} fill={PELAGE.encre} />}
    {line && <path d={line} fill="none" stroke={PELAGE.encre} strokeWidth={stage === 'hublot' ? 3.1 : 1.85} strokeLinecap="round" />}
  </>);
}
