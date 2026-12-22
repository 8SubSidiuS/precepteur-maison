import type { MonoconsigneStep as Step } from '@/ai/schemas/monoconsigne.schema';
import { disciplineSeries, disciplineTopic, templates } from './discipline-variants';
import { documentCheck, possessive } from './document-check';
import type { Revisits, RevisitSituation } from './discovery';

// Le document sert à identifier la tâche. Aucune valeur saisie par la famille
// ou clé du brouillon ne devient la solution d'un nouvel exercice.
type Task = { instruction: string; support?: Step['support']; visual?: Step['visual'] };
export function subjectTopic(subject: string, task: Task) {
  const { instruction: q, support, visual } = task;
  const activity = visual?.kind === 'learning_activity' ? visual.activity : undefined;
  if (subject === 'histoire_geo' && activity?.type === 'map' && activity.base === 'world') {
    if (/chaînes de montagnes/iu.test(q)) return 'Les chaînes de montagnes';
    if (/déserts? (?:chauds?|froids?)|Sibérie.*Gobi/iu.test(q)) return 'Les déserts chauds et froids';
  }
  if (visual) return;
  if (!support) {
    const discipline = disciplineTopic(subject,q);
    if (discipline) return discipline;
  }
  const topic = documentCheck(q,support)?.topic;
  if (topic === 'table') return 'Croiser une ligne et une colonne';
  if (subject === 'maths' && topic === 'bisector') return 'La médiatrice et les distances';
  if (subject === 'anglais') {
    if (!support && /^complète\s*:\s*(?:she|he|they)\s+_{2,}\s+a book every day\.\s*\(read\)\.?$/iu.test(q))
      return 'Le présent simple à la troisième personne';
    if (topic === 'possessive' || possessive(q)) return 'Les possessifs his et her';
    if (topic === 'family') return 'Les liens de parenté en anglais';
    if ((!/^comment dit-on/iu.test(q) || /en anglais\s*\?$/iu.test(q)) && /^(?:traduis|traduis en anglais|écris en anglais|comment dit-on|mets cette phrase en anglais)\s*[: ]?\s*[«"“]\s*(?:elle|il) (?:joue|dessine|lit|chante|nage|court|marche|aime|danse|saute|dort|parle|mange|écrit|travaille)\s*[.]?\s*[»"”](?: en anglais)?\s*[.?]?$/iu.test(q))
      return 'Le présent simple à la troisième personne';
  }
  if (subject === 'histoire_geo') {
    if (topic === 'mountains') return 'Les chaînes de montagnes';
    if (topic === 'terraces' || /cultiver sur les fortes pentes/iu.test(q)) return 'Cultiver en terrasses';
    if (topic === 'routes' || /déplacer au Groenland|au Groenland, .*entre les villages|^en été, quel moyen de transport peut relier deux villages du littoral groenlandais\s*\?$/iu.test(q)) return 'Se déplacer au Groenland';
  }
}

