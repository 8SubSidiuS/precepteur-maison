import type { StudioCreationPostcard } from '@/engines/daily-life/studio-director';
import { spokenJoin } from '@/ui/lib/spokenText';
import { briefDepuisDecisions, choixDeLaCarte } from './donnees-studio';
import { lireBrief } from './texte';

const texte = (valeur: unknown) => typeof valeur === 'string' ? valeur.trim() : '';

/** Les nouvelles cartes gardent le texte de l'enfant séparé des annotations des anciennes cartes. */
export function contenuCarte(carte: StudioCreationPostcard) {
  const projet = carte.projectTextFr;
  const balises = typeof projet === 'string' && carte.directorBriefFr.startsWith(projet)
    ? carte.directorBriefFr.slice(projet.length)
    : carte.directorBriefFr;
  const ancien = lireBrief(balises);
  return {
    titre: texte(carte.creationTitleFr),
    projet: typeof projet === 'string' ? projet : ancien.brief,
    cliche: typeof projet === 'string' ? texte(carte.rejectedDetailFr) : ancien.cliche,
    adaptation: texte(carte.adaptationReelFr),
    ...choixDeLaCarte(carte, ancien.contraintes),
  };
}

/** Les anciens projets guidés décrivent leurs choix deux fois. À l’oral, chaque détail est lu une fois. */
export function lectureCarte(titre: string, projet: string, choix: string[], adaptation: string | undefined, relue: boolean): string {
  const suffixe = briefDepuisDecisions('', choix);
  const pointDeDepart = !relue && choix.length > 0 && projet.endsWith(suffixe)
    ? projet.slice(0, -suffixe.length)
    : projet;
  return spokenJoin(titre, pointDeDepart, ...choix, adaptation);
}
