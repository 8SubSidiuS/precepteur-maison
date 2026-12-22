/**
 * La scène de maths : l'île du géomètre. Des terrasses en arêtes nettes (trois faces par bloc : dessus, avant, côté sombre, et
 * l'ombre que chaque étage jette sur le suivant), une pyramide à fanion, un gnomon (obélisque) dont l'ombre tombe en trois
 * valeurs sur un cadran de pierre, un compas planté dans le sable avec son cercle tracé, des solides taillés au premier plan, un
 * voilier dont la voile est une équerre.
 *
 * Tout est en lignes droites : c'est la différence de caractère avec les autres îles (rondes, tracées à main levée). La couleur de
 * la matière (`--il-mat`, le rouge brique des maths) teinte la pierre.
 */

import { bloc, fenetres, Fin, Frange, hasard, mix, Nuit, polygone, type Pt, R, rugueux } from '../../atelier';
import { type SceneProps } from './geometrie';

const sable = mix(R.lueur, 30, R.terre);
const sableOmbre = mix(R.rocheOmbre, 28, sable);
/** La brique des maths : la pierre de la matière, tirée vers le rouge profond pour garder du caractère. */
const face = {
  avant: mix(R.rougeOmbre, 20, R.pierre),
  droite: mix(R.rougeOmbre, 52, R.pierreOmbre),
  dessus: mix(R.lueur, 28, R.pierreClair),
  joint: mix(R.rougeOmbre, 34, R.pierreOmbre),
  ombreSur: mix(R.rougeOmbre, 60, R.pierreOmbre),
};
const marbre = mix(R.mat, 12, R.mur);

/** Le voilier du géomètre : une coque, un mât, une voile qui est une équerre (un triangle rectangle évidé). Autour de (0, 0) = flottaison. */
function VoilierEquerre({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={-2} cy={10} rx={22} ry={3.6} fill={mix(R.mer4, 40, R.mer2)} />
      <path d="M-22 -2Q-20 6 -8 7H16Q26 5 30 -6L22 -4Q12 -3 -4 -3Z" fill={R.rougeOmbre} />
      <path d="M-21 -2L30 -6L29 -3L-20 0Z" fill={R.mur} />
      <path d="M0 -3V-50" stroke={R.metal} strokeWidth={1.4} strokeLinecap="round" fill="none" />
      {/* l'équerre : un triangle rectangle, évidé par un triangle plus petit, avec son repère d'angle droit */}
      <path d="M1.4 -6V-47L30 -6ZM5.6 -10.4H21V-32Z" fill={R.mat} fillRule="evenodd" stroke={mix(R.metal, 50, R.mat)} strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M1.4 -6V-47L5.6 -40V-10.4Z" fill={mix(R.lueur, 32, R.mat)} />
      <path d="M5.6 -15.4H10.6V-10.4" fill="none" stroke={R.lumiere} strokeWidth={1.2} strokeLinejoin="round" />
      <Fin>
        <path d="M10 -7.4v2M14 -7.4v2M18 -7.4v2M22 -7.4v2" stroke={mix(R.lueur, 55, R.mat)} strokeWidth={0.9} strokeLinecap="round" />
      </Fin>
      <path d="M-1.4 -50L-8 -53L-1.4 -56Z" fill={R.lumiere} stroke={R.metal} strokeWidth={0.8} strokeLinejoin="round" />
    </g>
  );
}

/** Un étage : trois faces, l'ombre qu'il reçoit de l'étage du dessus, des joints de pierre. */
function Etage({ x, y, w, h, dx, dy, clair = 0, ombre }: { x: number; y: number; w: number; h: number; dx: number; dy: number; clair?: number; ombre?: string }) {
  const b = bloc(x, y, w, h, dx, dy);
  const lumiere = (c: string) => mix(R.lueur, clair, c);
  const joints = `M${x} ${y - h / 2}H${x + w}M${x + w / 4} ${y}V${y - h / 2}M${x + w / 2} ${y - h / 2}V${y - h}M${x + (3 * w) / 4} ${y}V${y - h / 2}`;
  return (
    <g>
      <path d={b.avant} fill={lumiere(face.avant)} />
      <path d={b.droite} fill={face.droite} />
      <path d={b.dessus} fill={lumiere(face.dessus)} />
      {ombre ? <path d={ombre} fill={face.ombreSur} /> : null}
      <Fin niveau={2}>
        <path d={joints} stroke={face.joint} strokeWidth={0.9} fill="none" />
      </Fin>
    </g>
  );
}

