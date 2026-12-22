'use client';

import { Flag } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { HorizontalNumberLinePrimitive, ProportionalBarComparatorPrimitive, VerticalAxisPrimitive } from '@/ai/schemas/jit-widget.schema';
import { cn } from '@/ui/cn';
import { SceneTrack } from './inventions/SceneTrack';
import { withMinusSign } from './shared';

export { LayersView } from './inventions/SeaChart';

const fr = (n: number) => withMinusSign(n.toLocaleString('fr-FR', { maximumFractionDigits: 6 }));
const signed = (n: number) => n > 0 ? `+${fr(n)}` : fr(n);
const floorName = (n: number) => n === 0 ? 'Niveau 0 · la mer' : n > 0 ? `Pont ${signed(n)}` : `Cale ${signed(n)}`;

/** Le seuil de la cabine et le quai du niveau zéro utilisent la même hauteur de palier. */
export function VerticalAxisView({ prim, value, target, onPick }: {
  prim: VerticalAxisPrimitive; value: number; target: number; onPick: (value: number) => void;
}) {
  const top = Math.floor(prim.max);
  const levels = Array.from({ length: top - Math.ceil(prim.min) + 1 }, (_, i) => top - i);
  const waterline = Math.min(1, Math.max(0, (top + 1) / Math.max(1, levels.length)));
  const distance = Math.abs(value);
  const relativeToSea = value === 0 ? 'Au niveau de la mer' :
    `${fr(distance)} pont${distance > 1 ? 's' : ''} ${value < 0 ? 'sous' : 'au-dessus de'} la mer`;
  return <div data-invention="ascenseur" className="invention-panneau">
    <div className="invention-ponts" role="group" aria-label="Les niveaux de l’axe"
      style={{ '--flottaison': `${100 * waterline}%` } as CSSProperties}>
      <div className="invention-glissiere" aria-hidden="true" />
      {levels.map(lvl =>
        <button key={lvl} type="button" className="invention-pont" aria-pressed={value === lvl}
          aria-label={`${floorName(lvl)}${target === lvl ? ' · Cible' : ''}`}
          onClick={() => onPick(lvl)} data-mer={lvl === 0 || undefined}>
          <span>{lvl === 0 ? <><b className="invention-zero-long">Niveau 0 · la mer</b><b className="invention-zero-court">Mer · 0</b></> : floorName(lvl)}</span>
          {target === lvl && <span className="invention-but"><Flag size={13} aria-hidden="true" /> Cible</span>}
        </button>
      )}
      <div className="invention-cabine" aria-hidden="true" style={{ transform: `translateY(${(top - value) * 100}%)` }}>
        <img src="/illustrations/gouache-v1/invention-cabine.webp" alt="" draggable={false} />
      </div>
    </div>
    <p className="invention-legende"><strong>Cabine ici ({signed(value)})</strong>
      <span title={withMinusSign(value === 0 ? prim.zero_label : value > 0 ? prim.positive_label : prim.negative_label)}>{relativeToSea}</span></p>
  </div>;
}

const foot = { x: 62, y: 272 };
const summit = { x: 574, y: 63 };
const ropePoint = (part: number) => ({
  x: foot.x + (summit.x - foot.x) * part,
  y: foot.y + (summit.y - foot.y) * part,
});

export function NumberLineView({ prim, value, target, onPick }: {
  prim: HorizontalNumberLinePrimitive; value: number; target: number; onPick: (value: number) => void;
}) {
  const span = prim.max - prim.min;
  const ratio = (n: number) => Math.min(1, Math.max(0, (n - prim.min) / span));
  const part = ratio(value), point = ropePoint(part), goal = ropePoint(ratio(target));
  const divisions = Math.ceil(span / prim.step);
  const stride = Math.max(1, Math.ceil(divisions / 40));
  const graduations = Array.from({ length: Math.ceil(divisions / stride) }, (_, i) => ratio(prim.min + i * stride * prim.step)).concat(1);
  return <div className="space-y-3">
    <figure className="invention-panneau" data-invention="paroi">
      <svg className="invention-paroi" viewBox="0 0 640 334" role="group" aria-label={`Paroi graduée de ${fr(prim.min)} à ${fr(prim.max)} ${prim.unit_label}`}>
        <path d={`M${foot.x} ${foot.y} L${summit.x} ${summit.y}`} className="invention-corde-ombre" />
        <path d={`M${foot.x} ${foot.y} L${summit.x} ${summit.y}`} className="invention-corde" />
        <path d={`M${foot.x} ${foot.y} L${summit.x} ${summit.y}`} pathLength="1" className="invention-corde-parcourue"
          strokeDasharray={`${part} 2`} />
        {graduations.map(t => {
          const pt = ropePoint(t);
          return <g key={t}><path d={`M${pt.x-3} ${pt.y-7} l6 14`} stroke="#493c35" strokeWidth="4" />
            <circle cx={pt.x} cy={pt.y} r={t === 0 || t === 1 ? 6 : 3} fill="#f9dc93" stroke="#584336" strokeWidth="2" /></g>;
        })}
        {[0, 1].concat(Number.isInteger(span / (2 * prim.step)) ? [.5] : []).map(t => {
          const mark = ropePoint(t);
          return <text key={t} x={mark.x} y={mark.y + 52} textAnchor="middle" className="invention-altitude">
            {fr(prim.min + span * t)}
          </text>;
        })}
        <path d={`M${goal.x} ${goal.y - 8} v-27 l17 5 -17 7`} fill="#e4a84b" stroke="#52392e" strokeWidth="3" />
        <text x={goal.x} y={goal.y - 42} textAnchor="middle" className="invention-altitude" aria-hidden="true">
          Cible : {fr(target)}
        </text>
        <g className="invention-mobile" style={{ transform: `translate(${point.x}px,${point.y}px)` }}>
          <image href="/illustrations/gouache-v1/invention-mousqueton.webp" x="-15" y="-8" width="30" height="45" />
        </g>
        <SceneTrack start={foot} end={summit} min={prim.min} max={prim.max} step={prim.step} value={value}
          label="Déplacer le mousqueton sur la corde" valueText={`${fr(value)} ${prim.unit_label}`} onPick={onPick} />
      </svg>
      <figcaption className="invention-legende"><strong>{fr(value)} {prim.unit_label}</strong>
        <span>{prim.landmarks.find(lm => lm.value === value)?.label ?? `Un cran vaut ${fr(prim.step)} ${prim.unit_label}.`}</span></figcaption>
    </figure>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Les repères">
      {prim.landmarks.map(lm => <button key={lm.value} type="button" aria-pressed={lm.value === value}
        onClick={() => onPick(lm.value)} className={cn('tap cursor-pointer rounded-btn border-2 px-3 py-2 text-left',
          lm.value === value ? 'border-accent bg-accent-soft' : 'border-line bg-raised hover:border-ink-faint')}>
        <span className="block font-semibold text-ink">{fr(lm.value)} {prim.unit_label}</span>
        <span className="block text-[0.82rem] text-ink-soft">{withMinusSign(lm.label)}</span>
      </button>)}
    </div>
  </div>;
}

