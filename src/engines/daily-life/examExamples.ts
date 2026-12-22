// Une application de la même notion, réservée à l'après-oral des fiches intégrées.
export const examExamples: Record<string,readonly [string,string,string,string]> = {
  'echo-lecon-anglais-ferry-routine-6e-e1': [
    'Sam lit chaque soir, sans exception. Complète « Sam … reads in the evening. »',
    'always','sometimes','Chaque soir sans exception se dit « always ».'],
  'echo-lecon-svt-plantes-6e-e1': [
    'Une plante reçoit de la lumière, de l’eau et des sels minéraux. Quel gaz doit encore entrer par ses feuilles pour fabriquer sa matière ?',
    'Le dioxyde de carbone','Le dioxygène','Pour fabriquer sa matière à la lumière, la plante prélève du dioxyde de carbone.'],
  'echo-lecon-histoire-athenes-6e-e1': [
    'Tu montes vers le Parthénon. Sur quelle colline d’Athènes arrives-tu ?',
    'L’Acropole','La Pnyx','Le Parthénon se trouve sur l’Acropole. Les citoyens se réunissent sur la Pnyx.'],
};

type Prompt = {text:string; correct?:boolean; explanation:string};
export type Material = {question?:string; prompts:Prompt[]; concept:string; summary:string; example:string; asset?:'fractions'|'poles'};

// Les exemples intégrés sont réservés aux intitulés précis. Une leçon explicitement
// choisie, même devenue indisponible, ne doit jamais être remplacée par une autre.
export function exampleFor(subject:string,topic:string):Material|undefined {
  const name=topic.normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase();
  if (subject==='Mathématiques' && /^(?:les |comparer (?:des |les )?)?fractions(?: equivalentes)?$/u.test(name)) return {
    asset:'fractions', concept:'Comparer des fractions', summary:'Pour comparer, pars de deux bandes de même longueur. Regarde quelle partie est colorée.',
    example:'Deux quarts couvrent exactement une moitié.',
    prompts:[
      {text:'Deux quarts et une moitié représentent la même quantité.',correct:true,explanation:'Deux parts sur quatre couvrent une part sur deux. On écrit 2/4 = 1/2.'},
      {text:'Un quart est plus grand qu’une moitié.',correct:false,explanation:'Dans une même bande, il faut deux quarts pour faire une moitié.'},
      {text:'Trois quarts dépassent une moitié.',correct:true,explanation:'Une moitié vaut deux quarts. Trois quarts, c’est un quart de plus.'},
    ]
  };
  if (subject==='Histoire-Géographie' && /^(?:les )?deserts? froids?$/u.test(name)) return {
    asset:'poles',concept:'Les déserts froids',summary:'Dans un désert, il tombe très peu de pluie ou de neige. Il peut y faire très froid.',
    example:'L’intérieur de l’Antarctique reçoit très peu de neige. C’est un désert froid.',
    prompts:[
      {text:'Il fait toujours chaud dans un désert.',correct:false,explanation:'Un désert, c’est un endroit où il tombe très peu de pluie ou de neige. Il peut être froid.'},
      {text:'L’intérieur de l’Antarctique est un désert froid.',correct:true,explanation:'Il y fait froid et il y tombe très peu de neige.'},
      {text:'Le pôle Sud se trouve au Groenland.',correct:false,explanation:'Le Groenland est au nord. Le pôle Sud se trouve en Antarctique.'},
    ]
  };
}

export const notebook:Material = {
  concept:'Ton cahier', summary:'Ouvre ton cours. Choisis une règle ou une définition et un exemple corrigé.',
  example:'Cache la règle avec ta main. Retrouve-la à partir de ton exemple, puis vérifie.',
  prompts:[
    {text:'Quel est le mot le plus important du cours ? Dis-le sans regarder.',explanation:'Retrouve ce mot dans le titre ou dans la définition. Relis-le doucement.'},
    {text:'Que signifie ce mot ? Explique-le avec tes mots.',explanation:'Compare avec la définition du cahier. Ajoute une idée si elle manque.'},
    {text:'Peux-tu donner un exemple différent ?',explanation:'Compare avec l’exemple du cours. Explique ce qui change et quelle règle reste vraie.'}
  ]
};

// L’exemple initial reste disponible pour la correction et sa relecture.
// Une fois réussi, le prochain créneau peut tester la même idée autrement.
export const alternateExamExamples: typeof examExamples = {
  'echo-lecon-anglais-ferry-routine-6e-e1': [
    'Mia lit de temps en temps, mais pas tous les jours. Complète « Mia … reads. »',
    'sometimes','always','De temps en temps se dit « sometimes ». « Always » voudrait dire chaque fois.'],
  'echo-lecon-svt-plantes-6e-e1': [
    'Sous la lumière, quel gaz une feuille utilise-t-elle pour fabriquer des sucres ?',
    'Le dioxyde de carbone','Le dioxygène','La feuille utilise le dioxyde de carbone pour fabriquer des sucres et libère du dioxygène.'],
  'echo-lecon-histoire-athenes-6e-e1': [
    'À Athènes, sur quelle colline les citoyens se réunissent-ils pour voter ?',
    'La Pnyx','L’Acropole','Les citoyens votent sur la Pnyx. Le Parthénon se trouve sur l’Acropole.'],
};

export function examExampleFor(source:string,question:string) {
  return [examExamples[source],alternateExamExamples[source]].find(item=>item?.[0]===question);
}
