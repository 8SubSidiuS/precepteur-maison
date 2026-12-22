import { lignesDuCode, texteDuChamp } from './ligne';
import { MAX_CODE } from './stockage';

interface Bloc {
  debut: number;
  lignes: string[];
}

interface Changement {
  avant: Bloc;
  apres: Bloc;
}

type Comparaison = { type: 'identiques' | 'fins-de-ligne' | 'trop-grand' } |
  { type: 'changements'; changements: Changement[] };

// Inclut la ligne et la colonne de bordure. Au plus ~400 Ko de scores par comparaison.
const MAX_CELLULES = 200_000;

export function comparerCodes(base: string, source: string): Comparaison {
  if (base.length > MAX_CODE || source.length > MAX_CODE) return { type: 'trop-grand' };
  if (base === source) return { type: 'identiques' };
  const texteAvant = texteDuChamp(base);
  const texteApres = texteDuChamp(source);
  if (texteAvant === texteApres) return { type: 'fins-de-ligne' };

  const avant = texteAvant === '' ? [] : lignesDuCode(texteAvant);
  const apres = texteApres === '' ? [] : lignesDuCode(texteApres);
  let debut = 0;
  while (debut < avant.length && debut < apres.length && avant[debut] === apres[debut]) debut++;

  let finAvant = avant.length;
  let finApres = apres.length;
  while (finAvant > debut && finApres > debut && avant[finAvant - 1] === apres[finApres - 1]) {
    finAvant--;
    finApres--;
  }

  if (debut === finAvant || debut === finApres) {
    return { type: 'changements', changements: [{
      avant: { debut: debut + 1, lignes: avant.slice(debut, finAvant) },
      apres: { debut: debut + 1, lignes: apres.slice(debut, finApres) },
    }] };
  }

  const largeur = finApres - debut + 1;
  const cellules = (finAvant - debut + 1) * largeur;
  if (cellules > MAX_CELLULES) return { type: 'trop-grand' };

  // Longueur de la plus longue sous-séquence commune à partir de chaque paire de lignes.
  const scores = new Uint16Array(cellules);
  const position = (i: number, j: number) => (i - debut) * largeur + j - debut;
  for (let i = finAvant - 1; i >= debut; i--) {
    for (let j = finApres - 1; j >= debut; j--) {
      const index = position(i, j);
      scores[index] = avant[i] === apres[j]
        ? 1 + scores[index + largeur + 1]
        : Math.max(scores[index + largeur], scores[index + 1]);
    }
  }

  const changements: Changement[] = [];
  let i = debut;
  let j = debut;
  const memeLigne = () => i < finAvant && j < finApres && avant[i] === apres[j];
  while (i < finAvant || j < finApres) {
    if (memeLigne()) {
      i++;
      j++;
      continue;
    }
    const debutAvant = i;
    const debutApres = j;
    do {
      const index = position(i, j);
      // En cas d’égalité, avance d’abord dans l’ancienne version pour choisir toujours le même alignement.
      if (i < finAvant && (j === finApres || scores[index + largeur] >= scores[index + 1])) i++;
      else j++;
    } while ((i < finAvant || j < finApres) && !memeLigne());
    changements.push({
      avant: { debut: debutAvant + 1, lignes: avant.slice(debutAvant, i) },
      apres: { debut: debutApres + 1, lignes: apres.slice(debutApres, j) },
    });
  }
  return { type: 'changements', changements };
}