/** Les terrasses : trois étages empilés, une pyramide au sommet, une porte à chaque étage ; la nuit, les portes sont allumées. */
function Terrasses() {
  return (
    <g>
      {/* le socle : la roche sous la première terrasse */}
      <path d={polygone([[300, 160], [326, 152], [500, 152], [526, 160], [540, 174], [300, 174]])} fill={mix(R.pierreOmbre, 70, sable)} />
      {/* première terrasse, deuxième, troisième : chacune jette son ombre à droite sur la précédente */}
      <Etage x={308} y={152} w={164} h={32} dx={24} dy={12} ombre={polygone([[440, 114], [462, 103], [484, 103], [466, 114]])} />
      <Etage x={336} y={114} w={104} h={30} dx={20} dy={10} clair={4} ombre={polygone([[414, 78], [430, 70], [450, 70], [436, 78]])} />
      <Etage x={362} y={78} w={52} h={26} dx={16} dy={8} clair={8} />
      {/* la pyramide : une face éclairée, une face dans l'ombre */}
      <path d={polygone([[370, 52], [400, 52], [392, 22]])} fill={mix(R.lueur, 22, marbre)} />
      <path d={polygone([[400, 52], [408, 44], [392, 22]])} fill={mix(R.murOmbre, 55, marbre)} />
      <g data-role="fanion">
        <path d="M392 22V8" stroke={R.metal} strokeWidth={1.4} strokeLinecap="round" fill="none" />
        <path d="M392 8L406 12.4L392 17Z" fill={R.acc} stroke={R.accOmbre} strokeWidth={0.8} strokeLinejoin="round" />
      </g>
      {/* l'escalier de la première terrasse : des marches qui montent vers la droite, chacune éclairée dessus, sombre dessous */}
      <path d={polygone([[322, 152], [322, 145], [330, 145], [330, 138], [338, 138], [338, 131], [346, 131], [346, 124], [352, 124], [352, 152]])} fill={mix(R.lueur, 26, face.dessus)} stroke={face.joint} strokeWidth={0.9} strokeLinejoin="round" />
      <path d="M322 145H352M330 138H352M338 131H352M346 124H352" stroke={face.joint} strokeWidth={1.2} fill="none" />
      <path d={polygone([[322, 152], [352, 152], [352, 148], [322, 148]])} fill={face.droite} />
      {/* les portes : un arc sombre à chaque étage */}
      <path d="M386 152V138Q386 131 393 131Q400 131 400 138V152Z" fill={R.rocheOmbre} />
      <path d="M382 114V102Q382 96 388 96Q394 96 394 102V114Z" fill={R.rocheOmbre} />
      <Nuit>
        <path d="M387.6 152V138.4Q387.6 132.8 393 132.8Q398.4 132.8 398.4 138.4V152Z" fill={R.lumiere} />
        <path d="M383.6 114V102.4Q383.6 97.8 388 97.8Q392.4 97.8 392.4 102.4V114Z" fill={R.lumiere} />
        <path d={fenetres([[326, 134, 5, 9], [346, 134, 5, 9], [356, 98, 5, 8], [420, 98, 5, 8], [440, 134, 5, 9], [458, 134, 5, 9]])} fill={R.lumiere} />
      </Nuit>
    </g>
  );
}

/** Des cônes de buis taillés sur les terrasses : deux triangles (lumière, ombre). */
function Buis() {
  const cones: ReadonlyArray<readonly [number, number, number]> = [[320, 118, 1.2], [350, 118, 0.9], [476, 112, 1.2], [348, 84, 0.8], [430, 84, 0.9]];
  return (
    <g>
      {cones.map(([x, y, s], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
          <path d="M-5 0L0 -17L0 0Z" fill={mix(R.lueur, 14, R.vert)} />
          <path d="M5 0L0 -17L0 0Z" fill={mix('black', 24, R.vert)} />
        </g>
      ))}
    </g>
  );
}

/** Le gnomon et son cadran : un obélisque de pierre (deux faces, pointe dorée), son ombre en trois valeurs sur un cadran. */
function Gnomon() {
  const trait = mix(R.rougeOmbre, 55, R.pierreOmbre);
  return (
    <g>
      {/* le cadran : une dalle ovale, les heures en rayons */}
      <ellipse cx={338} cy={177} rx={48} ry={9.6} fill={mix(R.pierreOmbre, 40, sable)} />
      <ellipse cx={338} cy={175.4} rx={46} ry={8.6} fill={mix(R.pierreClair, 40, sable)} />
      <Fin>
        <path d="M296 166L312 184M296 166L332 185M296 166L354 184M296 166L376 180M296 166L382 173" stroke={mix(R.pierreOmbre, 55, sable)} strokeWidth={0.9} fill="none" />
        <ellipse cx={338} cy={175.4} rx={31} ry={6} fill="none" stroke={mix(R.pierreOmbre, 50, sable)} strokeWidth={0.9} />
      </Fin>
      {/* l'ombre : pénombre, ombre, cœur de l'ombre */}
      <path d={polygone([[291, 166], [302, 166], [372, 179], [369, 184]])} fill={mix(R.pierreOmbre, 42, sable)} />
      <path d={polygone([[291, 166], [301, 166], [358, 177], [357, 181]])} fill={mix(R.pierreOmbre, 68, sable)} />
      <path d={polygone([[292, 166], [300, 166], [340, 173.6], [339, 175.8]])} fill={mix(R.roche, 80, R.pierreOmbre)} />
      {/* l'obélisque : socle, deux faces, pointe dorée */}
      <path d={polygone([[285, 168], [303, 168], [301, 164], [287, 164]])} fill={mix(R.pierreOmbre, 70, face.droite)} stroke={trait} strokeWidth={0.8} strokeLinejoin="round" />
      <path d={polygone([[289, 164], [294, 164], [294, 90], [291.4, 90]])} fill={mix(R.lueur, 16, face.avant)} />
      <path d={polygone([[294, 164], [299, 164], [296.6, 90], [294, 90]])} fill={face.droite} />
      <path d={polygone([[289, 164], [299, 164], [296.6, 90], [291.4, 90]])} fill="none" stroke={trait} strokeWidth={0.8} strokeLinejoin="round" />
      <path d={polygone([[291.4, 90], [294, 90], [294, 78]])} fill={mix(R.lueur, 50, R.lumiere)} />
      <path d={polygone([[294, 90], [296.6, 90], [294, 78]])} fill={R.lumiere} />
    </g>
  );
}

