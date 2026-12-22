// Exemples étrangers au devoir : ils illustrent le verbe sans donner la réponse à la tâche.
const EXAMPLES: Readonly<Record<string, string>> = {
  entoure: 'Pour entourer une étoile, je trace une boucle tout autour.',
  justifie: 'Si je choisis un manteau, je peux dire « Je le prends parce qu’il pleut ». Le mot « parce que » introduit ma raison.',
  déduis: 'Le sol est mouillé et les gens ferment leurs parapluies. À partir de ces indices, je conclus qu’il a probablement plu.',
  nuance: '« Ce trajet est rapide » devient plus précis si j’ajoute « quand la route est libre ».',
  calcule: 'Pour calculer le total de deux paniers de pommes, je pose l’opération puis j’écris le résultat.',
  convertis: 'Convertir, c’est garder la même grandeur dans une autre unité : par exemple écrire 1 m en 100 cm.',
  compare: 'Comparer deux objets, c’est dire ce qui est plus grand, plus petit ou pareil.',
  explique: 'Expliquer, c’est dire pourquoi ou comment avec tes mots, en utilisant « car » ou « parce que ».',
  relève: 'Relever dans un texte, c’est recopier exactement les mots demandés, sans rien inventer.',
  cite: 'Citer un texte, c’est recopier le passage exact entre guillemets « … ».',
  classe: 'Classer ou ranger, c’est mettre dans l’ordre demandé, par exemple du plus petit au plus grand.',
  trace: 'Tracer, c’est dessiner proprement avec le bon instrument, comme la règle ou le compas.',
};

export function instructionCue(verb: string): string {
  const key = verb.trim().toLowerCase();
  const example = Object.hasOwn(EXAMPLES, key) ? EXAMPLES[key] : undefined;
  return `Repère le mot « ${verb} ». ${example ?? 'Dis avec tes mots ce que tu vas faire.'}`;
}

/** Les devoirs importés peuvent porter « Réponds » par défaut, même si la consigne commence par un autre verbe. */
export function missionInstructionCue(text: string, detectedVerb: string | null): string {
  const first = text.trim().match(/^\p{L}+/u)?.[0];
  if (first && Object.hasOwn(EXAMPLES, first.toLowerCase())) return instructionCue(first);
  return detectedVerb ? instructionCue(detectedVerb) : 'Cherche le mot qui dit quoi faire. Explique avec tes mots ce que la consigne te demande.';
}
