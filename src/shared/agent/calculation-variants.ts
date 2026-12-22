import type { Revisits, RevisitSituation } from './discovery';

export const operations = ['Addition de deux entiers','Soustraction de deux entiers','Multiplication de deux entiers',
  'Division exacte','Addition de nombres décimaux','Priorité des parenthèses'] as const;
export const extendedOperations = ['Soustraction de nombres décimaux','Priorité de la multiplication','Addition de fractions'] as const;
type Operation = typeof operations[number] | typeof extendedOperations[number];
export function isArithmetic(topic?: string): topic is Operation {
  return operations.some(t => topic === t) || extendedOperations.some(t=>t===topic);
}

// Les seules données utilisées sont les opérandes de la consigne. Ni titre, ni réponse,
// ni horloge. Les mêmes cartes doivent pouvoir être relues et sonorisées sur le serveur.
function seedOf(prompt: string) {
  return (prompt.match(/\d+/gu) ?? []).reduce((value, part) => (value * 17 + Number(part) + Math.floor(Number(part)/8)) % 64, 0);
}

// Conserver la difficulté du calcul de départ, indépendamment de l’histoire
// qui l’habille. Pour une division on génère le quotient, puis le dividende.
type Level = {wideLeft:boolean; wideRight:boolean; hundreds:boolean; hundredsRight:boolean; carry:boolean; hundredths:boolean};
function levelOf(topic:Operation, prompt:string):Level|undefined {
  const values=prompt.match(/\d+(?:[.,]\d+)?/gu);
  if (!values || values.length<2) return;
  const [x,y]=values.map(n=>Number(n.replace(',','.')));
  const left=topic==='Division exacte' ? x/y : x;
  return {wideLeft:left>=10,wideRight:y>=10,hundreds:left>=100,hundredsRight:y>=100,
    carry:topic==='Soustraction de deux entiers' ? x%10<y%10 : x%10+y%10>=10,
    hundredths:values.some(n=>/[.,]\d{2}$/u.test(n))};
}

