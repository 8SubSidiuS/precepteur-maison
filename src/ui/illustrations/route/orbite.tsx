/**
 * ORBITE : le limbe incurvé d'une planète en bas à gauche et son ANNEAU, dont l'arc arrière passe sous la trajectoire et cadre le bas à
 * droite (le premier plan : jamais un rocher qui flotte seul, les astéroïdes tournent sur l'anneau) ; des orbites en pointillé, un ciel
 * haut et habité (nuées, géante gazeuse, comète, galaxie, satellite, lunes). L'espace n'est jamais noir le jour.
 *
 * Palette : le fond d'espace est la teinte de scène de l'univers (`R.u2` : lilas pâle le jour, indigo profond la nuit) tirée vers le ciel
 * du kit ; la planète est faite de la mer (`R.mer1…4`) et de la terre (`R.vert`) du kit, éclairée de côté ; `R.u1` (indigo, violet clair la nuit)
 * pour les sphères des planètes-repères, les panneaux et la teinte des astéroïdes (sur la roche du kit) ; `R.u3` (le jaune de l'univers) pour les anneaux
 * des planètes-repères ; `R.u4` pour la brume de l'atmosphère, les nuées et la géante ; l'anneau de la planète mêle `R.mur`, `R.lumiere` et `R.u4` à
 * `R.u2` (pâle le jour, éteint la nuit). L'accent n'est que la route faite, le nez et les ailerons de la fusée, l'anneau d'amarrage de la
 * station, le fanion et l'anneau du pion.
 * Lumière : l'aube spatiale, le soleil bas à gauche, la planète, la géante et les astéroïdes éclairés de côté ; Soir = espace profond (étoiles,
 * nébuleuse, une lune), la planète à CONTRE-JOUR (corps sombre, fin croissant de lumière sur son bord).
 * Repère : la PLANÈTE, une sphère et son anneau (le mot de l'univers est « planète », Tome 14, K2) : pâle et éteinte / nette, anneau plein, en cours /
 * allumée, avec un étage de fusée largué à côté (la fusée est passée), franchie.
 * Pion : la FUSÉE (nez et ailerons à l'accent), qui pivote avec la pente de la trajectoire. Arrivée : la STATION ORBITALE (panneaux, hublots).
 */

import { EtudePeinte, PaysagePeint } from '@/ui/illustrations/atelier/Peinture';
import {
  Astre,
  darken,
  etincelle,
  Etoiles,
  f,
  Fin,
  hasard,
  Jour,
  lighten,
  Lueur,
  mix,
  Nuit,
  points,
  polygone,
  type Pt,
  R,
  type Hasard,
  Station,
  tache,
  touche,
  useDegrade,
  useIdLocal,
} from '@/ui/illustrations/atelier';
import { clamp, courbeParNoeuds } from './geometry';
import type { ArriveeProps, AvantPlanProps, FondProps, Ligne, PionProps, RepereProps, UniversArt } from './types';

const H = 250;
/** La planète : son centre et son rayon (le limbe qui monte en bas à gauche). */
const PLANETE = { cx: 150, cy: 424, r: 288 } as const;

/** La trajectoire part de la surface de la planète, monte vite puis s'incurve vers l'orbite de la station, tout en haut à droite. */
const ligne: Ligne = {
  profondeur: (() => {
    const courbe = courbeParNoeuds([[0, 1], [0.12, 0.8], [0.26, 0.6], [0.42, 0.46], [0.58, 0.34], [0.74, 0.2], [0.88, 0.09], [1, 0]]);
    return (t: number) => clamp(courbe(t), 0, 1);
  })(),
  yPlein: (d) => 92 + 120 * d,
  yCompact: (d) => 128 + 58 * d,
};

/**
 * L'anneau de la planète : des bandes concentriques dans son plan, autour de son centre, inclinées. On n'en voit que l'arc ARRIÈRE (l'avant
 * passe sous le cadre) : il sort de derrière le limbe, passe sous la trajectoire et cadre le bas à droite. `k` : rayon relatif d'une bande.
 */
const ANNEAU = { rx: 975, ry: 170, rot: -9 } as const;

