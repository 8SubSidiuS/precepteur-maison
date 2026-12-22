'use client';

/**
 * Croquis : l’enfant dessine son idée au doigt, au trackpad ou à la souris (6-8 ans : « dessine ton
 * idée »). Les traits sont de simples chemins SVG (un trait = « couleur|chemin ») rangés avec la carte.
 */

import { EtudePeinte } from '@/ui/illustrations/atelier/Peinture';
import { Eraser, Undo2 } from 'lucide-react';
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { cn } from '@/ui/cn';
import { darken, hasard, mix, PAPIER, PAPIER_OMBRE, R, Ruban, rugueux } from '@/ui/illustrations/atelier';
import { useUiSound } from '@/ui/hooks';
import { Button } from '@/ui/kit';

const LARGEUR = 100;
const HAUTEUR = 66;
export const MAX_TRAITS = 60;
const MAX_POINTS = 220;

export const COULEURS_CROQUIS = [
  { cle: 'ink', nom: 'Encre', valeur: 'var(--c-ink)' },
  { cle: 'cap', nom: 'Bleu', valeur: 'var(--c-cap)' },
  { cle: 'kelp', nom: 'Vert', valeur: 'var(--c-kelp)' },
  { cle: 'buoy', nom: 'Orange', valeur: 'var(--c-buoy)' },
  { cle: 'wax', nom: 'Jaune', valeur: 'var(--c-wax)' },
] as const;

type CleCouleur = (typeof COULEURS_CROQUIS)[number]['cle'];

function couleurDe(cle: string): string {
  return COULEURS_CROQUIS.find((c) => c.cle === cle)?.valeur ?? 'var(--c-ink)';
}

function decoder(trait: string): { couleur: string; chemin: string } {
  const [cle, ...reste] = trait.split('|');
  return { couleur: couleurDe(cle), chemin: reste.join('|') };
}

/** La couleur d'un trait SUR LE PAPIER du carnet : le papier reste clair la nuit, donc l'encre y reste foncée (R16 : papier réservé). */
function couleurSurPapier(cle: string): string {
  if (cle === 'ink') return R.stylo;
  return darken(couleurDe(cle), 12);
}

/** Le papier du croquis : une feuille aux bords faits à la main (`tremble`), son ombre, deux rubans adhésifs aux coins (registre C). */
const FEUILLE: ReadonlyArray<readonly [number, number]> = [[-3, -3], [50, -3.6], [103, -3], [103.6, 33], [103, 69], [50, 69.6], [-3, 69], [-3.6, 33]];

/**
 * Affichage d'un croquis enregistré, en REGISTRE C « Carnet » (D2) : on ne dessine que le CADRE — la feuille, son ombre, le ruban
 * adhésif aux coins. Les traits sont ceux de l'enfant, tels qu'il les a tracés (un `<path>` par trait, dans le repère 100 × 66 de la
 * zone de dessin). Le sens est dans l'`aria-label` : c'est le dessin de l'enfant, pas un décor.
 */
export function CroquisVue({ traits, className }: { traits: string[]; className?: string }) {
  const r = hasard(23);
  const feuille = rugueux(FEUILLE, 0.7, r, { sub: 4 });
  return (
    <svg viewBox="-9 -9 118 84" role="img" aria-label="Ton croquis" className={cn('il block h-auto w-full', className)} data-registre="C">
      <path d={feuille} fill={mix(R.surligneur, 34, R.feuille)} stroke={mix(R.feuilleOmbre, 70, R.encre)} strokeWidth={0.5} strokeLinejoin="round" transform="translate(3 3.4) rotate(2.6 50 33)" />
      <path d={feuille} fill={PAPIER_OMBRE} transform="translate(1.2 1.6)" />
      <path d={feuille} fill={PAPIER} stroke={mix(R.feuilleOmbre, 70, R.encre)} strokeWidth={0.5} strokeLinejoin="round" />
      <EtudePeinte nom="papier" width={100} height={66} opacity={0.25} />
      <path d="M-1 66Q40 70 101 66" stroke={R.feuilleOmbre} strokeWidth={0.8} strokeLinecap="round" fill="none" />
      {traits.map((trait, i) => {
        const [cle, ...reste] = trait.split('|');
        const chemin = reste.join('|');
        return <path key={i} d={chemin} fill="none" stroke={couleurSurPapier(cle)} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />;
      })}
      <Ruban x={-9} y={-3} w={20} h={7} rot={-34} />
      <Ruban x={92} y={-9} w={20} h={7} rot={38} couleur={mix(R.rougeClair, 60, R.papier)} />
    </svg>
  );
}

