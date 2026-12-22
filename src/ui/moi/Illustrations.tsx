import Link from 'next/link';
import type { ReactNode } from 'react';
import type { SectionId } from './sections';

export function VignetteMoi({ rubrique, children }: { rubrique: SectionId | 'projets'; children?: ReactNode }) {
  return <span aria-hidden="true" className="moi-vignette" data-rubrique={rubrique}>
    <img alt="" width={840} height={420} src={`/illustrations/gouache-v1/moi-${rubrique}.webp`} />
    {children && <span className="moi-embleme">{children}</span>}
  </span>;
}

interface Piece { id: string; kind: 'legacy' | 'pdf'; titre: string; nom: string }

export function TableCartable({ pieces, copie, copier }: {
  pieces: Piece[]; copie: string | null; copier: (id: string, nom: string) => void;
}) {
  return <div className="moi-table" data-pieces={pieces.length} role={pieces.length ? 'group' : undefined}
    aria-label={pieces.length ? 'Documents posés sur la table' : undefined}>
    <img src="/illustrations/gouache-v1/moi-cartable.webp" alt="" width={840} height={420} />
    <div className="moi-pile">
      {pieces.map(piece => {
        const cle = piece.kind + piece.id;
        const contenu = <span className="moi-support" aria-hidden="true">
          <img src={`/illustrations/gouache-v1/moi-${piece.kind === 'pdf' ? 'feuillet' : 'repere'}.webp`} alt="" />
          <span className="moi-inscription" data-titre={piece.titre}><small>{piece.kind === 'pdf' ? 'PDF' : copie === cle ? 'Nom copié' : 'Titre seul'}</small></span>
        </span>;
        return piece.kind === 'pdf' ? <Link key={cle} className="moi-papier" data-type="pdf"
          aria-label={`Sur la table, lire « ${piece.titre} »`} href={`/moi/cartable/${encodeURIComponent(piece.id)}`}>{contenu}</Link>
          : <button key={cle} className="moi-papier" data-type="legacy" type="button" onClick={() => copier(cle, piece.nom)}
            aria-label={`Sur la table, copier le nom de « ${piece.titre} »`}>{contenu}</button>;
      })}
    </div>
  </div>;
}