type Topic = NonNullable<ReturnType<typeof subjectTopic>>;
type OriginalTopic = Exclude<Topic,keyof typeof templates>;
function isOriginal(topic:Topic):topic is OriginalTopic {
  return !Object.hasOwn(templates,topic);
}
type Example = [string, string, string, string];
function set(hint: string, ...cases: [Example, Example, Example, Example]): [RevisitSituation, Revisits] {
  const [first, ...later] = cases;
  return [practiceCard(hint, first), reminders(hint, ...later)];
}
// Un nouvel essai garde le geste à apprendre et change les données. Le lien
// n'est affiché qu'après les deux solutions. Aucun créneau supplémentaire.
type Alternatives = [string, Example, Example, Example];
const alternatives: Record<OriginalTopic, Alternatives> = {
  'Les chaînes de montagnes': [
    'Situe un pays traversé par la chaîne, puis retrouve son continent.',
    ['Sur quel continent se trouvent les Andes ?', 'En Amérique du Sud', 'En Europe', 'Les Andes passent notamment par le Pérou et le Chili.'],
    ['Tu traverses le nord de l’Italie. Quelle chaîne borde le pays au nord ?', 'Les Alpes', 'Les Rocheuses', 'Les Alpes passent par le nord de l’Italie.'],
    ['Tu suis les sommets de l’ouest du Canada aux États-Unis. Quelle chaîne relie ces pays ?', 'Les Rocheuses', 'Les Andes', 'Les Rocheuses traversent l’ouest de l’Amérique du Nord.']],
  'Les déserts chauds et froids': [
    'Vérifie la quantité de pluie ou de neige, puis la température.',
    ['Quel désert chaud couvre une partie de l’Algérie ?', 'Le Sahara', 'L’Antarctique', 'Le Sahara s’étend sur plusieurs pays du nord de l’Afrique.'],
    ['Quel indice permet de reconnaître un désert, même froid ?', 'Il neige ou pleut très peu.', 'Le sol est toujours couvert de sable.', 'Un désert se reconnaît à la rareté des précipitations.'],
    ['Sur une île très chaude, il pleut beaucoup chaque semaine. Est-ce un désert ?', 'Non', 'Oui', 'Il y a trop de précipitations pour parler de désert.']],
  'Cultiver en terrasses': [
    'Cherche comment une marche modifie la pente et le trajet de l’eau.',
    ['Après une averse, que retient un muret au bord du champ ?', 'La terre du champ', 'Les nuages', 'Le muret limite la perte de terre quand l’eau descend.'],
    ['Sur une pente nue, que risque de faire une forte pluie ?', 'Entraîner le sol', 'Aplatir toute la montagne', 'L’eau qui descend peut emporter la terre de la pente.'],
    ['Un viticulteur a créé des bandes horizontales étagées sur sa colline. Comment les appelle-t-on ?', 'Des terrasses', 'Des vallées', 'Chaque bande forme une marche où poussent les vignes.']],
  'Se déplacer au Groenland': [
    'Avant de choisir un véhicule, vérifie les passages disponibles.',
    ['Le ferry est annulé. Deux villages côtiers n’ont ni route ni piste d’atterrissage. Quel véhicule peut franchir la baie ?', 'Un hélicoptère', 'Un autocar', 'L’hélicoptère peut survoler la baie et se poser sans piste.'],
    ['Quelle surface convient aux patins d’un traîneau ?', 'Un chemin enneigé', 'La mer libre', 'Les patins glissent sur la neige.'],
    ['Pas de piste d’atterrissage ni de route entre deux ports. La mer est libre. Comment les relier ?', 'En bateau', 'En voiture', 'Les ports permettent le trajet par la mer.']],
  'La médiatrice et les distances': [
    'Compare les deux distances au point de la médiatrice avant de calculer.',
    ['K est sur la médiatrice de [UV]. KU mesure 6 cm. Combien mesure KV ?', '6 cm', '12 cm', 'K est à la même distance de U et de V.'],
    ['JA et JB mesurent chacun 5 cm. J est-il sur la médiatrice de [AB] ?', 'Oui', 'Non', 'Un point à égale distance de A et B est sur la médiatrice de [AB].'],
    ['I est sur la médiatrice de [XY]. IX mesure 4 cm. Quelle est la longueur du trajet X → I → Y ?', '8 cm', '4 cm', 'IX et IY mesurent chacun 4 cm. Leur somme vaut 8 cm.']],
  'Les liens de parenté en anglais': [
    'Pars de toi et suis les liens de famille une génération à la fois.',
    ['Comment présentes-tu le frère de ta mère ?', 'He is my uncle.', 'He is my grandfather.', 'Le frère de ta mère est ton oncle.'],
    ['Quel mot anglais désigne ta grand-mère ?', 'Grandmother', 'Mother', 'Ta grand-mère est la mère de ton père ou de ta mère.'],
    ['“He is my father’s father.” Qui est-il pour moi ?', 'My grandfather', 'My brother', 'Le père de ton père est ton grand-père.']],
  'Les possessifs his et her': [
    'Repère la personne à qui appartient l’objet, même si l’objet change.',
    ['“Tom is my brother. … bag is red.” Quel mot renvoie à Tom ?', 'His', 'Her', 'Pour parler du sac de Tom, on dit « his bag ».'],
    ['“My brother loves … cat.” Le chat appartient à mon frère. Quel mot manque ?', 'his', 'her', 'Le possessif renvoie à « my brother ». On dit « his cat ».'],
    ['Mia et Tom jouent au ballon. Tom reprend le sien. Complète « Tom takes … ball. »', 'his', 'her', 'Le ballon est à Tom. On dit « his ball ».']],
  'Le présent simple à la troisième personne': [
    'Trouve le sujet puis regarde si le verbe doit prendre un s.',
    ['Traduis « Elle joue le samedi ».', 'She plays on Saturdays.', 'She play on Saturdays.', 'Avec « she », le verbe prend un s.'],
    ['Complète avec le verbe « read ». « She … at home. »', 'reads', 'read', 'Avec she, le verbe read prend un s.'],
    ['“My brother … every day.” Quelle forme de « jouer » convient ?', 'Plays', 'Play', '« My brother » peut être remplacé par « he ». Le verbe prend un s.']],
  'Croiser une ligne et une colonne': [
    'Trouve le bon moment avant de comparer les valeurs.',
    ['Nice | Matin 13 °C | Soir 17 °C. Quelle température le matin ?', '13 °C', '17 °C', 'La première mesure correspond au matin.'],
    ['Dijon | Matin 3 °C | Soir 9 °C. Quelle température le soir ?', '9 °C', '3 °C', 'La seconde mesure correspond au soir.'],
    ['Mardi | Matin 8 °C | Soir 13 °C. De combien la température a-t-elle augmenté ?', '5 °C', '21 °C', 'On retire 8 à 13 pour trouver l’écart.']],
};