/** Zone de dessin avec palette, annulation et gomme. */
export function CroquisPad({ traits, onChange }: { traits: string[]; onChange: (traits: string[]) => void }) {
  const play = useUiSound();
  const [couleur, setCouleur] = useState<CleCouleur>('ink');
  const [enCours, setEnCours] = useState<string | null>(null);
  const points = useRef<Array<[number, number]>>([]);
  const pointeur = useRef<number | null>(null);

  const position = (event: ReactPointerEvent<SVGSVGElement>): [number, number] => {
    const matrice = event.currentTarget.getScreenCTM?.();
    if (!matrice) return [0, 0];
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrice.inverse());
    return [Math.max(0, Math.min(LARGEUR, point.x)), Math.max(0, Math.min(HAUTEUR, point.y))];
  };

  const chemin = (liste: Array<[number, number]>) =>
    liste.length === 1
      ? `M${liste[0][0].toFixed(1)} ${liste[0][1].toFixed(1)} l0.1 0.1`
      : liste.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');

  const debut = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (traits.length >= MAX_TRAITS || pointeur.current !== null) return;
    pointeur.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    points.current = [position(event)];
    setEnCours(chemin(points.current));
  };

  const mouvement = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (pointeur.current !== event.pointerId || !points.current.length || points.current.length >= MAX_POINTS) return;
    const [x, y] = position(event);
    const [px, py] = points.current[points.current.length - 1];
    if (Math.hypot(x - px, y - py) < 0.7) return;
    points.current.push([x, y]);
    setEnCours(chemin(points.current));
  };

  const fin = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (pointeur.current !== event.pointerId || !points.current.length) return;
    pointeur.current = null;
    onChange([...traits, `${couleur}|${chemin(points.current)}`]);
    points.current = [];
    setEnCours(null);
  };

  return (
    <div className="space-y-3">
      <svg
        viewBox={`0 0 ${LARGEUR} ${HAUTEUR}`}
        role="img"
        aria-label="Zone de dessin : dessine ton idée avec le doigt ou la souris"
        onPointerDown={debut}
        onPointerMove={mouvement}
        onPointerUp={fin}
        onPointerCancel={fin}
        className="block max-h-56 w-full cursor-crosshair touch-none rounded-card border-2 border-dashed border-line bg-raised"
      >
        <EtudePeinte nom="papier" width={LARGEUR} height={HAUTEUR} opacity={0.08} />
        <line x1={6} y1={48} x2={94} y2={48} stroke="var(--c-line)" strokeWidth={0.4} strokeDasharray="2 2" aria-hidden="true" />
        {traits.map((trait, i) => {
          const { couleur: c, chemin: d } = decoder(trait);
          return <path key={i} d={d} fill="none" stroke={c} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />;
        })}
        {enCours ? (
          <path d={enCours} fill="none" stroke={couleurDe(couleur)} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        ) : null}
      </svg>
      {traits.length >= MAX_TRAITS ? (
        // Au-delà, le dessin n'accepte plus de trait : sans un mot, l'enfant croirait la zone cassée.
        <p role="status" className="text-[0.88rem] font-medium text-hint">
          Ton dessin est plein. Annule un trait ou efface tout pour continuer.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {/* `flex-wrap` : pastilles + noms courts restent lisibles à 320 px pour tous les enfants. */}
        <div role="radiogroup" aria-label="Couleur du crayon" className="flex flex-wrap items-center gap-1.5">
          {COULEURS_CROQUIS.map((c) => (
            <button
              key={c.cle}
              type="button"
              role="radio"
              aria-checked={couleur === c.cle}
              aria-label={c.nom}
              onClick={() => {
                play('tap');
                setCouleur(c.cle);
              }}
              className={cn(
                'tap flex cursor-pointer items-center gap-1.5 rounded-full border-2 px-2 py-1 text-xs font-medium text-ink',
                couleur === c.cle ? 'border-ink bg-accent-soft font-semibold' : 'border-line bg-surface'
              )}
            >
              <span className="size-4 shrink-0 rounded-full border border-ink/20" style={{ background: c.valeur }} />
              <span aria-hidden="true">{c.nom}</span>
            </button>
          ))}
        </div>
        <span aria-hidden="true" className="text-xs text-ink-soft">{traits.length} / {MAX_TRAITS} traits</span>
        <Button variant="secondary" size="sm" icon={<Undo2 />} onClick={() => onChange(traits.slice(0, -1))} disabled={traits.length === 0}>
          Annuler le dernier trait
        </Button>
        <Button variant="ghost" size="sm" icon={<Eraser />} onClick={() => onChange([])} disabled={traits.length === 0}>
          Tout effacer
        </Button>
      </div>
    </div>
  );
}
