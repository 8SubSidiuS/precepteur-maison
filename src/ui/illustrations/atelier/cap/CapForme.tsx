/**
 * Cap, allure Navigateur : la FORME de l'étalon (un `<g>`, à poser dans un `<svg viewBox="0 0 120 120">`).
 *
 * Peint en aplats opaques : une base de pelage NATUREL (brun doré de loutre), un bloc d'ombre chaude en bas à droite, un bloc de
 * lumière en haut à gauche, des touches de poil groupées, un contour de la teinte d'ombre (jamais brun épais, jamais noir), yeux
 * et nez à l'encre fixe. L'écharpe est à l'ACCENT de l'enfant ; le galet est gris. Aucun filtre, aucun dégradé, aucun lavis :
 * 0 `opacity` (l'ombre au sol est la seule teinte translucide : une petite ellipse).
 *
 * Les parties animables portent `data-part` avec les noms du Navigateur actuel (`ANCRES`) ; `Part` est un point d'accroche : par
 * défaut un simple `<g data-part>` (image fixe) ; `src/ui/mascotte/` passe son `Part` à valeurs animées. Humeurs de l'étalon :
 * `calme` et `joie` ; les cinq autres se déduisent de ces briques (yeux, sourcils, bouche, bras).
 */

import { useId, type ReactNode } from 'react';
import { Fin } from '../Decor';
import { eparpille, f, hasard, lisse, pointsEllipse, rugueux, touche, type Pt } from '../geometrie';
import { mix, R } from '../palette';
import { ANCRES, CAP, CAP_PTS, type PartieCap } from './geometrie';
import { EcharpeCou, FrontDegrade } from './pieces';
import { SPOTS, spotTransform } from './repere';

export type HumeurEtalon = 'calme' | 'joie';

/** Un point d'accroche d'animation : reçoit le nom de la partie, rend ses enfants dans le bon groupe. */
export type PartCap = (props: { name: PartieCap; at: readonly [number, number]; children: ReactNode }) => ReactNode;

const PartFixe: PartCap = ({ name, children }) => <g data-part={name}>{children}</g>;

export interface CapFormeProps {
  mood?: HumeurEtalon;
  /** La couleur de l'écharpe (par défaut l'accent de l'enfant) ; `null` : pas d'écharpe (Hublot). */
  echarpe?: string | null;
  Part?: PartCap;
  /** Identifiant des clips (unique dans le `<svg>` qui contient Cap). */
  idClip?: string;
}

const ellipse = (e: readonly number[], rot = 0) => ({ cx: e[0], cy: e[1], rx: e[2], ry: e[3], transform: rot ? `rotate(${rot} ${e[0]} ${e[1]})` : undefined });