function situation(topic: Operation, seed: number, index: number, retry: boolean, level?:Level): RevisitSituation {
  const context = index === 3;
  const offset = (seed % 8) + index * 3 + (retry ? 2 : 0);
  let a = topic === 'Multiplication de deux entiers' || topic === 'Division exacte'
    ? 3 + offset % 9 : 11 + offset;
  let b = 2 + ((Math.floor(seed / 8) + index + (retry ? 1 : 0)) % 8);
  if (level && (topic==='Soustraction de deux entiers' || topic==='Addition de deux entiers')) {
    const subtract=topic==='Soustraction de deux entiers';
    // Les deux moitiés du tirage ne doivent pas se confondre après le modulo 4.
    const unitsOffset=offset+Math.floor(seed/32);
    const u=unitsOffset%4, v=5+(b%5);
    const tensA=level.wideLeft ? 10*(4+offset%6) : 0;
    const tensB=level.wideRight ? 10*(1+b%3) : 0;
    const start=level.hundreds ? (2+offset%7)*100 : 0;
    // Si les deux nombres sont à un chiffre, garder la soustraction positive.
    a=start+tensA+(subtract ? (level.carry ? u : 5+unitsOffset%5) : (level.carry ? 5+u : 1+u));
    b=tensB+(level.carry ? v : 1+b%4);
    if (level.hundredsRight) b+=100;
  }
  if (level && (topic==='Multiplication de deux entiers' || topic==='Division exacte')) {
    a=level.hundreds ? 102+offset*4 : level.wideLeft ? 12+offset : 2+offset%8;
    if (level.wideRight) b+=10;
  }
  const scale=level?.hundredths ? 100 : 10;
  // L’erreur plausible peut être au-dessus ou au-dessous du résultat.
  const mask=1+(seed*13+3)%14;
  const sign = Boolean((mask>>index)&1) === retry ? 1 : -1;
  const card = (question:string, value:number, error:number, explanation:string, hint:string, decimal=false) => {
    const format = (v:number) => decimal ? (v/scale).toFixed(scale===100 ? 2 : 1).replace('.',',') : String(v);
    return { question, answer:format(value), explanation, hint,
      distractors:[{answer:format(error),feedback:hint}] };
  };
  switch (topic) {
    case 'Soustraction de deux entiers':
      return card(context ? 'Un bus transporte '+a+' personnes. '+b+' descendent. Combien restent dans le bus ?' :
        'Tu as '+a+' billes. Tu en donnes '+b+'. Combien te reste-t-il de billes ?',
        a-b, a-b+sign, 'On enlève '+b+'. '+a+' − '+b+' = '+(a-b)+'. Vérifie en ajoutant '+b+' au résultat.',
        !level ? 'Compte à rebours à partir du nombre de départ.' :
          level.carry ? 'Échange une dizaine contre dix unités avant de soustraire.' :
          'Enlève les dizaines, puis les unités.');
    case 'Addition de deux entiers':
      return card(context ? 'Un bus transporte '+a+' passagers. '+b+' personnes montent. Personne ne descend. Combien y a-t-il de passagers ?' :
        'Il y a '+a+' billes rouges et '+b+' billes bleues. Combien de billes en tout ?',
        a+b, a+b+sign, 'On réunit les deux groupes. '+a+' + '+b+' = '+(a+b)+'.','Ajoute le deuxième groupe au premier.');
    case 'Division exacte':
      return card(context ? 'On range '+a*b+' places en '+b+' rangées identiques. Combien de places par rangée ?' :
        'Tu répartis '+a*b+' perles à parts égales dans '+b+' boîtes. Combien par boîte ?',
        a,a+sign, (a*b)+' ÷ '+b+' = '+a+'. En vérifiant, '+a+' × '+b+' = '+a*b+'.',
        'Cherche le nombre qui, multiplié par le nombre de groupes, donne le total.');
    case 'Multiplication de deux entiers':
      return card(context ? 'Une salle a '+a+' rangées de '+b+' places. Combien de personnes peuvent s’asseoir ?' :
        'Tu ranges '+a+' boîtes de '+b+' perles. Combien de perles en tout ?',
        a*b,(a+sign)*b, 'Il y a '+a+' groupes de '+b+'. '+a+' × '+b+' = '+a*b+'.',
        'Dessine un groupe pour chaque rangée ou chaque boîte.');
    case 'Addition de nombres décimaux': {
      if (scale===100) {
        a=a*10+1+offset%9;
        b=(b+6)*10+1+b%9-6;
      }
      const decimal = (n:number) => (n/scale).toFixed(scale===100 ? 2 : 1).replace('.',',');
      const x=decimal(a), y=decimal(b+6);
      return card(context ? 'Un trajet comporte '+x+' km à pied et '+y+' km à vélo. Combien de kilomètres en tout ?' :
        'Un ruban mesure '+x+' m et un autre '+y+' m. Combien de mètres en tout ?',
        a+b+6,a+b+6+sign,x+' + '+y+' = '+decimal(a+b+6)+(scale===100 ? '. En centièmes, ' : '. En dixièmes, ')+a+' + '+(b+6)+' = '+(a+b+6)+'.',
        scale===100 ? 'Aligne les virgules et commence par les centièmes.' : 'Aligne les virgules. Additionne les dixièmes puis les unités.',true);
    }
    case 'Soustraction de nombres décimaux': {
      const x = (2+offset)*scale + (b%4);
      const y = scale + (b%5)+5;
      const show=(v:number)=>(v/scale).toFixed(scale===100 ? 2 : 1).replace('.',',');
      return card(context ? 'Une bouteille contient '+show(x)+' L. On verse '+show(y)+' L. Combien de litres reste-t-il ?' :
        'Calcule '+show(x)+' − '+show(y)+'.', x-y, x-y+sign,
        'Aligne les virgules. '+show(x)+' − '+show(y)+' = '+show(x-y)+'. Vérifie en additionnant '+show(x-y)+' et '+show(y)+'.',
        'Pose la soustraction en plaçant chaque chiffre sous celui du même rang.',true);
    }
    case 'Priorité de la multiplication': {
      const groups=2+(seed+index)%4;
      return card(context ? 'Tu as '+a+' perles et '+b+' sachets de '+groups+' perles. Combien de perles en tout ?' :
        'Calcule '+a+' + '+b+' × '+groups+'.', a+b*groups, (a+b)*groups,
        'Multiplie avant d’additionner. '+b+' × '+groups+' = '+(b*groups)+', puis '+a+' + '+(b*groups)+' = '+(a+b*groups)+'.',
        context ? 'Commence par les sachets.' : 'Commence par la multiplication.');
    }
    case 'Addition de fractions': {
      // La réponse est un nombre de parts. Aucune forme équivalente de la fraction n’est refusée.
      const den=3+offset%6;
      const parts=1+b%(den-1);
      const twice=2*den;
      const total=2*parts+1;
      return card(context ? 'Une bande a '+twice+' cases égales. Tu colories '+parts+'/'+den+' de la bande, puis encore 1/'+twice+'. Combien de cases sont coloriées ?' :
        'Complète le numérateur. '+parts+'/'+den+' + 1/'+twice+' = …/'+twice+'.',
        total,parts+1, parts+'/'+den+' = '+(2*parts)+'/'+twice+'. En ajoutant 1/'+twice+', tu obtiens '+total+'/'+twice+'.',
        'Multiplie par deux le haut et le bas de la première fraction.');
    }
    case 'Priorité des parenthèses':
      return card(context ? 'Chaque équipe réunit '+a+' enfants et '+b+' adultes. Combien de personnes pour 3 équipes ?' :
        'Calcule ('+a+' + '+b+') × 3.',
        (a+b)*3,sign < 0 ? a+b*3 : (a+b+1)*3,'On regroupe d’abord. ('+a+' + '+b+') × 3 = '+(a+b)+' × 3 = '+(a+b)*3+'.',
        'Additionne les deux nombres avant de multiplier par trois.');
  }
}

