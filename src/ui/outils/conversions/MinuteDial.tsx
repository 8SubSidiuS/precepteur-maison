'use client';

import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { useCalmMotion } from '@/ui/hooks';
import { Button } from '@/ui/kit';
import type { Rat } from '@/engines/numbers/rational';

/** Garde les secondes exactes, même pour une fraction de minute. Les longues durées ont un seul arrêt pour les tours identiques. */
function dialStops({ n, d }: Rat) {
  const hour = BigInt(3600) * d;
  const quarter = BigInt(900) * d;
  const whole = (n / hour) * hour;
  const stops = [BigInt(0)];
  if (whole > 0) {
    for (let t = quarter; t <= hour; t += quarter) stops.push(t);
    if (whole > hour) stops.push(whole);
  }
  for (let t = whole + quarter; t < n; t += quarter) stops.push(t);
  if (n > whole) stops.push(n);
  return stops;
}

function durationText(n: bigint, d: bigint) {
  const h = n / (BigInt(3600) * d);
  const min = n / (BigInt(60) * d) % BigInt(60);
  const s = Number(n % (BigInt(60) * d)) / Number(d);
  return [h > 0 && h.toLocaleString('fr-FR') + ' h', min > 0 && min + ' min', s > 0 && s.toLocaleString('fr-FR', { maximumFractionDigits: 15 }) + ' s']
    .filter(Boolean).join(' ') || '0 min';
}

export function MinuteDial({ seconds }: { seconds: Rat }) {
  const stops = dialStops(seconds);
  const last = stops.length - 1;
  const [step, setStep] = useState(last);
  const forward = useRef<HTMLButtonElement>(null);
  const now = stops[step];
  const hour = BigInt(3600) * seconds.d;
  const turns = now / hour;
  const fraction = Number(now % hour) / Number(hour);
  // Un bloc de plusieurs tours est compté explicitement. L’aiguille est déjà revenue au sommet.
  const drawnTurns = turns <= 1 || seconds.n / hour === BigInt(2) ? Number(turns) : 1;
  const degrees = 360 * (drawnTurns + fraction);
  const angle = useMotionValue(degrees);
  const offset = useTransform(angle, a => a === 0 ? 1 : (1 - a % 360 / 360) % 1);
  const calm = useCalmMotion();
  useEffect(() => {
    if (calm || step === 0) { angle.jump(degrees); return; }
    const playback = animate(angle, degrees, { duration: .6, ease: [0.22, 0.62, 0.32, 1] });
    return () => playback.stop();
  }, [angle, degrees, step, calm]);
  const next = stops[step + 1];
  const delta = next !== undefined ? next - now : BigInt(0);
  const nextLabel = delta >= hour
    ? `Compter ${(delta / hour).toLocaleString('fr-FR')} tour${delta > hour ? 's' : ''} de plus`
    : `Avancer de ${durationText(delta, seconds.d)}`;
  const partOfHour = fraction === .25 ? 'Un quart de tour, c’est 15 minutes.'
    : fraction === .5 ? 'Un demi-tour, c’est 30 minutes.'
    : fraction === .75 ? 'Trois quarts de tour, c’est 45 minutes.' : 'Le trait montre la partie du tour déjà parcourue.';
  return <figure className="duree-lecture">
    <svg viewBox="0 0 100 100" className="duree-cadran" aria-hidden="true">
      <image href="/illustrations/gouache-v1/maths-cadran.webp" width="100" height="100" />
      {Array.from({ length: 60 }, (_, i) => <line key={i} x1="50" y1="10" x2="50" y2={i % 5 === 0 ? 15 : 12}
        stroke="#504833" strokeWidth={i % 5 === 0 ? 1.25 : .65} transform={`rotate(${i * 6} 50 50)`} />)}
      <motion.circle cx="50" cy="50" r="36" fill="none" stroke="#326963" strokeWidth="3" pathLength="1"
        strokeDasharray="1" strokeDashoffset={offset} transform="rotate(-90 50 50)" />
      <motion.path d="M47.8 53 L50 12 L52.2 53 Z" fill="#284e4e"
        style={{ rotate: angle, transformBox: 'view-box', transformOrigin: '50px 50px' }} />
      <circle cx="50" cy="50" r="2.8" fill="#865c2a" />
      {[0, 15, 30, 45].map((m, i) => <text key={m} x={50 + 27 * Math.sin(i * Math.PI / 2)}
        y={50 - 27 * Math.cos(i * Math.PI / 2)} textAnchor="middle" dominantBaseline="central" fontSize="8.5" fontWeight="700" fill="#373826" stroke="#f4e3ba" strokeWidth="1.5" paintOrder="stroke">{m}</text>)}
    </svg>
    <figcaption className="min-w-0 space-y-2">
      <strong>Un tour par heure</strong>
      <div aria-live="polite" aria-atomic="true">
        <p className="duree-valeur">{durationText(now, seconds.d)}</p>
        <p className="text-sm text-ink-soft">{now === BigInt(0) ? 'L’aiguille part du 0.'
          : turns === BigInt(0) ? partOfHour
          : `${turns.toLocaleString('fr-FR')} ${turns > 1 ? 'tours complets' : 'tour complet'}${fraction ? ' et ' + durationText(now % hour, seconds.d) + ' en plus.' : '. L’aiguille est revenue au 0.'}`}</p>
      </div>
      {last > 0 && <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" icon={<ArrowLeft />} disabled={step === 0}
          onClick={e => {
            if (step === 1 && e.detail === 0) forward.current?.focus();
            setStep(i => Math.max(0, i - 1));
          }}>Reculer</Button>
        <Button ref={forward} size="sm" variant="secondary" icon={step === last ? <RotateCcw /> : <ArrowRight />}
          onClick={() => setStep(i => i === last ? 0 : i + 1)}>{step === last ? 'Suivre l’aiguille depuis le début' : nextLabel}</Button>
      </div>}
    </figcaption>
  </figure>;
}
