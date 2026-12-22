import type { Revisits, RevisitSituation } from './discovery';

type Example = [question:string,answer:string,wrong:string,why:string];
type Template = {subject:string; match:RegExp; hint:string; link:string;
  cases:[Example,Example,Example,Example,Example,Example,Example]};

// Questions autonomes et relues. La sélection exige à la fois la matière et une
// consigne complète. Ne pas deviner le contenu d’une image ou d’un document absent.
export const templates = {
  'Les fleuves et les villes de France': {
    subject:'histoire_geo',match:/^(?:quel (?:est le )?fleuve (?:qui )?traverse (?:paris|lyon|nantes|rouen|tours)|donne le nom du fleuve qui traverse (?:paris|lyon|nantes|rouen|tours)|sur quel fleuve (?:est située|se situe) (?:paris|lyon|nantes|rouen|tours)|paris est traversée par quel fleuve)$/u,
    hint:'Situe la ville en France puis suis le fleuve vers la mer.',link:'Un même fleuve peut traverser plusieurs villes.',
    cases:[
      ['Quel fleuve passe à Rouen avant de rejoindre la Manche ?','La Seine','La Loire','La Seine passe par Paris puis Rouen avant la Manche.'],
      ['Quelle ville est sur la Seine, comme Rouen ?','Paris','Nantes','Paris et Rouen sont sur la Seine. Nantes est sur la Loire.'],
      ['Le Rhône traverse quelle ville au confluent de la Saône ?','Lyon','Tours','Le Rhône et la Saône se rejoignent à Lyon.'],
      ['Sur quel fleuve se situe Nantes ?','La Loire','La Seine','La Loire passe à Nantes avant de rejoindre l’Atlantique.'],
      ['Quel fleuve passe à Tours puis à Nantes ?','La Loire','Le Rhône','La Loire traverse Tours puis Nantes.'],
      ['Tu suis la Seine vers la mer depuis Paris. Quelle ville peux-tu atteindre ?','Rouen','Lyon','Rouen se trouve en aval de Paris sur la Seine.'],
      ['Un bateau descend le Rhône depuis Lyon. Vers quelle mer va-t-il ?','La Méditerranée','La Manche','Le Rhône coule vers le sud et rejoint la Méditerranée.']
    ]
  },
  'Le verbe conjugué': {
    subject:'francais',match:/^(?:dans [«“"][^»”"\n]{3,88}[»”"],? quel (?:mot est le )?verbe(?: conjugué)?|(?:quel est le verbe|(?:repère|trouve|identifie|souligne) le verbe)(?: conjugué)? (?:dans |de )(?:la phrase )?[«“"][^»”"\n]{3,88}[»”"])$/u,
    hint:'Passe la phrase au futur. Quel mot change ?',link:'Changer le temps de la phrase aide à retrouver le verbe.',
    cases:[
      ['Dans « La souris court », quel est le verbe ?','court','souris','Au futur, la souris courra. Le mot « court » change.'],
      ['Trouve le verbe dans « Le train arrive ».','arrive','train','Demain, le train arrivera. Le verbe est « arrive ».'],
      ['Dans « Nous lisons ensemble », quel mot change avec le temps ?','lisons','ensemble','Au futur, nous lirons ensemble.'],
      ['Quel est le verbe dans « Les enfants jouent » ?','jouent','enfants','Hier, les enfants jouaient. Le verbe est « jouent ».'],
      ['Dans « Le lapin saute », trouve le verbe.','saute','lapin','Demain, le lapin sautera.'],
      ['Quel mot est le verbe dans « Ma sœur rit » ?','rit','sœur','Hier, ma sœur riait. Le verbe est « rit ».'],
      ['En passant de « Tu chantes » à « Tu chanteras », quel était le verbe au présent ?','chantes','chanteras','« Chantes » est au présent. « Chanteras » est au futur.']
    ]
  },
  'Le rôle du cœur': {
    subject:'svt',match:/^(?:quel organe|comment s’appelle l’organe qui) (?:propulse|pompe|fait circuler) le sang(?: dans (?:le|notre) corps(?: humain)?)?$/u,
    hint:'Cherche ce qui se contracte pour mettre le sang en mouvement.',link:'Le cœur agit comme une pompe dans la circulation du sang.',
    cases:[
      ['Quelle action du cœur pousse le sang dans les artères ?','Sa contraction','Son remplissage','En se contractant, le cœur chasse le sang vers les artères.'],
      ['À quel objet ressemble le cœur par son rôle ?','Une pompe','Un filtre','Le cœur pousse le sang dans les vaisseaux.'],
      ['Quel organe se contracte à chaque battement pour éjecter le sang ?','Le cœur','Le poumon','Le cœur est un muscle qui propulse le sang.'],
      ['Dans quel sens le sang circule-t-il dans les artères ?','Il quitte le cœur.','Il revient au cœur.','Les artères transportent le sang depuis le cœur.'],
      ['Les veines ramènent le sang vers quel organe ?','Le cœur','L’estomac','Le sang revient au cœur par les veines.'],
      ['Une maquette utilise des tuyaux et une pompe. Que représente la pompe ?','Le cœur','Les vaisseaux','Le cœur fait circuler le sang comme la pompe fait circuler l’eau.'],
      ['Que représentent les tuyaux dans un modèle de circulation avec une pompe ?','Les vaisseaux','Le cœur','Les vaisseaux transportent le sang propulsé par le cœur.']
    ]
  },
  'Les changements d’état de l’eau': {
    subject:'physique_chimie',match:/^(?:quel changement d’état transforme l’eau liquide en glace|quel est le nom du changement d’état quand un glaçon devient liquide|comment (?:s’appelle|appelle-t-on|nomme-t-on) le passage (?:de la glace à l’eau liquide|de l’état solide à l’état liquide))$/u,
    hint:'Repère l’état de départ puis celui d’arrivée.',link:'Le sens du changement permet de choisir son nom.',
    cases:[
      ['Un glaçon fond dans un verre. Quel changement a lieu ?','La fusion','La solidification','Le glaçon passe du solide au liquide. C’est la fusion.'],
      ['De l’eau gèle dans un bac. Comment nommer ce passage ?','La solidification','La fusion','L’eau liquide devient solide.'],
      ['Quel est l’état de départ lors de la fusion ?','Solide','Liquide','La fusion transforme un solide en liquide.'],
      ['La neige devient de l’eau au soleil. Quel mot décrit ce changement ?','Fusion','Évaporation','Les cristaux solides deviennent de l’eau liquide.'],
      ['Une flaque devient une plaque de glace. Quel changement reconnais-tu ?','Solidification','Fusion','L’eau passe de l’état liquide à l’état solide.'],
      ['Lequel de ces changements est une fusion ?','Un glaçon qui fond','De l’eau qui bout','Seul le glaçon passe de l’état solide à l’état liquide.'],
      ['Un lac gèle puis dégèle. Quel est le dernier changement ?','La fusion','La solidification','Au dégel, la glace redevient liquide.']
    ]
  },
  'La transmission du vélo': {
    subject:'technologie',match:/^(?:sur un vélo, quelle pièce entraîne le pignon arrière depuis le pédalier|quelle pièce (?:d’un|du) vélo transmet (?:la rotation|le mouvement) du pédalier au pignon(?: arrière)?)$/u,
    hint:'Suis le mouvement depuis les pédales jusqu’à la roue arrière.',link:'La chaîne relie le plateau du pédalier au pignon arrière.',
    cases:[
      ['Sur un vélo à chaîne, quelle pièce entraîne la chaîne quand tu pédales ?','Le plateau','La selle','Le plateau tourne avec le pédalier et entraîne la chaîne.'],
      ['Quelle pièce dentée la chaîne entraîne-t-elle à l’arrière ?','Le pignon','Le guidon','La chaîne entraîne le pignon de la roue arrière.'],
      ['Sur un vélo à chaîne, que transmet la chaîne ?','Un mouvement','Un signal lumineux','La chaîne transmet le mouvement du plateau au pignon.'],
      ['Quelle pièce relie le plateau et le pignon sur un vélo à chaîne ?','La chaîne','Le câble de frein','Les maillons de la chaîne prennent appui sur les dents.'],
      ['Quelle pièce du vélo porte les dents qui entraînent la chaîne à l’avant ?','Le plateau','La pédale','Les pédales font tourner le plateau denté.'],
      ['La chaîne du vélo a déraillé. Pourquoi pédaler ne suffit-il plus ?','Le mouvement ne passe plus au pignon.','Le guidon est bloqué.','La liaison entre le plateau et le pignon est interrompue.'],
      ['Le plateau tourne mais la chaîne est cassée. Le pédalier peut-il encore entraîner la roue ?','Non','Oui','La chaîne cassée ne peut plus entraîner le pignon.']
    ]
  },
  'La devise de la République française': {
    subject:'emc',match:/^(?:(?:quels sont les trois mots de la|quelle est la) devise de la république française|cite(?:, dans l’ordre,)? les trois mots de la devise française)$/u,
    hint:'Pense aux trois mots que tu peux lire sur le fronton des mairies.',link:'Chacun des trois mots de la devise exprime une valeur.',
    cases:[
      ['Complète la devise française. « Liberté, Égalité, … »','Fraternité','Solidarité','Le troisième mot de la devise est « Fraternité ».'],
      ['Quel mot ouvre la devise de la République française ?','Liberté','Égalité','La devise commence par « Liberté ».'],
      ['Entre Liberté et Fraternité, quel mot manque ?','Égalité','Justice','Le mot du milieu est « Égalité ».'],
      ['Quel mot de la devise évoque l’entraide ?','Fraternité','Liberté','La fraternité invite à être solidaire des autres.'],
      ['Quel mot de la devise rappelle que la loi est la même pour tous ?','Égalité','Fraternité','L’égalité garantit les mêmes droits devant la loi.'],
      ['Pouvoir exprimer une opinion dans le respect des autres illustre surtout quelle valeur ?','La liberté','La fraternité','La liberté d’expression permet de donner son opinion.'],
      ['Une classe se mobilise pour aider une autre classe. Quelle valeur de la devise illustre cette solidarité ?','La fraternité','L’égalité','La fraternité s’exprime par l’entraide.']
    ]
  },
  'Les noms d’animaux et leurs articles en espagnol': {
    subject:'espagnol',match:/^(?:traduis (?:en espagnol )?[«“"]le chat[»”"](?: en espagnol)?|comment dit-on [«“"]le chat[»”"] en espagnol)$/u,
    hint:'Regarde le genre et le nombre du nom.',link:'L’article défini s’accorde avec le nom.',
    cases:[
      ['Comment dit-on « le chien » en espagnol ?','el perro','el gato','El perro désigne le chien. El gato désigne le chat.'],
      ['Quel article défini accompagne « gata » au féminin singulier ?','la','el','On dit « la gata », la chatte.'],
      ['Comment écrire « le chat » en espagnol ?','el gato','la gato','Gato est masculin singulier. Il faut « el ».'],
      ['Quel article défini précède « casa », un nom féminin singulier ?','la','el','On dit « la casa », la maison.'],
      ['Quel article défini complète « … perro » au masculin singulier ?','el','la','Perro est masculin. On dit « el perro ».'],
      ['Quel groupe désigne un chat mâle en espagnol ?','el gato','la gata','El gato désigne ici le mâle et la gata la femelle.'],
      ['Quel groupe désigne une chienne en espagnol ?','la perra','el perro','Le féminin de perro est perra et son article est la.']
    ]
  }
} satisfies Record<string,Template>;

export function disciplineTopic(subject:string,prompt:string) {
  const clean=prompt.normalize('NFC').toLowerCase().replace(/'/gu,'’').trim()
    .replace(/[.?]+$/u,'').replace(/\s+/gu,' ').replace(/\s*([«“])\s*/gu,' $1').replace(/\s*([»”])/gu,'$1').trim();
  return (Object.keys(templates) as (keyof typeof templates)[]).find(k=>{
    const t=templates[k];
    return t.subject===subject && t.match.test(clean);
  });
}

export function disciplineSeries(topic:keyof typeof templates):[RevisitSituation,Revisits] {
  const {hint,link,cases}=templates[topic];
  const make=([question,answer,wrong,explanation]:Example):RevisitSituation=>({
    question,answer,explanation,hint,distractors:[{answer:wrong,feedback:hint}],
  });
  const [flash,...rows]=cases;
  return [make(flash),[0,2,4].map(i=>({...make(rows[i]),retry:{...make(rows[i+1]),link}}))];
}