/** Un point de l'anneau, à l'angle `t` (de π à 2π : l'arc arrière) et au rayon relatif `k`. */
function surAnneau(t: number, k: number): Pt {
  const a = (ANNEAU.rot * Math.PI) / 180;
  const x0 = ANNEAU.rx * k * Math.cos(t);
  const y0 = ANNEAU.ry * k * Math.sin(t);
  return [PLANETE.cx + x0 * Math.cos(a) - y0 * Math.sin(a), PLANETE.cy + x0 * Math.sin(a) + y0 * Math.cos(a)];
}

/** Une bande de l'anneau, du rayon relatif `k1` (dehors) à `k2` (dedans) : deux ellipses, remplies en pair-impair. */
function bande(k1: number, k2: number): string {
  const ovale = (k: number) => {
    const [rx, ry] = [ANNEAU.rx * k, ANNEAU.ry * k];
    return `M${f(PLANETE.cx - rx)} ${f(PLANETE.cy)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`;
  };
  return ovale(k1) + ovale(k2);
}

/** L'angle de l'arc arrière de l'anneau où il passe à l'abscisse `x` (au rayon `k`), par dichotomie. */
function angleAnneau(x: number, k: number): number {
  let lo = Math.PI * 1.02;
  let hi = Math.PI * 1.98;
  for (let i = 0; i < 24; i += 1) {
    const m = (lo + hi) / 2;
    if (surAnneau(m, k)[0] < x) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** Un astéroïde : un caillou anguleux en trois valeurs (base, facette éclairée en haut à gauche, flanc d'ombre). Autour de (x, y), rayon `t`. */
function asteroide(x: number, y: number, t: number, r: Hasard): { base: string; clair: string; ombre: string } {
  const pts = Array.from({ length: 7 }, (_, i): Pt => {
    const a = (i / 7) * Math.PI * 2 + r.soft() * 0.3;
    const k = t * (0.8 + 0.35 * r());
    return [x + Math.cos(a) * k, y + Math.sin(a) * k * 0.82];
  });
  return {
    base: polygone(pts),
    clair: polygone([[x - t * 0.8, y - t * 0.1], [x - t * 0.5, y - t * 0.62], [x + t * 0.2, y - t * 0.7], [x - t * 0.05, y - t * 0.2]]),
    ombre: polygone([[x + t * 0.75, y - t * 0.1], [x + t * 0.6, y + t * 0.55], [x - t * 0.1, y + t * 0.72], [x + t * 0.2, y + t * 0.25]]),
  };
}

function Fond({ w }: FondProps) {
  const g = useDegrade();
  const espace = useIdLocal('espace');
  const nebuleuse = useIdLocal('nebuleuse');
  const planete = useIdLocal('planete');
  const geante = useIdLocal('geante');
  const r = hasard(23);
  const { cx, cy, r: R0 } = PLANETE;
  /** Le croissant de lumière sur le bord de la planète, du côté du soleil (en haut à gauche). */
  const limbe = (rr: number) => `M${f(cx + rr * Math.cos(3.3))} ${f(cy + rr * Math.sin(3.3))}A${rr} ${rr} 0 0 1 ${f(cx + rr * Math.cos(4.6))} ${f(cy + rr * Math.sin(4.6))}`;
  // Les continents et les nuages, posés dans la partie visible de la planète (en bas à gauche).
  const continents = [
    tache(60, 200, 52, 20, r, 0.16, 10, -0.3) + tache(130, 222, 38, 14, r, 0.16, 9, 0.2) + tache(230, 232, 60, 16, r, 0.14, 10, -0.1) + tache(320, 244, 38, 12, r, 0.16, 8, 0.1),
    tache(18, 232, 40, 12, r, 0.14, 9) + tache(176, 246, 44, 11, r, 0.14, 9),
  ];
  const nuages = [touche(10, 188, 120, 178, 7, 2), touche(150, 206, 290, 198, 6, -2), touche(60, 236, 190, 230, 5, 2), touche(270, 226, 380, 240, 5, 1)].join('');
  const nuageOmbre = [touche(14, 192, 124, 182, 3, 1), touche(154, 210, 294, 202, 3, 1)].join('');

  // Les nuées cosmiques : de longues traînées peintes (des aplats, pas des lavis), un dessous plus soutenu et un dessus clair.
  const nuees: ReadonlyArray<readonly [number, number, number, number]> = [
    [0.46, 110, 210, 11],
    [0.8, 150, 150, 9],
    [0.2, 18, 130, 8],
    [0.66, 34, 120, 7],
  ];
  // chaque nuée : trois coups de pinceau longs et fins, décalés (des cirrus de l'espace), le dessous plus soutenu
  const nueesOmbre = nuees
    .map(([fx, y, rx, ry]) => {
      const x = w * fx;
      return touche(x - rx, y + 3, x + rx * 0.9, y + 1, ry * 1.1, 1.5) + touche(x - rx * 0.3, y + ry + 2, x + rx * 1.1, y + ry - 2, ry * 0.7, 1);
    })
    .join('');
  const nueesClair = nuees
    .map(([fx, y, rx, ry]) => {
      const x = w * fx;
      return touche(x - rx * 0.9, y, x + rx * 0.7, y - 2, ry * 0.8, -1) + touche(x - rx * 0.4, y - ry * 0.9, x + rx * 0.5, y - ry * 1.1, ry * 0.5, -0.5);
    })
    .join('');

  // La géante gazeuse, au loin : un disque à bandes (sans anneau : les anneaux sont aux planètes-repères), dans l'ombre en bas à droite.
  const [gx, gy, gr] = [w * 0.33, 38, 22];
  const bandesClaires = [
    `M${f(gx - gr)} ${f(gy - 13)}Q${f(gx)} ${f(gy - 17)} ${f(gx + gr)} ${f(gy - 11)}L${f(gx + gr)} ${f(gy - 7)}Q${f(gx)} ${f(gy - 13)} ${f(gx - gr)} ${f(gy - 9)}Z`,
    `M${f(gx - gr)} ${f(gy + 1)}Q${f(gx)} ${f(gy - 4)} ${f(gx + gr)} ${f(gy + 3)}L${f(gx + gr)} ${f(gy + 9)}Q${f(gx)} ${f(gy + 3)} ${f(gx - gr)} ${f(gy + 7)}Z`,
  ].join('');
  const bandesSombres = [
    `M${f(gx - gr)} ${f(gy - 6)}Q${f(gx)} ${f(gy - 10)} ${f(gx + gr)} ${f(gy - 4)}L${f(gx + gr)} ${f(gy - 1)}Q${f(gx)} ${f(gy - 6)} ${f(gx - gr)} ${f(gy - 3)}Z`,
    `M${f(gx - gr)} ${f(gy + 12)}Q${f(gx)} ${f(gy + 8)} ${f(gx + gr)} ${f(gy + 14)}L${f(gx + gr)} ${f(gy + 18)}Q${f(gx)} ${f(gy + 13)} ${f(gx - gr)} ${f(gy + 16)}Z`,
  ].join('');
  const teinteGeante = mix(R.u4, 30, mix(R.mur, 76, R.u2));

  // La comète : la tête près du soleil, la queue qui s'en éloigne (vers la droite), large et pâle au bout.
  const [kx, ky] = [w * 0.55, 26];
  // une gerbe de trois traînées qui s'évasent depuis la tête, et un cœur plus clair
  const queue = touche(kx, ky, kx + 124, ky - 26, 13, 3) + touche(kx, ky, kx + 112, ky - 4, 9, -2) + touche(kx + 2, ky, kx + 90, ky + 8, 6, -1);
  const coeurQueue = touche(kx, ky, kx + 74, ky - 10, 5, 0.5);

  // La galaxie, très loin : un disque incliné, un noyau, deux bras.
  const [vx, vy] = [w * 0.74, 44];

  // L'anneau : quatre bandes, une division sombre, et sa poussière d'astéroïdes (plus gros vers l'avant, à droite).
  const cailloux = { base: [] as string[], clair: [] as string[], ombre: [] as string[] };
  const poussiere: Pt[] = [];
  for (let i = 0; i < 14; i += 1) {
    const x = r.range(440, w + 20);
    const k = r.range(0.86, 1.01);
    const [ax, ay] = surAnneau(angleAnneau(x, k), k);
    const c = asteroide(ax, ay, r.range(2.4, 5.6), r);
    cailloux.base.push(c.base);
    cailloux.clair.push(c.clair);
    cailloux.ombre.push(c.ombre);
  }
  for (let i = 0; i < 46; i += 1) {
    const x = r.range(400, w + 20);
    const k = r.range(0.85, 1.01);
    poussiere.push(surAnneau(angleAnneau(x, k), k));
  }
  return (
    <>
      <linearGradient id={espace.id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={mix(R.cielZenith, 62, R.u2)} />
        <stop offset="0.55" stopColor={mix(R.u2, 78, R.cielHaut)} />
        <stop offset="1" stopColor={mix(R.u2, 80, R.u4)} />
      </linearGradient>
      <radialGradient id={nebuleuse.id} cx="50%" cy="50%" r="50%">
        <stop offset="0" stopColor={R.u4} stopOpacity={0.5} />
        <stop offset="1" stopColor={R.u4} stopOpacity={0} />
      </radialGradient>
      <rect x={0} y={0} width={w} height={H} fill={espace.url} />
      <Etoiles w={w} hauteur={H - 20} nombre={Math.round(80 * Math.max(1, w / 1000))} graine={13} />
      {/* la nébuleuse de la nuit : deux grandes lueurs froides (des lavis, comptés) */}
      <Nuit>
        <ellipse cx={w * 0.56} cy={80} rx={230} ry={70} fill={nebuleuse.url} />
        <ellipse cx={w * 0.84} cy={190} rx={170} ry={60} fill={nebuleuse.url} opacity={0.7} />
      </Nuit>
      <path d={nueesOmbre} fill={mix(R.u4, 16, R.u2)} />
      <path d={nueesClair} fill={mix(R.mur, 34, R.u2)} />
      {/* l'aube : le soleil bas à gauche (la lune de nuit) et son halo chaud */}
      <Astre cx={116} cy={62} r={21} halo={150} />
      {/* la géante gazeuse : ses bandes, puis l'ombre qui la ronge en bas à droite */}
      <clipPath id={geante.id}>
        <circle cx={gx} cy={gy} r={gr} />
      </clipPath>
      <circle cx={gx} cy={gy} r={gr} fill={teinteGeante} />
      <g clipPath={geante.url}>
        <path d={bandesClaires} fill={mix(R.lumiere, 34, teinteGeante)} />
        <path d={bandesSombres} fill={mix(R.u1, 24, teinteGeante)} />
        <circle cx={gx + 11} cy={gy + 9} r={gr} fill={mix(R.u1, 24, mix(R.u2, 30, teinteGeante))} />
      </g>
      <path d={`M${f(gx - gr + 3)} ${f(gy - 6)}A${gr - 2} ${gr - 2} 0 0 1 ${f(gx + 6)} ${f(gy - gr + 2.6)}`} fill="none" stroke={mix(R.lueur, 60, teinteGeante)} strokeWidth={2} strokeLinecap="round" />
      {/* la comète et sa queue */}
      <path d={queue} fill={mix(R.mur, 40, R.u2)} />
      <path d={coeurQueue} fill={mix(R.lueur, 50, R.mur)} />
      <circle cx={kx} cy={ky} r={7} fill={mix(R.lueur, 36, R.u2)} />
      <circle cx={kx} cy={ky} r={3.4} fill={R.lueur} stroke={mix(R.lumiere, 50, R.lueur)} strokeWidth={1} />
      <Fin>
        {/* la galaxie lointaine */}
        <g transform={`rotate(-14 ${f(vx)} ${f(vy)})`}>
          <ellipse cx={vx} cy={vy} rx={24} ry={6.4} fill={mix(R.u4, 22, R.u2)} />
          <path d={`M${f(vx - 22)} ${f(vy + 2)}Q${f(vx - 8)} ${f(vy - 8)} ${f(vx + 4)} ${f(vy - 2)}M${f(vx + 22)} ${f(vy - 2)}Q${f(vx + 8)} ${f(vy + 8)} ${f(vx - 4)} ${f(vy + 2)}`} fill="none" stroke={mix(R.mur, 46, R.u4)} strokeWidth={1.8} strokeLinecap="round" />
          <ellipse cx={vx} cy={vy} rx={4.6} ry={2.6} fill={R.lueur} />
        </g>
        <ellipse cx={cx + 40} cy={cy - 70} rx={600} ry={260} transform={`rotate(-8 ${cx + 40} ${cy - 70})`} fill="none" stroke={mix(R.u1, 30, R.u2)} strokeWidth={1.8} strokeDasharray="1.5 9" strokeLinecap="round" />
        <ellipse cx={cx + 30} cy={cy - 40} rx={470} ry={210} transform={`rotate(-8 ${cx + 30} ${cy - 40})`} fill="none" stroke={mix(R.u1, 24, R.u2)} strokeWidth={1.8} strokeDasharray="1.5 9" strokeLinecap="round" />
      </Fin>
      {/* deux lunes et un satellite : de petits corps éclairés par le même soleil (en haut à gauche) */}
      {[[w * 0.6, 150, 6.5], [w * 0.88, 178, 5]].map(([mx, my, mr]) => (
        <g key={mx}>
          <circle cx={mx} cy={my} r={mr} fill={mix(R.mur, 52, R.u1)} stroke={darken(R.u1, 40)} strokeWidth={0.8} />
          <path d={`M${f(mx + mr * 0.9)} ${f(my - mr * 0.3)}A${mr} ${mr} 0 0 1 ${f(mx - mr * 0.2)} ${f(my + mr * 0.98)}A${mr * 0.8} ${mr * 0.8} 0 0 0 ${f(mx + mr * 0.9)} ${f(my - mr * 0.3)}Z`} fill={darken(mix(R.mur, 52, R.u1), 26)} />
        </g>
      ))}
      <g transform={`translate(${f(w * 0.47)} 70) rotate(-14)`}>
        <rect x={-14} y={-2.6} width={28} height={5.2} rx={1.2} fill={R.metalClair} stroke={R.metal} strokeWidth={0.8} />
        <path d="M-12 -3V-11H-3V-3ZM12 -3V-11H3V-3Z" fill={R.u1} stroke={darken(R.u1, 36)} strokeWidth={0.8} />
        <path d="M-12 3V11H-3V3ZM12 3V11H3V3Z" fill={darken(R.u1, 18)} stroke={darken(R.u1, 36)} strokeWidth={0.8} />
      </g>
      {/* l'anneau de la planète : ses bandes (la plus dense au milieu), la division sombre, les astéroïdes qui y tournent */}
      <g transform={`rotate(${ANNEAU.rot} ${cx} ${cy})`}>
        <path d={bande(1, 0.984)} fillRule="evenodd" fill={mix(R.u4, 30, mix(R.mur, 46, R.u2))} />
        <path d={bande(0.976, 0.93)} fillRule="evenodd" fill={mix(R.lumiere, 42, mix(R.mur, 56, R.u2))} />
        <path d={bande(0.918, 0.89)} fillRule="evenodd" fill={mix(R.lumiere, 22, mix(R.u4, 22, mix(R.mur, 52, R.u2)))} />
        <path d={bande(0.884, 0.862)} fillRule="evenodd" fill={mix(R.u4, 34, mix(R.mur, 30, R.u2))} />
      </g>
      <path d={cailloux.base.join('')} fill={mix(R.u1, 30, R.roche)} />
      <path d={cailloux.clair.join('')} fill={mix(R.lueur, 50, R.rocheClair)} />
      <path d={cailloux.ombre.join('')} fill={mix(R.u1, 30, R.rocheOmbre)} />
      <Fin niveau={2}>
        <path d={points(poussiere)} fill="none" stroke={mix(R.u1, 36, R.roche)} strokeWidth={2} strokeLinecap="round" />
      </Fin>
      {/* l'aube : la lumière du soleil déborde derrière le limbe, le jour (la nuit, elle se réduit au croissant) */}
      <Jour>
        <circle cx={cx - 46} cy={cy - 70} r={R0 + 64} fill={g('halo')} opacity={0.4} />
      </Jour>
      {/* la grande planète : le disque dans l'ombre, puis trois valeurs de lumière qui viennent d'en haut à gauche */}
      <circle cx={cx} cy={cy} r={R0 + 6} fill={R.lueur} opacity={0.22} />
      <clipPath id={planete.id}>
        <circle cx={cx} cy={cy} r={R0} />
      </clipPath>
      <circle cx={cx} cy={cy} r={R0} fill={mix(R.mer4, 82, R.u1)} />
      <g clipPath={planete.url}>
        <circle cx={cx - 24} cy={cy - 22} r={R0} fill={R.mer3} />
        <circle cx={cx - 48} cy={cy - 42} r={R0 - 6} fill={R.mer2} />
        <circle cx={cx - 74} cy={cy - 64} r={R0 - 16} fill={mix(R.mer1, 60, R.mer2)} />
        <path d={continents[0]} fill={mix(R.vert, 78, R.mer2)} />
        <path d={continents[1]} fill={R.vertOmbre} />
        <path d={nuageOmbre} fill={mix(R.mer4, 40, R.mer3)} />
        <path d={nuages} fill={R.nuage} />
      </g>
      {/* le bord éclairé : un croissant de lumière sur l'atmosphère (plein jour : doux ; la nuit : le contre-jour) */}
      <Nuit>
        <path d={limbe(R0 + 1)} fill="none" stroke={mix(R.u4, 70, R.u2)} strokeWidth={9} strokeLinecap="round" />
      </Nuit>
      <path d={limbe(R0 + 1)} fill="none" stroke={mix(R.lueur, 86, R.u4)} strokeWidth={3.4} strokeLinecap="round" />
      <PaysagePeint nom="orbite" width={w} height={H} />
    </>
  );
}

/** Une planète-repère : une sphère et son anneau. À faire : pâle et éteinte. En cours : nette, anneau plein. Franchie : allumée, un étage de fusée largué à côté. */
function Repere({ x, y, s, statut, reduit }: RepereProps) {
  const lit = statut !== 'todo';
  return (
    <g transform={`translate(${f(x)} ${f(y)}) scale(${f(s)})`}>
      <EtudePeinte nom="lune-annelee" x={lit ? -26 : -18} y={lit ? -18 : -13} width={lit ? 52 : 36} height={lit ? 36 : 26} preserveAspectRatio="xMidYMid meet">
        <circle r={14} fill={R.pierre} />
        <ellipse rx={25} ry={5} transform="rotate(-22)" stroke={R.pierreClair} strokeWidth={2} fill="none" />
      </EtudePeinte>
      {statut === 'current' && <path d="M-20 9q11 1 33-14" fill="none" stroke={R.lumiere} strokeWidth={1} />}
      {statut === 'done' ? (
        <g transform="translate(30 19) rotate(32)">
          <path d="M-5.4 -10H5.4L6 8H-6Z" fill={R.mur} stroke={darken(R.mur, 44)} strokeWidth={0.9} strokeLinejoin="round" />
          <path d="M-5.4 -10H-1.6L-2 8H-6Z" fill={R.metalClair} />
          <path d="M-4.4 8H4.4L6.4 14H-6.4Z" fill={R.metal} />
          {reduit ? null : <path d="M-5.6 -2H5.8" stroke={R.u1} strokeWidth={2.4} />}
        </g>
      ) : null}
    </g>
  );
}

/** La station : la station PARTAGÉE avec le Hors-piste (module blanc, deux ailes de panneaux quadrillés, hublot allumé), l'anneau d'amarrage à l'accent cerné de clair et un fanion. Centrée sur l'origine. */
function Arrivee({ s, atteinte }: ArriveeProps) {
  return (
    <g transform={`translate(2 -6) scale(${f(1.3 * s)})`}>
      <Station />
      {atteinte && <Lueur r={8} cx={-22} cy={0} />}
    </g>
  );
}

/**
 * L'avant-plan : deux astéroïdes plus gros, sur l'anneau, en bas à droite (ils y tournent : jamais un rocher qui flotte seul), et quelques
 * étincelles. Le bord de la planète et son anneau font le premier plan.
 */
function AvantPlan({ w }: AvantPlanProps) {
  const r = hasard(9);
  const gros = [
    asteroide(...surAnneau(angleAnneau(w * 0.7, 0.95), 0.95), 8.6, r),
    asteroide(...surAnneau(angleAnneau(w * 0.95, 0.92), 0.92), 11.4, r),
  ];
  return (
    <>
      <path d={gros.map((c) => c.base).join('')} fill={mix(R.u1, 30, R.roche)} stroke={mix(R.u1, 30, R.rocheOmbre)} strokeWidth={0.9} strokeLinejoin="round" />
      <path d={gros.map((c) => c.clair).join('')} fill={mix(R.lueur, 50, R.rocheClair)} />
      <path d={gros.map((c) => c.ombre).join('')} fill={mix(R.u1, 30, R.rocheOmbre)} />
      <Fin niveau={2}>
        <path d={`${etincelle(w * 0.3, 40, 5)}${etincelle(w * 0.66, 120, 4)}${etincelle(w * 0.9, 48, 5.4)}${etincelle(w * 0.2, 150, 3.4)}`} fill={R.lueur} />
      </Fin>
    </>
  );
}

/** La fusée, qui regarde vers l'arrivée : corps blanc en trois valeurs, nez et ailerons à l'accent cernés d'ombre, hublot, flamme. Centrée sur l'origine. */
function Pion({ s }: PionProps) {
  const cont = (c: string) => darken(c, 46);
  return (
    <g transform={`scale(${f(s * 1.05)})`}>
      <EtudePeinte nom="fusee" x={-45} y={-17} width={78} height={34} preserveAspectRatio="xMidYMax meet">
        {/* la flamme, derrière */}
        <path d="M-22 -4Q-38 -6 -46 0Q-38 6 -22 4Z" fill={R.rougeClair} />
        <path d="M-22 -2.6Q-33 -3 -38 0Q-33 3 -22 2.6Z" fill={R.lumiere} />
        <path d="M-22 -1.2Q-28 -1.4 -31 0Q-28 1.4 -22 1.2Z" fill={R.lueur} />
        {/* les ailerons, à l'accent */}
        <path d="M-14 -6L-24 -17L-9 -6Z" fill={R.accOmbre} stroke={cont(R.acc)} strokeWidth={0.9} strokeLinejoin="round" />
        <path d="M-14 6L-24 17L-9 6Z" fill={R.acc} stroke={cont(R.acc)} strokeWidth={0.9} strokeLinejoin="round" />
        <path d="M-24 -4H-19L-17 4H-24Q-27 4 -27 0Q-27 -4 -24 -4Z" fill={R.metal} />
        {/* le corps */}
        <path d="M-20 -7H8Q22 -7 28 0Q22 7 8 7H-20Q-23 7 -23 4V-4Q-23 -7 -20 -7Z" fill={R.mur} stroke={cont(R.mur)} strokeWidth={1} strokeLinejoin="round" />
        <path d="M-20 -7H8Q16 -7 22 -4L-14 -3H-23V-4Q-23 -7 -20 -7Z" fill={lighten(R.mur, 30)} />
        <path d="M-22 4H10Q18 4 24 3Q20 7 8 7H-20Q-23 7 -23 4Z" fill={R.murOmbre} />
        <path d="M-10 -7V7M-4 -7V7" stroke={darken(R.mur, 22)} strokeWidth={1} fill="none" />
        {/* le nez, à l'accent, avec sa lumière */}
        <path d="M12 -6.8Q22 -6.4 28 0Q22 6.4 12 6.8Z" fill={R.acc} stroke={cont(R.acc)} strokeWidth={0.9} strokeLinejoin="round" />
        <path d="M12 -6.8Q20 -6.4 24 -3L12 -3Z" fill={R.accClair} />
        {/* le hublot */}
        <circle cx={1} cy={0} r={4.2} fill={R.metal} />
        <circle cx={1} cy={0} r={2.9} fill={mix(R.cielHaut, 66, R.mur)} />
        <path d="M-0.4 -1.6Q0.6 -2.4 1.8 -1.6" stroke={R.mur} strokeWidth={0.9} strokeLinecap="round" fill="none" />
      </EtudePeinte>
      <path d="M15 -3.6q2 3.6 0 7.2" fill="none" stroke={R.acc} strokeWidth={1.6} strokeLinecap="round" />
    </g>
  );
}

export const orbite: UniversArt = {
  ligne,
  degrades: ['halo', 'lueur'],
  Fond,
  Repere,
  Arrivee,
  AvantPlan,
  Pion,
  echelle: (d) => 0.6 + 0.56 * d,
  echellePion: (d) => 0.84 + 0.26 * d,
  compactRepere: 0.84,
  compactPion: 1.05,
  devantRoute: 0.5,
  levee: 0,
  anneau: { rx: 0, ry: 0, dy: 0, rond: 30 },
  foyer: { dy: 0, r: 40 },
  largeurRoute: 5,
  ecart: 62,
  amarre: [-84, 4],
  inclinaison: 0.9,
  horizon: 0,
};
