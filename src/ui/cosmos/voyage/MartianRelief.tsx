import { useMemo, useState } from 'react';
import {
  impactOf,
  impactProfile,
  phobosImpacts,
  martianDaylight,
  type MartianVisit,
} from '@/engines/cosmos/renderer/martianMoonFlight';
import { getSolarSlopes } from '@/engines/cosmos/renderer/solarTerrain';
import type { MartianMoonId } from '@/engines/cosmos/renderer/martianSites';

const catalogueOptions = phobosImpacts.map(({ seq, diameter }) => (
  <option key={seq} value={seq}>
    {seq === 9 ? 'Limtoc' : 'N° ' + seq} · {diameter.toLocaleString('fr-FR')} m
  </option>
));

function Section({ visit }: { visit: MartianVisit }) {
  const shape = getSolarSlopes('phobos')?.shape;
  const cut = useMemo(() => shape && impactProfile(shape, visit), [shape, visit]);
  if (!cut) return null;
  const { profile, depth } = cut;
  const top = Math.max(...profile.map((p) => p.h)),
    bottom = Math.min(...profile.map((p) => p.h));
  const min = profile[0].x,
    max = profile[profile.length - 1].x;
  const x = (u: number) => 6 + (300 * (u - min)) / Math.max(1, max - min);
  const y = (h: number) => 6 + (55 * (top - h)) / Math.max(1, top - bottom);
  const line = profile.map((p) => x(p.x).toFixed(2) + ',' + y(p.h).toFixed(2)).join(' ');
  return (
    <div className="martian-section">
      <svg viewBox="0 0 312 88" role="img" aria-label="Coupe du terrain dans l’axe du survol">
        <polygon points={'6,68 ' + line + ' 306,68'} fill="#935b42" fillOpacity=".53" />
        <polyline points={line} fill="none" stroke="#efba86" strokeWidth="1.5" />
        <path d={'M6 ' + y(0) + 'H306'} stroke="#cadae0" strokeDasharray="4 4" fill="none" />
        <line x1={x(0)} x2={x(0)} y1={y(0)} y2={y(-depth)} stroke="#f8e6ab" />
        <g fill="#e1efff" fontSize="11">
          <text x="6" y="82">
            Au loin
          </text>
          <text x="156" y="82" textAnchor="middle">
            {Math.round(max - min).toLocaleString('fr-FR')} m
          </text>
          <text x="306" y="82" textAnchor="end">
            Vers toi
          </text>
        </g>
        <circle cx={x(0)} cy={y(-depth)} r="2.6" fill="#ffe4a8" />
      </svg>
      <div>
        <strong>Coupe du relief</strong>
        <p>
          Le centre est à environ {Math.round(Math.abs(depth)).toLocaleString('fr-FR')} m{' '}
          {depth >= 0 ? 'sous' : 'au-dessus de'} la ligne qui relie les deux bords. Les hauteurs sont agrandies
          sur le dessin. Tourne autour du cratère pour voir une autre coupe.
        </p>
      </div>
    </div>
  );
}
export function MartianRelief({
  id,
  visit,
  day,
  place,
}: {
  id: MartianMoonId;
  visit: MartianVisit;
  day: number;
  place: (visit: MartianVisit, day: number) => void;
}) {
  const active = impactOf(visit);
  const [season, setSeason] = useState<number>();
  const enter = (next: MartianVisit, side?: 'est' | 'ouest') => {
    const epoch = martianDaylight(id, day, next, side);
    setSeason(Math.abs(day - epoch) > 2 ? epoch : undefined);
    place(next, epoch);
  };
  const approach = (impact: number) => enter({ view: 'impact', arc: 0, impact });
  const index = active ? phobosImpacts.indexOf(active) : -1;
  const next = phobosImpacts[(index + 1) % phobosImpacts.length];
  const changeLighting = (side: 'est' | 'ouest') => enter(visit, side);
  return (
    <>
      <div className="exo-rail martian-sites">
        {id === 'phobos' ? (
          <>
            <button type="button" aria-pressed={active?.seq === 9} onClick={() => approach(9)}>
              Explorer le cratère Limtoc
            </button>
            <label>
              Cratères de Phobos
              <select
                aria-label="Cratères de Phobos"
                value={active?.seq ?? ''}
                onChange={(e) => approach(Number(e.currentTarget.value))}
              >
                <option value="" disabled>
                  Choisir parmi {phobosImpacts.length}
                </option>
                {catalogueOptions}
              </select>
            </label>
            {active && (
              <button type="button" onClick={() => approach(next.seq)}>
                Cratère suivant
              </button>
            )}
          </>
        ) : (
          <button
            type="button"
            aria-pressed={visit.view === 'sud'}
            onClick={() => enter({ view: 'sud', arc: 0 })}
          >
            Voir le grand creux du sud
          </button>
        )}
        {visit.view !== 'globe' && visit.view !== 'mars' && (
          <>
            <button type="button" onClick={() => changeLighting('est')}>
              Soleil à l’est
            </button>
            <button type="button" onClick={() => changeLighting('ouest')}>
              Soleil à l’ouest
            </button>
          </>
        )}
      </div>
      {active && season === day && (
        <p role="status">
          Le Soleil était trop bas pour éclairer le fond du cratère. La date du voyage a changé pour que tu le
          voies mieux.
        </p>
      )}
      {active && <Section visit={visit} />}
      {visit.view === 'sud' && (
        <p>
          La caméra vise un grand creux, vers 21° sud et 22° ouest. Essaie « Soleil à l’est » puis « Soleil à
          l’ouest » pour repérer les pentes.
        </p>
      )}
    </>
  );
}
