import { ReadAloudButton } from '@/ui/kit';

export function FicheDuJeu({ texte }: { texte: string }) {
  return (
    <details className="rounded-btn border border-line bg-raised px-3 py-2">
      <summary className="tap cursor-pointer content-center font-semibold text-ink">Lire la fiche du jeu</summary>
      <p className="reading my-2 leading-relaxed text-ink">{texte}</p>
      <ReadAloudButton text={texte} about="la fiche du jeu" />
    </details>
  );
}
