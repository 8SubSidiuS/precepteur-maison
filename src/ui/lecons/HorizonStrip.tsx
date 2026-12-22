'use client';

/**
 * Le radar d'horizon, vu d'un coup d'œil : aujourd'hui à gauche, deux semaines à droite.
 * C'est une petite vue de mer, peinte comme les routes (bandeau, trois plans) : le soleil se lève à gauche (la lune, le soir), la ligne
 * d'horizon porte une règle des jours, chaque contrôle est une île qui porte sa propre marque (une feuille de contrôle aux couleurs de sa
 * matière, plantée sur un mât : ni fanion ni drapeau, qui disent ailleurs « fait » ou « arrivée », K5), et ses étapes (J-3, J-2, J-1) sont
 * des bouées posées sur la ligne : creuses à faire, pleines et cochées une fois franchies, cerclées de pointillés quand c'est le moment.
 * Une bouée n'en cache jamais une autre (B-12, K10) : deux étapes trop proches sur la règle (le même jour pour deux contrôles) se posent sur
 * deux rangées ; toutes les bouées sont dessinées APRÈS toutes les îles (aucune étape sous l'île d'un autre contrôle) ; une étape déjà faite
 * qui tombe au-delà de la règle se pose au bout de la règle (autant de coches que d'étapes faites).
 * Un contrôle plus lointain que la règle (au-delà de deux semaines) n'est pas
 * collé au bord comme s'il tombait dans 14 jours : son île se tient posée AU-DELÀ du bord, coupée par le cadre, et un mot dit « dans N jours ».
 * C'est décoratif : les cartes juste en dessous portent toute l'information, et les mots restent en HTML.
 *
 * Deux mises en page, selon la place : large (tablette : 1 000 × 160 unités, ≈ 125 px de haut) et étroite (téléphone : 360 × 112 unités,
 * ≈ 100 px de haut) où les îles se resserrent. Sur téléphone la bande ne tombe donc plus à 49 px de haut, illisible.
 */

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { UpcomingExamHorizonItem } from '@/engines/daily-life/horizon-radar';
import { PaysagePeint } from '@/ui/illustrations/atelier/Peinture';
import { Astre, CadrePeint, Ciel, Cretes, Decor, Defs, Etoiles, Lointain, Mer, Reflet, darken, f, hasard, mix, R, rugueux, tonsDe, voile } from '@/ui/illustrations/atelier';
import { SUBJECTS } from '@/ui/kit';
import { isStopoverDue, plannedInDays, rangsDesBouees } from './radar';
import { bridgeFromExamSubject } from './subjects';

const SPAN_DAYS = 14;
/** La demi-largeur du sable d'une île de contrôle, à l'échelle 1 (le rayon horizontal de son anneau d'eau). */
const ILE_DEMI_LARGEUR = 38;
/** Sous cette largeur (px) de la carte, la mise en page étroite. */
const ETROIT_SOUS = 560;

interface Mise {
  W: number;
  H: number;
  hz: number;
  x0: number;
  x1: number;
  /** Échelle d'une île, rayon d'une bouée. */
  ile: number;
  bouee: number;
}

const LARGE: Mise = { W: 1000, H: 160, hz: 76, x0: 84, x1: 930, ile: 1, bouee: 10.5 };
const ETROITE: Mise = { W: 360, H: 112, hz: 52, x0: 44, x1: 316, ile: 0.64, bouee: 7 };

const xFor = (mise: Mise, days: number): number => mise.x0 + (Math.min(Math.max(days, 0), SPAN_DAYS) / SPAN_DAYS) * (mise.x1 - mise.x0);

const pct = (mise: Mise, x: number): string => `${(x / mise.W) * 100}%`;

/** Un mot sous la bande : centré sur son abscisse, sauf près d'un bord où il s'y adosse (il ne sort jamais du cadre, quelle que soit la police). */
const alignement = (mise: Mise, x: number): string => {
  const p = (x / mise.W) * 100;
  return p < 16 ? '-translate-x-[12%]' : p > 84 ? '-translate-x-[88%]' : '-translate-x-1/2';
};

/** « dans 18 jours », « dans 18 et 25 jours », « dans 18, 25 et 27 jours » : les contrôles au-delà de la règle, du plus proche au plus loin. */
export function farLabel(days: readonly number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  const list = sorted.length > 1 ? `${sorted.slice(0, -1).join(', ')} et ${sorted[sorted.length - 1]}` : String(sorted[0]);
  return `dans ${list} jours`;
}

