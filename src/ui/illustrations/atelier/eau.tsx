/**
 * La mer : un dégradé, des traces de pinceau groupées (huit tracés pour une centaine de touches, tous opaques), la route du
 * soleil ou de la lune, les crêtes, la vague de premier plan. Besoin : `Defs noms={['mer']}`.
 */

import { Fin, useDegrade } from './Decor';
import { bandeOndulee, creteOndulee, f, hasard, onde, touche } from './geometrie';
import { mix, R } from './palette';

/**
 * La mer, de l'horizon `hz` au bas `bas`. `densite` : nombre de touches (≈ 100 pour un bandeau, ≈ 40 pour une vignette).
 * Les touches sont des nuances OPAQUES de la mer (mélanges), regroupées par teinte : aucun lavis.
 */
export function Mer({ w, hz, bas, densite = 100, graine = 21, xmin = 0 }: { w: number; hz: number; bas: number; densite?: number; graine?: number; xmin?: number }) {
  const g = useDegrade();
  const r = hasard(graine);
  const tons = [mix(R.mer1, 62, R.mer2), mix(R.mer3, 58, R.mer2), mix(R.vert, 22, R.mer2), mix(R.ecume, 16, R.mer2)];
  // deux intensités par teinte : douce, franche
  const lots: string[][] = tons.flatMap(() => [[], []]);
  const hauteur = bas - hz;
  for (let i = 0; i < densite; i += 1) {
    const prof = Math.pow(r(), 1.5);
    const y = hz + 3 + prof * (hauteur - 8);
    const s = 0.25 + prof;
    const len = (60 + r() * 230) * (0.45 + s * 0.7) * (w / 1000);
    const x = xmin + r() * (w + 100) - 50 - len / 2;
    const ep = (1.2 + r() * 2.4) * (0.5 + s * 1.7);
    lots[Math.floor(r() * tons.length) * 2 + (r() < 0.6 ? 0 : 1)].push(touche(x, y, x + len, y + (r() - 0.5) * 2, ep, (r() - 0.5) * 1.2));
  }
  return (
    <g>
      <rect x={xmin} y={hz} width={w} height={hauteur} fill={g('mer')} />
      {lots.map((lot, i) => (lot.length ? <path key={i} d={lot.join('')} fill={i % 2 ? tons[i >> 1] : mix(tons[i >> 1], 55, R.mer2)} /> : null))}
    </g>
  );
}

/**
 * La route du soleil ou de la lune sur l'eau : des touches de lumière qui s'élargissent vers nous (opaques).
 * Le soir elles sont plus franches (`--il-nuit`).
 */
export function Reflet({ cx, hz, longueur = 108, nombre = 14, graine = 5 }: { cx: number; hz: number; longueur?: number; nombre?: number; graine?: number }) {
  const r = hasard(graine);
  const d: string[] = [];
  for (let i = 0; i < nombre; i += 1) {
    const t = i / (nombre - 1);
    const y = hz + 5 + t * t * longueur + i * 0.7;
    const w = 8 + t * 80 + r() * 10;
    d.push(touche(cx - w / 2 + (r() - 0.5) * 8, y, cx + w / 2, y, 1.4 + t * 3.6, 0));
  }
  return <path d={d.join('')} fill={mix(R.lueur, 78, R.mer2)} />;
}

/** Crêtes d'écume : de petits groupes de trois traits décalés, plus larges près de nous. Détail fin. */
export function Cretes({ w, hz, bas, nombre = 15, graine = 33 }: { w: number; hz: number; bas: number; nombre?: number; graine?: number }) {
  const r = hasard(graine);
  const d: string[] = [];
  for (let i = 0; i < nombre; i += 1) {
    const prof = Math.pow(r(), 1.2);
    const y = hz + 12 + prof * (bas - hz - 34);
    const len = 14 + prof * 46 + r() * 16;
    const x = 20 + r() * (w - 40);
    d.push(onde(x, y, len, 1.4 + prof * 2.6) + onde(x + len * 0.34, y + 2.2 + prof * 3, len * 0.6, 1.2 + prof * 2) + onde(x - len * 0.2, y + 4.4 + prof * 6, len * 0.42, 1 + prof * 1.6));
  }
  return (
    <Fin>
      <path d={d.join('')} fill="none" stroke={mix(R.ecume, 70, R.mer2)} strokeWidth={2.4} strokeLinecap="round" />
    </Fin>
  );
}

/** La vague de premier plan : deux bandes sombres et une crête d'écume en tirets. Cadre le bas de la scène. */
export function VagueAvant({ x0, x1, y, bas }: { x0: number; x1: number; y: number; bas: number }) {
  const crete = creteOndulee(x0, x1, y, 5.5, 120, 20).d;
  return (
    <g>
      <path d={bandeOndulee(x0, x1, y, 5.5, 120, bas, 20)} fill={R.mer3} />
      <path d={bandeOndulee(x0, x1, y + 9, 4.5, 90, bas, 50)} fill={mix(R.mer4, 70, R.mer3)} />
      <path d={crete} fill="none" stroke={R.ecume} strokeWidth={3} strokeLinecap="round" strokeDasharray="34 8 12 9" />
    </g>
  );
}

/** Le rivage : une frange d'écume en tirets le long d'une ligne (pied d'un rocher, d'une plage). Détail moyen. */
export function Frange({ x1, x2, y, amp = 3, graine = 1 }: { x1: number; x2: number; y: number; amp?: number; graine?: number }) {
  const h = hasard(graine);
  const d = `M${f(x1)} ${f(y)}Q${f(x1 + (x2 - x1) * 0.3)} ${f(y + amp + h() * 2)} ${f(x1 + (x2 - x1) * 0.6)} ${f(y + amp * 0.8)}T${f(x2)} ${f(y - 1)}`;
  return <path d={d} fill="none" stroke={R.ecume} strokeWidth={3.2} strokeLinecap="round" strokeDasharray="6 5" />;
}
