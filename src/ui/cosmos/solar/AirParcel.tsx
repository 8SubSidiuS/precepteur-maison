import type { ShieldAir } from '@/engines/cosmos/physics/shockAir';
import { parcelColor } from '@/engines/cosmos/renderer/shockLayer';

export function AirParcel({ air, elapsed }: { air: ShieldAir; elapsed: number }) {
  const density = air.compression.toLocaleString('fr-FR', { maximumFractionDigits: air.compression < 2 ? 2 : 1 });
  const hasPair = air.shock || air.speed === 0;
  return <figure className="sky-manipulation">
    <figcaption>Une même quantité d’air · que deviennent les vingt points ?</figcaption>
    <svg className="sky-experiment-frame" viewBox="0 0 380 84" role="img"
      aria-label={air.shock ? 'Après le choc, les vingt points sont plus serrés. Le cadre en pointillés montre leur place au départ.'
        : air.speed === 0 ? 'Au repos, les deux cadres ont la même taille.'
          : 'L’air arrive vers le bouclier. Il n’y a pas d’onde de choc à traverser.'}>
      {air.shock && <path d="M206 47h-35m7-5 -7 5 7 5" stroke="#e9e1d0" strokeWidth="2" fill="none" />}
      {air.shock && <rect x="36" y="19.5" width="126" height="55" rx="4" fill="none" stroke="#a5bdc9" strokeDasharray="4 4" />}
      {(hasPair ? [false, true] : [false]).map(after => {
        const ratio = after ? air.compression : 1;
        // The boxes have equal depth. Their visible areas follow the volume ratio.
        const width = 126 / Math.sqrt(ratio), height = 55 / Math.sqrt(ratio);
        const cx = hasPair ? (after ? 99 : 281) : 190;
        const temperature = after ? air.temperature : air.before.temperature;
        const color = parcelColor(temperature, air.before.temperature);
        const agitation = Math.sqrt(temperature / air.before.temperature);
        return <g key={String(after)}>
          <rect x={cx - width / 2} y={47 - height / 2} width={width} height={height} rx="4" fill="#192c3b" stroke={color} />
          {Array.from({ length: 20 }, (_, i) => {
            const phase = elapsed * 0.26 * agitation + i * 2.4;
            const x = cx + width * ((i % 5 - 2) * 0.18) + 1.15 * Math.sin(phase);
            const y = 47 + height * ((Math.floor(i / 5) - 1.5) * 0.22) + 0.85 * Math.cos(phase * 1.3);
            return <circle key={i} cx={x} cy={y} r={Math.min(2, height / 12)} fill={color} />;
          })}
        </g>;
      })}
    </svg>
    {hasPair ? <div className="grid grid-cols-2 gap-2 text-center text-sm">
      <span>{air.shock ? 'Juste après l’onde de choc' : 'Même air au repos'}</span>
      <span>{air.shock ? 'Avant le choc' : 'Air au repos'}</span>
    </div> : <div className="text-center text-sm">Air qui arrive</div>}
    <p>{air.shock
      ? <>Les 20 points tiennent maintenant dans un cadre plus petit. Les pointillés montrent la taille de départ. {air.compression >= 1.01
        ? <strong>L’air est environ {density} fois plus dense : il tient dans {density} fois moins de place.</strong>
        : 'La différence est si petite qu’on la voit à peine.'}</>
      : air.speed === 0
        ? 'Les deux cadres ont la même taille. Même au repos, les molécules qui composent l’air bougent dans tous les sens.'
        : 'L’air change peu à peu de direction et de vitesse en contournant le bouclier. Il peut se comprimer doucement.'}</p>
  </figure>;
}
