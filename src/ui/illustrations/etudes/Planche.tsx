import type { ReactNode } from 'react';
import { ArrowRight, RotateCcw } from 'lucide-react';

export function ImageEtude({ nom, alt = '' }: { nom: string; alt?: string }) {
  return alt ? <p className="p-3 text-ink">{alt}</p> : null;
}

/** Le même choix reste utilisable au clavier, au toucher et sans mouvement. */
export function ChoixEtude({ nom, choix, actif, changer }: {
  nom: string; choix: readonly string[]; actif: number; changer: (index: number) => void;
}) {
  return <div className="planche-choix" role="group" aria-label={nom}>
    {choix.map((label, index) => <button type="button" key={label} aria-pressed={actif === index}
      onClick={() => changer(index)}>{label}</button>)}
  </div>;
}

export function CadreEtude({ nom, alt, children }: { nom: string; alt: string; children?: ReactNode }) {
  return <div className="planche-cadre"><ImageEtude nom={nom} alt={alt} />{children}</div>;
}

export interface PointEtude { nom: string; x: number; y: number; texte: string; etiquette?: { x: number; y: number } }

export function LectureRepere({ points, actif, changer }: { points: readonly PointEtude[]; actif: number; changer: (index: number) => void }) {
  const suivant = (actif + 1) % points.length;
  const Icone = suivant === 0 ? RotateCcw : ArrowRight;
  return <figcaption className="planche-lecture">
    <div aria-live="polite" aria-atomic="true">
      <div className="planche-titre-repere">
        <span className="planche-compteur" aria-label={`Repère ${actif + 1} sur ${points.length}`}>{actif + 1} / {points.length}</span>
        <strong>{points[actif].nom}</strong>
      </div>
      <p>{points[actif].texte}</p>
    </div>
    <button className="planche-suivant" type="button" onClick={() => changer(suivant)}>
      {suivant === 0 ? 'Revoir le début' : `Observer · ${points[suivant].nom}`} <Icone aria-hidden="true" size={17} />
    </button>
  </figcaption>;
}

function bordPoint(x: number): 'gauche' | 'droite' | 'centre' {
  if (x < 28) return 'gauche';
  if (x > 72) return 'droite';
  return 'centre';
}

export function PointsEtude({ points, actif, changer }: { points: readonly PointEtude[]; actif: number; changer: (index: number) => void }) {
  return <div role="group" aria-label="Endroits à observer" className="planche-points">
    <span aria-hidden="true" className="planche-loupe" style={{ left: `${points[actif].x}%`, top: `${points[actif].y}%` }} />
    {points.map((point, i) => <button key={point.nom} type="button" className="planche-point"
      data-bord={bordPoint(point.etiquette?.x ?? point.x)}
      style={{ left: `${point.etiquette?.x ?? point.x}%`, top: `${point.etiquette?.y ?? point.y}%` }}
      aria-pressed={actif === i} aria-label={point.nom} onClick={() => changer(i)}>
      <span aria-hidden="true" className="planche-point-etiquette">
        <b>{i + 1}</b>
        <em>{point.nom}</em>
      </span>
    </button>)}
  </div>;
}