// Des phrases fermées, relues et complètes. On change le sujet en gardant
// le verbe visible pour isoler l'accord. Les indices ne contiennent pas le corrigé.
const verbs = [
  ['joue','play','plays'], ['dessine','draw','draws'], ['lit','read','reads'],
  ['chante','sing','sings'], ['nage','swim','swims'], ['court','run','runs'],
  ['marche','walk','walks'], ['danse','dance','dances'], ['saute','jump','jumps'],
  ['dort','sleep','sleeps'], ['parle','speak','speaks'], ['mange','eat','eats'],
  ['écrit','write','writes'], ['travaille','work','works'], ['aime','like','likes'],
] as const;
function verbExample(index:number,subject:string,plural=false):Example {
  const [,base,third]=verbs[index%verbs.length];
  const complement=base==='like' ? ' music' : '';
  return ['Complète avec le verbe « '+base+' ». « '+subject+' …'+complement+' every day. »',
    plural ? base : third, plural ? third : base,
    plural ? 'Avec « '+subject+' », il y a plusieurs personnes. On écrit « '+base+' ».' :
      '« '+subject+' » désigne une seule personne. On écrit « '+third+' ».'];
}

function verbSeries(slot:number):[RevisitSituation,Revisits] {
  const hint='Qui fait cette action ? Cherche si le sujet désigne une ou plusieurs personnes.';
  const pair=(a:Example,b:Example)=>({...practiceCard(hint,a),
    retry:{...practiceCard(hint,b),link:'Le verbe change selon le sujet. Vérifie sa terminaison.'}});
  return [practiceCard(hint,verbExample(slot+2,'He')),[
    pair(verbExample(slot+3,'She'),verbExample(slot+4,'He')),
    pair(verbExample(slot+5,'They',true),verbExample(slot+6,'My friends',true)),
    pair(verbExample(slot+7,'My brother'),verbExample(slot+8,'My sisters',true)),
  ]];
}

export function subjectSeries(topic: Topic, prompt='', rotation=0): [RevisitSituation, Revisits] {
  if (topic==='Le présent simple à la troisième personne') {
    const index=/\(read\)/iu.test(prompt) ? 2 : verbs.findIndex(([fr])=>prompt.toLowerCase().includes(' '+fr));
    const slot=(Math.max(index,0)+rotation)%verbs.length;
    if (slot) return verbSeries(slot);
  }
  if (!isOriginal(topic)) return disciplineSeries(topic);
  const [flash, cards] = baseSeries(topic);
  const [link, ...others] = alternatives[topic];
  return [flash,cards.map((card,i) => ({
    ...card, retry:{...practiceCard(card.hint!,others[i]),link},
  }))];
}