export function BarsView({ prim, value, step, onPick }: {
  prim: ProportionalBarComparatorPrimitive; value: number; step: number; onPick: (value: number) => void;
}) {
  const { min_primary: min, max_primary: max, conversion_factor: factor } = prim;
  const span = max - min, part = Math.min(1, Math.max(0, (value - min) / span));
  const steps = Array.from({ length: Math.min(24, Math.ceil(span / step)) }, (_, i) => Number((min + i * step).toFixed(8))).concat(max);
  const left = 46, width = 548, marker = left + part * width;
  const yTop = 182, yBottom = 259;
  return <div className="space-y-3">
    <figure data-invention="passerelle" className="invention-panneau">
      <svg className="invention-passerelle" viewBox="0 0 640 324" role="group" aria-label="Les deux échelles du convertisseur">
        <g className="invention-mobile" style={{ transform: `translateX(${marker}px)` }} aria-hidden="true">
          <path d={`M0 ${yTop - 1} V${yBottom + 10}`} stroke="#231e1c" strokeWidth="7" />
          <path d={`M0 ${yTop - 1} V${yBottom + 10}`} stroke="#ffdf97" strokeWidth="3" />
          <path d={`M-9 ${yTop-17} h18 l-9 16 Z`} fill="#ffd78e" stroke="#50392b" strokeWidth="2" />
        </g>
        {[[yTop, prim.primary_unit, 1], [yBottom, prim.secondary_unit, factor]].map(([level, unit, multiplier], i) => {
          const y = Number(level), mult = Number(multiplier);
          return <g key={i} role="img" aria-label={`${fr(value * mult)} ${unit}`}>
            <rect x={left} y={y} width={width} height="10" rx="2" fill="#102d30" stroke="#b8aa83" strokeWidth="2" />
            <rect className="invention-jauge" x={left} y={y} width={part * width} height="10" fill={i === 0 ? '#f7c476' : '#8edacf'} />
            <text className="invention-unite" x={left} y={y - 9}>{unit}</text>
            {[0, .25, .5, .75, 1].map(t => <g key={t}>
              <path d={`M${left + t * width} ${y + 11} v6`} stroke="#e5d8ba" strokeWidth="2" />
              {(t === 0 || t === .5 || t === 1) && <text x={left + t * width} y={y + 36} textAnchor="middle">{fr((min + t * span) * mult)}</text>}
            </g>)}
          </g>;
        })}
        {[yTop, yBottom].map((y, i) => {
          const scale = i === 0 ? 1 : factor;
          const unit = i === 0 ? prim.primary_unit : prim.secondary_unit;
          return <SceneTrack key={y} start={{x:left,y}} end={{x:left+width,y}}
            value={value * scale} min={min * scale} max={max * scale} step={step * scale}
            label={`Déplacer le curseur en ${unit}`} valueText={`${fr(value * scale)} ${unit}`}
            onPick={next => onPick(next / scale)} hitWidth={26} />;
        })}
      </svg>
      <figcaption className="invention-legende"><strong>{fr(value)} {prim.primary_unit} {value === 0 ? '=' : '≈'} {fr(value * factor)} {prim.secondary_unit}</strong>
        <span>Pour passer des {prim.primary_unit} aux {prim.secondary_unit}, on multiplie par {fr(factor)}.</span></figcaption>
    </figure>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Valeurs possibles">
      {steps.map(v => <button key={v} type="button" aria-pressed={value === v} onClick={() => onPick(v)}
        className={cn('tap cursor-pointer rounded-btn border-2 px-3 font-semibold transition-colors',
          value === v ? 'border-accent bg-accent text-on-accent' : 'border-line bg-raised text-ink hover:border-ink-faint')}>
        {fr(v)} {prim.primary_unit}
      </button>)}
    </div>
  </div>;
}
