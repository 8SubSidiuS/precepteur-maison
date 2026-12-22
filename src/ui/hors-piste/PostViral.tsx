import { MessageCircle, Share2, UserRound } from 'lucide-react';
import { decorFaux } from './donnees';
import { SceneFaux } from './Scenes';

/** Deux présentations possibles pour la même affirmation fictive. */
export function PostViral({
  recetteId,
  texte,
  titre,
  image,
  partages,
  bandeau,
}: {
  recetteId: string;
  texte: string;
  titre: string;
  image: boolean;
  partages: boolean;
  bandeau: boolean;
}) {
  const decor = decorFaux(recetteId);
  return (
    <article aria-label={titre} className="overflow-hidden rounded-card border-2 border-line bg-raised shadow-soft">
      <header className="flex items-center gap-3 px-4 py-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-bg-deep text-ink-soft">
          <UserRound className="size-5" aria-hidden="true" />
        </span>
        <div className="leading-tight">
          <p className="font-semibold text-ink">{titre}</p>
          <p className="text-xs text-ink-soft">Publication inventée · Compte anonyme</p>
        </div>
      </header>

      {bandeau && (
        <p className="hp-bandeau bg-hint-soft px-4 py-1 text-sm font-bold tracking-wider text-ink">{decor.bandeau}</p>
      )}
      {image && (
        <figure aria-label={decor.scene === 'vague' ? 'Dessin d’une vague devant le ferry' : 'Dessin d’une tablette où des marins sont gravés'}>
          <SceneFaux scene={decor.scene} passagers />
        </figure>
      )}

      <div className="space-y-2 px-4 py-3">
        <p className="reading font-medium leading-snug text-ink">{texte}</p>
        {partages && (
          <p className="hp-fiche flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[0.85rem] text-ink-soft">
            <span className="inline-flex items-center gap-1.5">
              <Share2 className="size-4" aria-hidden="true" /> 12 480 partages
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MessageCircle className="size-4" aria-hidden="true" /> 3 204 commentaires
            </span>
          </p>
        )}
      </div>
    </article>
  );
}