function baseSeries(topic: OriginalTopic) {
  switch (topic) {
    case 'Les chaînes de montagnes':
      return set('Pense à un pays que cette chaîne traverse.',
        ['Quelle chaîne traverse le Népal ?', 'L’Himalaya', 'Les Alpes', 'Le Népal se trouve en Asie, dans l’Himalaya.'],
        ['Sur quel continent se trouvent les Rocheuses ?', 'En Amérique du Nord', 'En Amérique du Sud', 'Les Rocheuses traversent le Canada et les États-Unis.'],
        ['Tu pars en Suisse. Quelle chaîne peux-tu traverser ?', 'Les Alpes', 'Les Andes', 'La Suisse se trouve en Europe, dans les Alpes.'],
        ['Tu suis les montagnes de l’ouest du Pérou au Chili. Lesquelles ?', 'Les Andes', 'Les Rocheuses', 'Le Pérou et le Chili sont en Amérique du Sud, le long des Andes.']);
    case 'Les déserts chauds et froids':
      return set('Distingue la quantité de pluie de la température.',
        ['Quel désert entoure le pôle Sud ?', 'L’Antarctique', 'Le Sahara', 'Le pôle Sud est en Antarctique, un désert froid.'],
        ['Quelle région est un désert chaud du nord de l’Afrique ?', 'Le Sahara', 'Le Groenland', 'Le Sahara est en Afrique. Le Groenland est une île arctique.'],
        ['Quel point commun ont les déserts polaires et chauds ?', 'Il y tombe peu de précipitations.', 'Il y fait toujours chaud.', 'Un désert reçoit très peu de pluie ou de neige.'],
        ['Un lieu très froid reçoit très peu de neige. Peut-il être désertique ?', 'Oui', 'Non', 'La rareté des précipitations compte, même quand il gèle.']);
    case 'Cultiver en terrasses':
      return set('Imagine le trajet de l’eau quand il pleut sur une pente.',
        ['Que gagne-t-on en créant des marches sur une pente ?', 'Des surfaces plus plates', 'Une montagne plus haute', 'Chaque marche offre un sol plus plat pour cultiver.'],
        ['À quoi sert le petit mur au bord d’une terrasse agricole ?', 'À retenir la terre', 'À accélérer le ruissellement', 'Le mur limite le départ de terre avec l’eau.'],
        ['Pourquoi une pente très raide rend-elle la culture difficile ?', 'L’eau peut emporter la terre.', 'Il ne pleut jamais en pente.', 'L’eau qui ruisselle peut entraîner le sol.'],
        ['Des rizières forment un escalier sur une colline. Quel aménagement reconnais-tu ?', 'Des terrasses', 'Des tunnels', 'Les terrasses créent des paliers pour les cultures.']);
    case 'Se déplacer au Groenland':
      return set('Pense aux obstacles entre deux villages éloignés.',
        ['Deux villages côtiers sans route et une mer libre. Quel moyen de transport choisir ?', 'Un bateau', 'Un bus', 'Le bateau relie les villages en passant par la mer.'],
        ['Pourquoi ne suffit-il pas de posséder une voiture pour passer entre deux villes isolées ?', 'Il faut une route.', 'La voiture ne roule que dans la neige.', 'Sans liaison routière, il faut changer de moyen de transport.'],
        ['Quel véhicule est adapté à une piste enneigée ?', 'Une motoneige', 'Un voilier', 'Les chenilles de la motoneige permettent de rouler sur la neige.'],
        ['La mer est gelée et les deux villes ont un aéroport. Quelle liaison reste possible par beau temps ?', 'L’avion', 'Un ferry ordinaire', 'L’avion peut franchir la mer gelée sans passer par la surface.']);
    case 'La médiatrice et les distances': {
      const length = (p:string,a:string,b:string,n:number):Example => [
        p+' est sur la médiatrice de ['+a+b+']. '+p+a+' mesure '+n+' cm. Combien mesure '+p+b+' ?',
        n+' cm',2*n+' cm','Un point de la médiatrice est à la même distance des deux extrémités.'];
      return set('Compare les deux distances avant de décider s’il faut les ajouter.',
        length('M','A','B',5),length('R','S','T',8),
        ['PA vaut 4 cm et PB vaut 6 cm. P est-il sur la médiatrice de [AB] ?', 'Non', 'Oui', 'Les distances aux extrémités sont différentes.'],
        ['O est sur la médiatrice de [CD]. OC vaut 6 cm. Quelle distance parcourt-on de C à D en passant par O ?', '12 cm', '6 cm', 'OC et OD mesurent chacun 6 cm. Le trajet mesure donc 12 cm.']);
    }
    case 'Les liens de parenté en anglais':
      return set('Pars du lien de famille et imagine les générations.',
        ['Comment dis-tu « mon oncle » ?', 'My uncle', 'My aunt', 'Uncle signifie oncle et aunt signifie tante.'],
        ['Comment présentes-tu la sœur de ton père ?', 'She is my aunt.', 'She is my cousin.', 'La sœur de ton père est ta tante.'],
        ['Ton grand-père se présente. Quel mot le désigne en anglais ?', 'Grandfather', 'Father', 'Grandfather désigne ton grand-père.'],
        ['“She is my mother’s mother.” Qui est-elle pour moi ?', 'My grandmother', 'My sister', 'La mère de ma mère est ma grand-mère.']);
    case 'Les possessifs his et her':
      return set('Le possessif dépend de la personne dont on parle.',
        ['“Anna is my sister. … bike is red.” Quel possessif renvoie à Anna ?', 'Her', 'His', 'Pour parler du vélo d’Anna, on écrit her bike.'],
        ['“Ben is my brother. … name is Ben.” Choisis le possessif pour Ben.', 'His', 'Her', 'Pour parler du prénom de Ben, on dit his name.'],
        ['“Lucy loves … father.” Quel mot signifie « son » si Lucy parle de son père ?', 'her', 'his', 'Le lien part de Lucy. On dit her father.'],
        ['Mia et Tom ont chacun un vélo. Mia prend le sien. Complète « Mia takes … bike. »', 'her', 'his', 'Le vélo est à Mia. On dit « her bike ».']);
    case 'Le présent simple à la troisième personne':
      return set('Trouve le sujet. Est-ce une personne ou plusieurs ?',
        ['Traduis « Il court tous les jours ».', 'He runs every day.', 'He run every day.', 'Au présent simple, on ajoute un s à run avec he.'],
        ['Traduis « Il lit le soir ».', 'He reads in the evening.', 'He read in the evening.', 'Le sujet he demande reads.'],
        ['Complète avec le verbe « play ». « They … football every day. »', 'play', 'plays', 'Avec they, le verbe reste à la base verbale.'],
        ['Complète avec le verbe « walk ». « My sister … to school. »', 'walks', 'walk', 'My sister peut être remplacé par she. On écrit walks.']);
    case 'Croiser une ligne et une colonne': {
      const reading = (city:string,a:number,b:number,evening:boolean):Example => [
        city+' | Matin '+a+' °C | Soir '+b+' °C. Quelle température '+(evening?'le soir':'le matin')+' ?',
        (evening?b:a)+' °C',(evening?a:b)+' °C','Le matin correspond à la première valeur et le soir à la seconde.'];
      return set('Repère le nom puis le moment de la mesure.',reading('Lille',8,12,true),reading('Lyon',9,14,false),
        reading('Paris',6,10,true),['Lundi | Matin 4 °C | Soir 11 °C. De combien la température a-t-elle augmenté ?', '7 °C','15 °C','On calcule la différence entre les deux valeurs, 11 moins 4.']);
    }
  }
}

