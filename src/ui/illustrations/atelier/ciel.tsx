/**
 * Le ciel : dégradé, astre (soleil le jour, lune la nuit : jamais de soleil la nuit), étoiles, nuages.
 * Besoin : `Defs noms={['ciel', 'halo']}`.
 */

import { Fin, Jour, Nuit, useDegrade } from './Decor';
import { f, hasard, tache, type Pt } from './geometrie';
import { mix, R } from './palette';

/** Le ciel, de y = 0 à l'horizon `hz`, sur toute la largeur `w`. Besoin : `ciel`. */
export function Ciel({ w, hz, x = 0 }: { w: number; hz: number; x?: number }) {
  const g = useDegrade();
  return <rect x={x} y={0} width={w} height={hz + 1} fill={g('ciel')} />;
}

/**
 * L'astre : un halo (le seul lavis du ciel), puis un soleil le jour ou une lune à mers la nuit.
 * Un seul des deux se voit (`il-j` / `il-n`, voir `tokens.css`). Besoin : `halo`.
 */
export function Astre({ cx, cy, r = 24, halo = 150, graine = 7 }: { cx: number; cy: number; r?: number; halo?: number; graine?: number }) {
  const g = useDegrade();
  const h = hasard(graine);
  return (
    <>
      <circle cx={cx} cy={cy} r={halo} fill={g('halo')} />
      <Jour>
        <circle cx={cx} cy={cy} r={r} fill={mix('white', 18, R.lumiere)} />
      </Jour>
      <Nuit>
        <circle cx={cx} cy={cy} r={r} fill={R.lueur} />
        <path
          d={tache(cx - r * 0.3, cy - r * 0.2, r * 0.25, r * 0.2, h, 0.15, 7) + tache(cx + r * 0.32, cy + r * 0.3, r * 0.33, r * 0.2, h, 0.15, 7) + tache(cx + r * 0.25, cy - r * 0.46, r * 0.17, r * 0.12, h, 0.15, 7)}
          fill={mix(R.lumiere, 45, R.lueur)}
        />
      </Nuit>
    </>
  );
}

/** Étoiles : deux tracés (petits points, grosses étoiles). La nuit seulement, détail fin. */
export function Etoiles({ w, hauteur, nombre = 40, graine = 11, x = 0 }: { w: number; hauteur: number; nombre?: number; graine?: number; x?: number }) {
  const h = hasard(graine);
  const petits: string[] = [];
  const grosses: string[] = [];
  for (let i = 0; i < nombre; i += 1) {
    const sx = x + h() * w;
    const sy = 4 + h() * (hauteur - 8);
    (i % 6 === 0 ? grosses : petits).push(`M${f(sx)} ${f(sy)}h.01`);
  }
  return (
    <Nuit>
      <Fin>
        <path d={petits.join('')} stroke={mix(R.lueur, 70, R.cielHaut)} strokeWidth={1.6} strokeLinecap="round" fill="none" />
        <path d={grosses.join('')} stroke={R.lueur} strokeWidth={2.8} strokeLinecap="round" fill="none" />
      </Fin>
    </Nuit>
  );
}

/** Un nuage : deux tracés de bosses qui se recouvrent (ombre froide dessous, corps clair), sans transparence. */
export function Nuage({ cx, cy, w, h, graine = 3 }: { cx: number; cy: number; w: number; h: number; graine?: number }) {
  const r = hasard(graine);
  const n = 5;
  const ombre: string[] = [];
  const corps: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const t = i / (n - 1);
    const bump = Math.sin(t * Math.PI);
    const ex = cx + (t - 0.5) * w * 0.78;
    const ey = cy - bump * h * 0.32 + r.soft() * h * 0.06;
    const rx = w * (0.13 + 0.1 * bump);
    const ry = h * (0.38 + 0.3 * bump);
    ombre.push(tache(ex + 2, ey + h * 0.22, rx * 0.96, ry * 0.86, r, 0.08, 8));
    corps.push(tache(ex, ey, rx, ry, r, 0.08, 8));
  }
  corps.push(tache(cx, cy + h * 0.1, w * 0.46, h * 0.26, r, 0.05, 8));
  return (
    <g>
      <path d={ombre.join('')} fill={R.nuageOmbre} />
      <path d={corps.join('')} fill={R.nuage} />
    </g>
  );
}

/** Un nuage en filament : une touche longue et fine (cirrus), détail fin. */
export function Filament({ x1, y1, x2, y2, w = 4 }: { x1: number; y1: number; x2: number; y2: number; w?: number }) {
  const mx = (x1 + x2) / 2;
  return (
    <Fin>
      <path d={`M${f(x1)} ${f(y1)}Q${f(mx)} ${f(Math.min(y1, y2) - w)} ${f(x2)} ${f(y2)}Q${f(mx)} ${f(Math.max(y1, y2) + w / 2)} ${f(x1)} ${f(y1)}Z`} fill={mix(R.nuage, 60, R.cielBas)} />
    </Fin>
  );
}

export type { Pt };
