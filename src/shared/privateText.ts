function foldName(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Vrai si la phrase contient l'un des prénoms (mot entier, sans tenir compte des accents ni de la casse). */
export function mentionsName(sentence: string, names: string[]): boolean {
  const folded = foldName(sentence);
  return names.some((name) => {
    const target = foldName(name).trim();
    if (target.length < 2) return false;
    const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u').test(folded);
  });
}

const contact = (text: string) => /[@#]/u.test(text) ||
  /(?:https?:|www\.|\b\S+\.(?:fr|com|net|org)\b|(?:\+\s?\d|\b0[1-9])(?:[ .()-]*\d){8,}|\b\d{9,}\b|\b[\da-f]{8}-[\da-f-]{20,}|\b\d{1,4}\s+(?:rue|avenue|boulevard|allée|chemin)\b)/iu.test(text);

/** Texte scolaire publié : seuls un prénom de la famille ou une coordonnée l'écartent. */
export function identifies(raw: string, names: string[]) {
  const text = raw.normalize('NFKC');
  return mentionsName(text, names) || contact(text);
}

// « Tu es Diane », « Traduis… » : l'enfant parle pour un personnage, pas de lui.
const roleplay = /\b(?:tu es|tu t['’]appelles|imagine que tu es|joue le rôle|à la place de|traduis|traduction|complète|écris le (?:petit )?mot|you are|pretend)\b/iu;

// En cas de doute, garder toute la paire hors de la requête. Une substitution
// partielle peut révéler l'identité ou transformer une réponse juste en erreur.
export function privateText(raw: string, names: string[], prompt = '') {
  const text = raw.normalize('NFKC');
  return mentionsName(text, names) || contact(text) ||
    /[\p{Cf}\p{Cc}]/u.test(text.replace(/[\n\r\t]/gu, ' ')) ||
    (!roleplay.test(prompt) &&
    /\b(?:mon adresse|ma date de naissance|mon numéro|mon nom de famille|j’ai [0-9]{1,2} ans|je m['’]appelle|mon (?:nom|prénom|adresse|collège|école)|j['’]habite|my (?:name|address|school)|i live|identifiant|mot de passe|téléphone)\b/iu.test(text));
}