// L'activité illustrée conserve sa propre correction. Un rappel différé doit
// pouvoir être résolu même si le dessin ou la manipulation n'est plus là.
export function autonomousSeries(question: string): Revisits | undefined {
  const q = question.trim().replaceAll("'", '’');
  if (/^dans quelle chaîne se trouvent les plus hauts sommets du monde\s*\?$/iu.test(q))
    return subjectSeries('Les chaînes de montagnes')[1];
  if (/^quels moyens de transport utilise-t-on au Groenland\s*\?$/iu.test(q))
    return subjectSeries('Se déplacer au Groenland')[1];
  if (/^que fait une (?:DEL|diode électroluminescente) branchée à l’envers\s*\?$/iu.test(q))
    return reminders('Pense au sens dans lequel le courant peut traverser une diode.',
      ['Dans un petit circuit à pile, une DEL s’allume. On inverse la DEL. Que se passe-t-il ?', 'Elle s’éteint.', 'Elle brille plus fort.', 'Dans ce sens, la DEL bloque le courant.'],
      ['Une DEL laisse-t-elle passer le courant dans les deux sens dans un montage à pile ?', 'Non', 'Oui', 'Une DEL est une diode. Elle laisse passer le courant dans un seul sens.'],
      ['Une DEL s’éteint quand le sens de la pile change. Que peux-tu vérifier ?', 'Le sens de la DEL', 'La couleur des fils', 'Inverser la pile change le sens du courant possible.']);
  if (/^comment s’appelle la différence de lumière entre le papier clair et la ligne sombre\s*\?$/iu.test(q))
    return reminders('Compare la lumière renvoyée par la ligne et par le fond.',
      ['Quel trait ressort le mieux sur une feuille blanche ?', 'Un trait noir', 'Un trait gris très clair', 'Le noir et le blanc créent un fort contraste.'],
      ['Un capteur reçoit moins de lumière sur la ligne que sur le papier. Quelle surface est plus sombre ?', 'La ligne', 'Le papier', 'À éclairage égal, la ligne renvoie moins de lumière.'],
      ['Un robot suit une piste noire. Quelle modification réduit le contraste ?', 'Un fond gris foncé', 'Un fond blanc', 'Les deux surfaces sombres se ressemblent davantage.']);
}

function reminders(hint: string, ...cases: [Example, Example, Example]): Revisits {
  return cases.map(item => practiceCard(hint, item));
}

function practiceCard(hint: string, [question, answer, wrong, explanation]: Example) {
  return { question, answer, explanation, hint, distractors: [{ answer: wrong, feedback: hint }] };
}
