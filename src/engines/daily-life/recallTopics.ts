// Intitulés attachés aux questions du catalogue, y compris les anciens essais
// enregistrés sous le titre libre du contrôle au lieu de la question posée.
const topics: Record<string, string> = {
  'echo-lecon-histoire-athenes-6e-e1': 'L’Acropole d’Athènes',
  'echo-lecon-histoire-athenes-6e-e2': 'Les métèques à Athènes',
  'echo-lecon-histoire-athenes-6e-e3': 'Le vote des citoyens à Athènes',
  'echo-lecon-svt-plantes-6e-e1': 'Les besoins de la plante verte',
  'echo-lecon-svt-plantes-6e-e2': 'La photosynthèse et la matière organique',
  'echo-lecon-svt-plantes-6e-e3': 'L’expérience témoin',
  'echo-lecon-anglais-ferry-routine-6e-e1': 'Les adverbes de fréquence',
  'echo-lecon-anglais-ferry-routine-6e-e2': 'Le présent simple à la troisième personne',
};
export function recallTopic(source: string) {
  return Object.hasOwn(topics,source) ? topics[source] : undefined;
}

// Seules ces associations ont une question autonome adaptée dans les trois
// fiches intégrées. Un autre thème pourra être associé explicitement par un parent.
export function catalogueStops(id: string, topic: string): number[] {
  const name = topic.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
    .replace(/[’']/gu,' ').replace(/\s+/gu,' ').replace(/^(?:controle|evaluation)\s*:\s*/u,'');
  if (id === 'lecon-anglais-ferry-routine-6e') {
    if (/\bing\b|continu|progressi|perfect|preterit|past |gerondif/.test(name)) return [];
    if (/^(?:(?:les? |des? )?adverbes? de frequence|frequency adverbs|adverbs of frequency|usually|les mots d habitude)$/.test(name)) return [1];
    if (/^(?:le )?(?:present simple|simple present)(?: a la troisieme personne| and daily routine)?$/.test(name)) return [2];
    if (/^(?:(?:ma |la |daily )?routine|captain s daily routine & frequency adverbs)$/.test(name)) return [1,2];
  }
  if (id === 'lecon-svt-plantes-6e') {
    if (/germination|pollinisation|reproduction|graine|racine|seve/.test(name)) return [];
    if (/^(?:(?:la )?photosynthese(?: des (?:plantes vertes|vegetaux)| et la matiere organique)?|(?:la )?matiere organique)$/.test(name)) return [2];
    if (/^(?:l )?(?:experience|montage|pot) temoin$/.test(name)) return [3];
    if (/^(?:(?:les |la )?plantes?(?: vertes?)?|(?:les )?besoins (?:nutritifs )?(?:des|de la) plantes?(?: vertes?)?)$/.test(name)) return [1];
  }
  if (id === 'lecon-histoire-athenes-6e') {
    if (/^(?:(?:la )?cite d )?athenes(?: au ve siecle.*)?$/.test(name)) return [1,2,3];
    if (/acropole|parthenon/.test(name)) return [1];
    if (/meteque/.test(name)) return [2];
    if (/\brome\b|\bromain/.test(name)) return [];
    if (/democratie|vote des citoyens|ecclesia|citoyennete|pnyx/.test(name)) return [3];
  }
  return [];
}