export function CapForme({ mood = 'calme', echarpe = R.acc, Part = PartFixe, idClip: idDonne }: CapFormeProps) {
  const brut = useId();
  const idClip = idDonne ?? `cap${brut.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const joie = mood === 'joie';
  const r = hasard(joie ? 31 : 17);
  const P = (nom: PartieCap, children: ReactNode) => (
    <Part name={nom} at={ANCRES[nom]}>
      {children}
    </Part>
  );

  // nuances OPAQUES du pelage (jamais d'`opacity`)
  const base = R.pelage;
  const contour = mix(R.pelageCreux, 55, base);
  const miOmbre = mix(R.pelageOmbre, 40, base);
  const ombre = mix(R.pelageOmbre, 88, base);
  const lumiere = mix(R.pelageClair, 50, base);
  const ventre = mix(R.pelageVisage, 92, base);
  const tracePoil = mix(R.pelageCreux, 34, ombre);
  const traceClair = mix(R.pelageClair, 60, base);
  const edge = { stroke: contour, strokeWidth: 0.95, strokeLinejoin: 'round' } as const;
  const bords = (couleur: string, w = 0.9) => ({ stroke: couleur, strokeWidth: w, strokeLinejoin: 'round' }) as const;

  // les touches de poil, regroupées : un tracé par teinte
  const touchesCorps = { ombre: [] as string[], clair: [] as string[], ventre: [] as string[] };
  for (const [x, y] of eparpille(CAP_PTS.corps, 70, r, 1)) {
    const d = touche(x - 2.2, y - 1.6, x + 2.2, y + 2.6, 1, 0.5);
    if (x > 66) touchesCorps.ombre.push(d);
    else if (x < 52) touchesCorps.clair.push(d);
    else touchesCorps.ventre.push(d);
  }
  const touchesQueue = eparpille(CAP_PTS.queue, 14, r, 1).map(([x, y]) => touche(x - 3, y + 1, x + 3, y - 0.7, 1.1, 0.4));
  const touchesTete = eparpille(CAP_PTS.tete, 40, r, 2)
    .filter(([x, y]) => y < 33 && y > 19 && Math.abs(x - 60) < 23)
    .map(([x, y]) => touche(x - 2, y + 1.2, x + 2.2, y - 1.2, 0.9, 0.3));

  const rugu = (pts: readonly Pt[], amp = 0.7, sub = 2) => rugueux(pts, amp, r, { sub });
  const patte = (e: readonly number[]) => (
    <g>
      <ellipse {...ellipse(e)} fill={base} {...edge} />
      <path d={`M${f(e[0] - 1.6)} ${f(e[1] - e[3] + 0.7)}v1.8M${f(e[0] + 1.4)} ${f(e[1] - e[3] + 0.5)}v2`} fill="none" stroke={contour} strokeWidth={0.8} strokeLinecap="round" />
    </g>
  );
  const epaule = (e: readonly number[], rot: number) => (
    <g>
      <ellipse {...ellipse(e, rot)} fill={base} {...bords(mix(R.pelageCreux, 42, base))} />
    </g>
  );
  const bras = (d: string, w = 7.6) => (
    <g fill="none" strokeLinecap="round">
      <path d={d} stroke={contour} strokeWidth={w + 1.8} />
      <path d={d} stroke={base} strokeWidth={w} />
      <path d={d} stroke={lumiere} strokeWidth={2.4} transform="translate(-1.4 -0.2)" />
    </g>
  );
  const galet = (e: readonly number[]) => (
    <g>
      <ellipse cx={e[0] + 0.6} cy={e[1] + e[3] * 0.75} rx={e[2] * 0.95} ry={e[3] * 0.5} fill={mix(R.pelageCreux, 36, R.pelageOmbre)} />
      <ellipse cx={e[0]} cy={e[1]} rx={e[2]} ry={e[3]} fill={R.galet} stroke={R.galetOmbre} strokeWidth={0.9} />
      <path d={lisse(pointsEllipse(e[0] + e[2] * 0.22, e[1] + e[3] * 0.26, e[2] * 0.78, e[3] * 0.7, 8), true)} fill={mix(R.galetOmbre, 50, R.galet)} />
      <ellipse cx={e[0] - e[2] * 0.3} cy={e[1] - e[3] * 0.36} rx={e[2] * 0.46} ry={e[3] * 0.26} fill={R.galetClair} />
    </g>
  );
  const oeil = (e: readonly number[]) => (
    <g>
      <ellipse {...ellipse(e)} fill={R.capEncre} />
      {/* un seul reflet franc : jamais l'œil brillant à double reflet d'une mascotte manga */}
      <circle cx={e[0] + 1.1} cy={e[1] - 1.1} r={1.15} fill="white" />
    </g>
  );

  return (
    <g>
      <clipPath id={`${idClip}-corps`}>
        <path d={CAP.corps} />
      </clipPath>
      <clipPath id={`${idClip}-tete`}>
        <path d={CAP.tete} />
      </clipPath>
      <FrontDegrade id={`${idClip}-front`} />
      <ellipse cx={CAP.ombreSol[0]} cy={CAP.ombreSol[1]} rx={CAP.ombreSol[2]} ry={CAP.ombreSol[3]} fill={R.solOmbre} />
      {P(
        'corps',
        P(
          'respiration',
          <>
            {P(
              'tail',
              <>
                <path d={CAP.queue} fill={ombre} {...edge} />
                <path d={rugu([[80, 98], [91, 97], [103, 93.5], [111, 86.5], [115.5, 79.5], [118, 83], [111, 90], [100, 96], [88, 100]], 0.5)} fill={base} />
                <Fin>
                  <path d={touchesQueue.join('')} fill={traceClair} />
                </Fin>
              </>,
            )}
            {/* le corps : base, deux blocs d'ombre, un bloc de lumière, le ventre clair, l'ombre du menton */}
            <path d={CAP.corps} fill={base} {...edge} />
            <g clipPath={`url(#${idClip}-corps)`}>
              <path d={rugu([[60, 52], [100, 52], [100, 118], [38, 118], [48, 108], [58, 103], [64, 94], [65, 82], [63, 68]], 1, 3)} fill={miOmbre} />
              <path d={rugu([[73, 52], [100, 52], [100, 118], [46, 118], [58, 111], [70, 105], [77, 96], [79, 83], [76, 68]], 0.9, 3)} fill={ombre} />
              <path d={rugu([[28, 52], [52, 52], [49, 64], [45, 78], [44, 92], [47, 103], [42, 118], [28, 118]], 0.9, 3)} fill={lumiere} />
              <path d={rugu(CAP_PTS.ventre, 0.9, 2)} fill={ventre} />
              <Fin niveau={2}>
                <path d={touchesCorps.ventre.join('')} fill={mix(R.pelageOmbre, 28, ventre)} />
              </Fin>
              <Fin>
                <path d={touchesCorps.ombre.join('')} fill={tracePoil} />
                <path d={touchesCorps.clair.join('')} fill={traceClair} />
              </Fin>
              <path d={lisse([[44, 59], [52, 66], [60, 68], [68, 66], [76, 59], [78, 52], [42, 52]], true)} fill={mix(R.pelageCreux, 38, base)} />
            </g>
            {/* pattes arrière */}
            {[CAP.piedG, CAP.piedD].map((e, k) => (
              <g key={k}>
                <ellipse {...ellipse(e, e[4])} fill={ombre} {...edge} />
                <path d={`M${f(e[0] + (k ? 6.6 : -6.6))} ${f(e[1] - 3.2)}l${f((k ? 2.2 : -2.2))} 5.6M${f(e[0] + (k ? 8.8 : -8.8))} ${f(e[1] - 2.4)}l${f(k ? 1.8 : -1.8)} 4.8`} fill="none" stroke={contour} strokeWidth={0.9} strokeLinecap="round" />
              </g>
            ))}
            {/* bras, pattes avant, galet */}
            {joie ? (
              <>
                {P('brasG', <>{epaule(CAP.epauleG, 8)}{bras(CAP.brasG)}</>)}
                {P('galet', galet(CAP.galetJoie))}
                {patte(CAP.patteG)}
                {P(
                  'brasD',
                  <>
                    {epaule(CAP.epauleD, -8)}
                    {bras(CAP.brasDSalut)}
                    <ellipse {...ellipse(CAP.patteSalut)} fill={base} {...edge} />
                    <path d="M88.6 33.2v2.6M91.4 32.2v2.8M94.2 33.2v2.6" fill="none" stroke={contour} strokeWidth={0.9} strokeLinecap="round" />
                  </>,
                )}
              </>
            ) : (
              <>
                {P('galet', galet(CAP.galetCalme))}
                {P('brasG', <>{epaule(CAP.epauleG, 8)}{bras(CAP.brasG)}{patte(CAP.patteG)}</>)}
                {P('brasD', <>{epaule(CAP.epauleD, -8)}{bras(CAP.brasD)}{patte(CAP.patteD)}</>)}
              </>
            )}
            {/* l'écharpe, par-dessus les épaules : bande tricotée, nœud, un bout qui pend */}
            {echarpe ? (
              <g transform={spotTransform(SPOTS.navigateur.sit.neck)}>
                <EcharpeCou couleur={echarpe} />
              </g>
            ) : null}
            {/* la tête */}
            {P(
              'tete',
              <>
                {P('oreilleG', <Oreille e={CAP.oreilleG} base={base} contour={contour} />)}
                {P('oreilleD', <Oreille e={CAP.oreilleD} base={base} contour={contour} />)}
                <path d={CAP.tete} fill={`url(#${idClip}-front)`} {...edge} />
                <g clipPath={`url(#${idClip}-tete)`}>
                  <path d={rugu([[26, 44], [38, 43], [38, 48], [36, 54], [32, 62], [26, 62]], 0.6, 2)} fill={mix(R.pelageClair, 35, R.pelageVisage)} />
                  <path d={rugu([[86, 44], [96, 42], [96, 62], [66, 62], [78, 54], [84, 49]], 0.7, 2)} fill={mix(R.pelageOmbre, 34, R.pelageVisage)} />
                  <Fin>
                    <path d={touchesTete.join('')} fill={mix(R.pelageClair, 60, base)} />
                  </Fin>
                </g>
                <path d={CAP.museau} fill={R.pelageMuseau} stroke={mix(R.pelageOmbre, 45, R.pelageMuseau)} strokeWidth={0.7} />
                <path d={rugu([[48, 47], [53, 51.6], [60, 53], [67, 51.6], [72, 47], [68, 49.6], [60, 51], [52, 49.6]], 0.3, 1)} fill={mix(R.pelageVisage, 80, R.pelageMuseau)} />
                <Fin>
                  <path d={CAP.pores.map(([x, y]) => `M${x} ${y}h.01`).join('')} fill="none" stroke={mix(R.capEncre, 40, R.pelageMuseau)} strokeWidth={0.9} strokeLinecap="round" />
                  <path d={[...CAP.vibrissesG, ...CAP.vibrissesD].join('')} fill="none" stroke={R.vibrisse} strokeWidth={0.8} strokeLinecap="round" />
                </Fin>
                <path d={CAP.nez} fill={R.capEncre} />
                <ellipse cx={57.6} cy={36.5} rx={2.4} ry={1.1} fill={mix('white', 50, R.capEncre)} />
                <path d={CAP.philtrum} fill="none" stroke={R.capEncre} strokeWidth={1.3} strokeLinecap="round" />
                {P(
                  'bouche',
                  joie ? (
                    <>
                      <path d={CAP.boucheOuverte} fill={R.capEncre} />
                      <path d={CAP.langue} fill={R.langue} />
                    </>
                  ) : (
                    <path d={CAP.sourire} fill="none" stroke={R.capEncre} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
                  ),
                )}
                {P(
                  'yeux',
                  P(
                    'paupieres',
                    <>
                      {oeil(CAP.oeilG)}
                      <path d={CAP.paupiereG} fill="none" stroke={R.capEncre} strokeWidth={1.1} strokeLinecap="round" />
                      {joie ? (
                        <path d={CAP.clin} fill="none" stroke={R.capEncre} strokeWidth={1.9} strokeLinecap="round" />
                      ) : (
                        <>
                          {oeil(CAP.oeilD)}
                          <path d={CAP.paupiereD} fill="none" stroke={R.capEncre} strokeWidth={1.1} strokeLinecap="round" />
                        </>
                      )}
                    </>,
                  ),
                )}
                <path d={joie ? CAP.sourcilsJoie : CAP.sourcilG + CAP.sourcilD} fill="none" stroke={mix(R.pelageOmbre, 90, R.pelageVisage)} strokeWidth={1.5} strokeLinecap="round" />
              </>,
            )}
          </>,
        ),
      )}
    </g>
  );
}

function Oreille({ e, base, contour }: { e: readonly number[]; base: string; contour: string }) {
  return (
    <g>
      <circle cx={e[0]} cy={e[1]} r={e[2]} fill={base} stroke={contour} strokeWidth={0.9} />
      <circle cx={e[0]} cy={e[1] + 0.3} r={e[2] * 0.5} fill={R.pelageVisage} />
    </g>
  );
}