/** Le compas planté dans le sable : une charnière, deux branches (une pointe sèche, une mine), le cercle qu'il a tracé. */
function Compas() {
  return (
    <g>
      <ellipse cx={508} cy={186} rx={40} ry={7.6} fill="none" stroke={mix(R.pierreOmbre, 55, sable)} strokeWidth={1.2} strokeDasharray="5 3.4" strokeLinecap="round" />
      <path d="M492 184Q508 188 524 183" stroke={mix(R.pierreOmbre, 40, sable)} strokeWidth={4} strokeLinecap="round" fill="none" />
      <path d="M508 122L494.4 184" stroke={R.metalClair} strokeWidth={3.8} strokeLinecap="round" fill="none" />
      <path d="M508 122L522.4 181" stroke={R.metal} strokeWidth={3.8} strokeLinecap="round" fill="none" />
      <path d="M495.2 177L494 184.4M521 175L522.6 181.6" stroke={R.rocheOmbre} strokeWidth={2.2} strokeLinecap="round" fill="none" />
      <path d="M521.4 177.4L522.6 181.6" stroke={R.mat} strokeWidth={3.2} strokeLinecap="round" fill="none" />
      <path d="M508 110V121" stroke={R.metal} strokeWidth={3.2} strokeLinecap="round" fill="none" />
      <circle cx={508} cy={109} r={3.8} fill={R.mat} stroke={R.rocheOmbre} strokeWidth={0.8} />
      <circle cx={508} cy={122} r={4.2} fill={R.metalClair} stroke={R.metal} strokeWidth={0.9} />
    </g>
  );
}

/** Des solides taillés au premier plan : un octaèdre (huit faces, quatre visibles) et un cube posé, en pierre de la matière. */
function Solides() {
  return (
    <g>
      <g transform="translate(272 193)">
        <path d="M-12 0L0 -28L12 0L0 7Z" fill={face.avant} />
        <path d="M-12 0L0 -28L0 7Z" fill={mix(R.lueur, 18, face.dessus)} />
        <path d="M12 0L0 -28L0 7Z" fill={face.droite} />
        <path d="M-12 0L12 0M0 -28L0 7" stroke={face.joint} strokeWidth={0.8} fill="none" />
      </g>
      <g transform="translate(442 196)">
        <path d={polygone([[-14, 0], [-14, -14], [0, -20], [14, -14], [14, 0], [0, 6]])} fill={face.avant} />
        <path d={polygone([[-14, -14], [0, -20], [14, -14], [0, -8]])} fill={face.dessus} />
        <path d={polygone([[0, -8], [14, -14], [14, 0], [0, 6]])} fill={face.droite} />
      </g>
      <Fin niveau={2}>
        <path d="M352 193h6M402 195h5M466 193h6" stroke={mix(R.pierreClair, 60, sable)} strokeWidth={2.2} strokeLinecap="round" fill="none" />
      </Fin>
    </g>
  );
}

/** La plage de sable : deux nappes, une claire, une plus sombre qui cadre le bas. */
function Plage() {
  const r = hasard(14);
  const sol: readonly Pt[] = [[252, 206], [262, 186], [276, 172], [292, 165], [330, 159], [400, 157], [470, 155], [540, 153], [540, 210], [252, 210]];
  return (
    <g>
      <path d={rugueux(sol, 1.1, r, { sub: 3 })} fill={sable} />
      <path d={rugueux([[262, 204], [276, 194], [300, 191], [380, 185], [470, 187], [540, 183], [540, 210], [262, 210]], 1.1, r, { sub: 3 })} fill={sableOmbre} />
      <Frange x1={254} x2={296} y={183} amp={3} graine={4} />
    </g>
  );
}

export function SceneMaths({ fait }: SceneProps) {
  void fait;
  return (
    <g data-matiere="maths">
      <VoilierEquerre x={176} y={124} />
      <Terrasses />
      <Buis />
      <Plage />
      <Gnomon />
      <Compas />
      <Solides />
    </g>
  );
}