function operands(question:string) {
  return question.match(/\d+(?:[.,]\d+)?/gu)?.slice(0,2).map(n=>Number(n.replace(',','.'))).join('/');
}

function build(topic:Operation,seed:number,level?:Level):[RevisitSituation,Revisits] {
  const seen = new Set<string>();
  function fresh(index:number, previous?:RevisitSituation) {
    for (let delta=0; delta<64; delta++) {
      const item = situation(topic,(seed+delta)%64,index,!!previous,level);
      const key = operands(item.question)!;
      if (previous?.answer===item.answer || (level && seen.has(key))) continue;
      seen.add(key);
      return item;
    }
    throw new Error('Modèle de calcul sans variante distincte');
  }
  const pair=(i:number,link:string)=>{
    const main=fresh(i);
    return {...main,retry:{...fresh(i,main),link}};
  };
  return [fresh(0),[
    pair(1,'La même opération permet de répondre avec les nouvelles valeurs.'),
    pair(2,'Garde les étapes du premier calcul et change les nombres.'),
    pair(3,'Repère ce qui change dans les deux énoncés avant de calculer.'),
  ]];
}

export function previousCalculations(topic:Operation,prompt:string) {
  return build(topic,seedOf(prompt));
}

export function calculationSeries(topic:Operation,prompt:string,rotation=0) {
  const seed = (seedOf(prompt)+rotation)%64;
  const level = levelOf(topic,prompt);
  const result = build(topic,seed,level);
  // Deux formulations du même calcul ne constituent pas un nouveau défi.
  if (level && operands(result[0].question)===operands(prompt)) return build(topic,(seed+1)%64,level);
  return result;
}

// Vérifier le modèle complet avant d’attribuer un changement de contexte.
// Les séries des devoirs précédents restent utilisables sans les réécrire.
export function isCalculationSeries(topic: Operation, cards: Revisits) {
  for (const level of [levelOf(topic,cards[0].question),undefined]) for (let seed=0;seed<64;seed++) {
    if (situation(topic,seed,1,false,level).question!==cards[0].question) continue;
    const [,model]=build(topic,seed,level);
    if (model.every((c,i)=>c.question===cards[i].question && c.answer===cards[i].answer &&
        c.retry?.question===cards[i].retry?.question && c.retry?.answer===cards[i].retry?.answer)) return true;
  }
  return false;
}

/** Un autre chemin vers le résultat, uniquement pour une carte du générateur. */
export function subtractionSteps(question: string) {
  const [a,b] = (question.match(/\d+/gu) ?? []).map(Number);
  if (!(a>b && b>0)) return;
  const first = b>=10 && b%10 ? b-b%10 : a%10 && a%10<b ? a%10 : Math.floor(b/2);
  if (!first) return;
  return 'Enlève '+first+', puis '+(b-first)+'. '+a+' − '+first+' = '+(a-first)+'. '+(a-first)+' − '+(b-first)+' = '+(a-b)+'.';
}

export function additionalGuidance(topic?: string, cards?: Revisits) {
  if (topic!=='Soustraction de deux entiers' || !cards) return [];
  return cards.flatMap(c=>[c,c.retry].flatMap(item=>{
    const help = item && subtractionSteps(item.question);
    return help ? [help] : [];
  }));
}