const useEffetMesure = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function HorizonStrip({ exams, largeurInitiale }: { exams: UpcomingExamHorizonItem[]; largeurInitiale?: number }) {
  const cadre = useRef<HTMLDivElement>(null);
  const [etroit, setEtroit] = useState(() => largeurInitiale !== undefined && largeurInitiale < ETROIT_SOUS);
  // La largeur réelle de la carte décide de la mise en page ; mesurée avant la première peinture, pour ne pas sauter.
  useEffetMesure(() => {
    const node = cadre.current;
    if (!node) return;
    const mesure = (largeur: number) => {
      if (largeur > 0) setEtroit(largeur < ETROIT_SOUS);
    };
    mesure(node.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => mesure(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const mise = etroit ? ETROITE : LARGE;
  const { W, hz } = mise;
  // Toutes les bouées de la bande, dans l'ordre des contrôles puis des étapes : une étape à faire prévue au-delà de la règle n'est pas encore
  // sur la ligne ; une étape déjà faite l'est (au bout de la règle : `xFor` plafonne à 14 jours), pour que le nombre de coches soit celui des
  // étapes faites.
  const bouees = exams.flatMap((exam) =>
    exam.microStopovers.flatMap((stopover) => {
      const prevue = plannedInDays(exam, stopover);
      if (prevue > SPAN_DAYS && !stopover.completed) return [];
      const etat: 'done' | 'due' | 'todo' = stopover.completed ? 'done' : isStopoverDue(exam, stopover) ? 'due' : 'todo';
      return [{ id: `${exam.examId}:${stopover.stopoverId}`, x: xFor(mise, prevue), etat }];
    })
  );
  // Les îles des contrôles occupent la ligne d'horizon : une bouée qui tomberait sur le sable de l'une d'elles passe sur la rangée du dessous.
  const farX = W - (etroit ? 8 : 14);
  const iles = exams.map((exam) => ({ x: exam.daysUntilExam > SPAN_DAYS ? farX : xFor(mise, exam.daysUntilExam), ecart: ILE_DEMI_LARGEUR * mise.ile + mise.bouee }));
  const rangs = rangsDesBouees(bouees, mise.bouee * 2.5, iles);
  const pasRang = mise.bouee * 2.5;
  // Trois rangées tiennent dans le cadre ; au-delà (plus de trois contrôles le même jour), le cadre s'allonge d'une rangée par ligne de plus.
  const H = mise.H + Math.max(0, Math.max(0, ...rangs) - 2) * pasRang;
  const farDays = exams.filter((exam) => exam.daysUntilExam > SPAN_DAYS).map((exam) => exam.daysUntilExam);
  const ordre = [...exams].sort((a, b) => b.daysUntilExam - a.daysUntilExam);
  const courtes: string[] = [];
  const longues: string[] = [];
  for (let day = 0; day <= SPAN_DAYS; day += 1) {
    const x = xFor(mise, day);
    (day % 7 === 0 ? longues : courtes).push(`M${f(x)} ${f(hz + 1)}v${day % 7 === 0 ? (etroit ? 9 : 14) : etroit ? 5 : 7}`);
  }
  return (
    <div ref={cadre} className="relative overflow-hidden rounded-btn" aria-hidden="true">
      <Decor kind="bandeau" viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" data={{ 'data-radar': etroit ? 'etroit' : 'large' }}>
        <Defs noms={['ciel', 'mer', 'halo']} />
        <CadrePeint w={W} h={H} marge={etroit ? 4 : 5} amp={1.6} graine={31}>
          <Ciel w={W} hz={hz} />
          <Etoiles w={W} hauteur={hz - 8} nombre={etroit ? 16 : 30} graine={5} />
          {/* des îles lointaines, tout au bout de l'horizon : pâles, sans détail */}
          <Lointain pts={[[W - 70 * mise.ile, hz + 1], [W - 62 * mise.ile, hz - 9 * mise.ile], [W - 40 * mise.ile, hz - 15 * mise.ile], [W - 20 * mise.ile, hz - 8 * mise.ile], [W, hz - 10 * mise.ile], [W, hz + 1]]} plan="loin" graine={3} />
          <Lointain pts={[[-6, hz + 1], [-6, hz - 6 * mise.ile], [W * 0.1, hz - 10 * mise.ile], [W * 0.16, hz - 4 * mise.ile], [W * 0.2, hz + 1]]} plan="cote" graine={4} />
          <Mer w={W} hz={hz} bas={H} densite={etroit ? 26 : 56} graine={9} />
          <PaysagePeint nom="traversee" width={W} height={H} opacity={0.66} />
          {/* aujourd'hui : le soleil se lève sur l'horizon (la lune, le soir), sa route sur l'eau */}
          <g data-today="">
            <Astre cx={mise.x0 - (etroit ? 6 : 16)} cy={hz - (etroit ? 12 : 16)} r={etroit ? 11 : 15} halo={etroit ? 60 : 84} />
          </g>
          <Reflet cx={mise.x0 - (etroit ? 6 : 16)} hz={hz} longueur={etroit ? 34 : 56} nombre={9} />
          <Cretes w={W} hz={hz} bas={H} nombre={etroit ? 4 : 9} graine={12} />
          {/* la ligne d'horizon et sa règle des jours : une graduation par jour, plus longue chaque semaine */}
          <path d={`M${f(mise.x0)} ${hz}H${f(mise.x1)}`} stroke={mix(R.ecume, 70, R.horizon)} strokeWidth={etroit ? 1.6 : 2.2} strokeLinecap="round" fill="none" />
          {/* au-delà de la dernière graduation, la mer continue : un tireté jusqu'au bord, là où se tient l'île d'un contrôle lointain */}
          {farDays.length > 0 ? <path d={`M${f(mise.x1)} ${hz}H${W}`} stroke={mix(R.ecume, 60, R.horizon)} strokeWidth={etroit ? 1.6 : 2.2} strokeLinecap="round" strokeDasharray="2 8" fill="none" /> : null}
          <path d={courtes.join('')} stroke={mix(R.ecume, 72, R.mer2)} strokeWidth={etroit ? 1.6 : 2.2} strokeLinecap="round" fill="none" />
          <path d={longues.join('')} stroke={R.ecume} strokeWidth={etroit ? 2.2 : 3} strokeLinecap="round" fill="none" />

          {/* un contrôle = une île et sa feuille de contrôle. Les plus lointains d'abord : le plus proche reste dessus */}
          {ordre.map((exam) => {
            const color = SUBJECTS[bridgeFromExamSubject(exam.subject)].color;
            const far = exam.daysUntilExam > SPAN_DAYS;
            const x = far ? farX : xFor(mise, exam.daysUntilExam);
            return (
              <g key={exam.examId} data-exam={exam.examId} data-far={far ? '' : undefined} style={{ '--il-mat': color } as CSSProperties}>
                <Ile x={x} y={hz} s={mise.ile} graine={exam.daysUntilExam} />
              </g>
            );
          })}
          {/* les étapes = des bouées sur la ligne, toutes par-dessus les îles ; deux étapes proches se posent sur deux rangées (B-12) */}
          <g data-bouees="">
            {bouees.map((bouee, i) => (
              <Bouee key={bouee.id} x={bouee.x} y={hz + mise.bouee * 0.9 + rangs[i] * pasRang} r={mise.bouee} state={bouee.etat} />
            ))}
          </g>
        </CadrePeint>
      </Decor>

      {/* Les mots restent en HTML : jamais de texte dans le dessin */}
      {etroit ? (
        // Téléphone : une rangée sous la bande (le premier mot adossé à gauche, le dernier à droite, celui du milieu entre les deux), jamais posée
        // sur la mer au pourcentage : les mots gardent au moins 8 px entre eux à 320, 360 et 390 px, et passent à la ligne plutôt que de se
        // chevaucher quand la police ou la taille du texte les élargit (palier 6-8 ans sur 320 px). « dans 1 semaine » (≈ 100 px) devient « 1 semaine ».
        <div data-radar-mots="" className="flex flex-wrap justify-between gap-x-2 gap-y-1 px-1 pb-1 pt-1.5 text-[0.72rem] leading-none text-ink">
          <span className="whitespace-nowrap font-semibold">aujourd’hui</span>
          <span className="whitespace-nowrap">1 semaine</span>
          <span className="whitespace-nowrap">2 semaines</span>
        </div>
      ) : (
        <>
          <span className={`absolute bottom-1 whitespace-nowrap text-[0.72rem] font-semibold leading-none text-ink ${alignement(mise, mise.x0)}`} style={{ left: pct(mise, mise.x0), ...MOT }}>
            aujourd’hui
          </span>
          <span className={`absolute bottom-1 whitespace-nowrap text-[0.72rem] leading-none text-ink ${alignement(mise, xFor(mise, 7))}`} style={{ left: pct(mise, xFor(mise, 7)), ...MOT }}>
            dans 1 semaine
          </span>
          <span className={`absolute bottom-1 whitespace-nowrap text-[0.72rem] leading-none text-ink ${alignement(mise, xFor(mise, 14))}`} style={{ left: pct(mise, xFor(mise, 14)), ...MOT }}>
            2 semaines
          </span>
        </>
      )}
      {farDays.length > 0 ? (
        <span data-far-label="" className="absolute top-1 -translate-x-full whitespace-nowrap text-[0.72rem] font-semibold leading-none text-ink" style={{ left: pct(mise, farX - (etroit ? 22 : 36)), ...MOT }}>
          {farLabel(farDays)}
        </span>
      ) : null}
    </div>
  );
}

/** Les mots sont posés sur la mer : une pastille de papier les détache du dessin dans les trois thèmes (contraste du texte ≥ 4,5 : 1). */
const MOT: CSSProperties = {
  background: 'color-mix(in oklab, var(--c-raised) 82%, transparent)',
  padding: '0.18rem 0.4rem',
  borderRadius: '0.5rem',
};

/**
 * L'île d'un contrôle : un banc de sable, une colline à la couleur de sa matière (trois valeurs), un mât et sa marque, une feuille de
 * contrôle au bandeau de sa matière (K5 : un contrôle a son propre signe, ni fanion ni drapeau). Pied en (x, y).
 */
function Ile({ x, y, s, graine }: { x: number; y: number; s: number; graine: number }) {
  const r = hasard(graine * 7 + 3);
  const terre = tonsDe(mix(R.mat, 56, R.terre));
  return (
    <g transform={`translate(${f(x)} ${f(y)}) scale(${f(s)})`}>
      <ellipse cx={2} cy={5} rx={38} ry={8.6} fill={mix(R.mer1, 70, R.ecume)} />
      <ellipse cx={0} cy={5} rx={38} ry={8.6} fill="none" stroke={R.ecume} strokeWidth={2.2} />
      <ellipse cx={0} cy={3} rx={29} ry={6.4} fill={mix(R.terre, 70, R.mur)} />
      <path d={rugueux([[-24, 3], [-20, -8], [-8, -15], [6, -16], [18, -9], [24, 3], [10, 7], [-10, 7]], 0.9, r, { sub: 2 })} fill={terre.base} stroke={voile(terre.creux, 0.35)} strokeWidth={0.9} />
      <path d={rugueux([[-21, 1], [-17, -7], [-6, -13], [-1, -13], [-9, -5], [-16, 3]], 0.7, r, { sub: 1 })} fill={terre.clair} />
      <path d={rugueux([[24, 3], [18, -8], [10, -12], [8, -5], [14, 4], [8, 7]], 0.7, r, { sub: 1 })} fill={terre.ombre} />
      {/* le mât et la feuille de contrôle : papier chaud, bandeau à la couleur de la matière, deux lignes de texte, une coche */}
      <path d="M0 -12V-58" stroke={R.encre} strokeWidth={2.6} strokeLinecap="round" fill="none" />
      <g transform="rotate(3 14 -42)">
        <rect x={3.6} y={-56.2} width={26} height={32} rx={2.2} fill={R.papierChaudOmbre} />
        <rect x={2} y={-58} width={26} height={32} rx={2.2} fill={R.papierChaud} stroke={darken(R.mat, 38)} strokeWidth={1} />
        <path d="M2 -55.8Q2 -58 4.2 -58H25.8Q28 -58 28 -55.8V-51H2Z" fill={R.mat} />
        <path d="M7 -46H23M7 -41H23" stroke={R.stylo} strokeWidth={1.6} strokeLinecap="round" fill="none" />
        <path d="M8 -34.4L11.6 -31L18.6 -39" stroke={R.vert} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </g>
    </g>
  );
}

/** Une bouée d'escale, posée sur l'eau : creuse à faire ; pleine, verte et cochée quand elle est franchie ; cerclée de pointillés à l'accent quand c'est le moment. */
function Bouee({ x, y, r, state }: { x: number; y: number; r: number; state: 'done' | 'due' | 'todo' }) {
  return (
    <g transform={`translate(${f(x)} ${f(y)})`} data-stopover={state}>
      <ellipse cx={0} cy={r * 0.95} rx={r * 1.25} ry={r * 0.34} fill={mix(R.mer4, 40, R.mer2)} />
      {state === 'due' ? (
        <>
          <circle r={r * 1.62} fill="none" stroke={R.lisere} strokeWidth={r * 0.62} />
          <circle r={r * 1.62} fill="none" stroke={R.acc} strokeWidth={r * 0.3} strokeDasharray="4 5" strokeLinecap="round" />
        </>
      ) : null}
      {state === 'done' ? (
        <>
          <circle r={r} fill={R.vert} stroke={R.mur} strokeWidth={r * 0.3} />
          <path d={`M${f(-r * 0.44)} ${f(r * 0.04)}L${f(-r * 0.13)} ${f(r * 0.34)}L${f(r * 0.48)} ${f(-r * 0.32)}`} fill="none" stroke={R.mur} strokeWidth={r * 0.3} strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <circle r={r} fill={mix(R.mer1, 56, R.mer2)} stroke={R.mur} strokeWidth={r * 0.36} />
          <path d={`M${f(-r * 0.7)} ${f(-r * 0.2)}Q${f(-r * 0.4)} ${f(-r * 0.7)} ${f(r * 0.1)} ${f(-r * 0.72)}`} fill="none" stroke={R.ecume} strokeWidth={r * 0.18} strokeLinecap="round" />
        </>
      )}
    </g>
  );
}

