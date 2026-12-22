import { readMapQuestion, normalizeMapLabel } from './map-question';
import { readPassageQuote, type StudySupport } from './study-support';
import { isTablePlaceholder, readTableCell, type StudyTableData } from './study-table';

const clean = (s: string) => s.normalize('NFC').trim().replace(/\s+/gu, ' ').replace(/\.$/u, '').trim();
const fold = (s: string) => normalizeMapLabel(clean(s));
const noun = (s: string) => fold(s).replace(/^(?:les? |la |des |une? |l’)/u, '');

type Reading = {
  expected: string;
  choices: string[];
  normalize: (s: string) => string;
  hint: string;
  topic?: 'mountains' | 'terraces' | 'routes' | 'bisector' | 'possessive' | 'family' | 'table';
  alternative?: string[];
  numeric?: boolean;
  // Pour une somme écrite, contrôler aussi le raisonnement, pas seulement la dernière valeur.
  path?: { first: string; middle: string; last: string; leg: string };
  location?: string;
};

// N'accepter que des chaînes identifiées et situées de manière cohérente.
// La zone sert à vérifier une étiquette connue, jamais à deviner un continent.
const ranges: [string, string, number, number, number, number][] = [
  ['andes', 'amérique du sud', -81, -62, -56, 11],
  ['rocheuses', 'amérique du nord', -135, -103, 32, 63],
  ['alpes', 'europe', 5, 17, 43, 49],
  ['himalaya', 'asie', 73, 98, 26, 37],
];

function relatives(prompt: string, table: StudyTableData): Reading | undefined {
  const who = fold(prompt).match(/^tu es (\p{L}+)\. écris en anglais la phrase qui présente (\p{L}+)$/u);
  if (!who || table.columns.length !== 2 || fold(table.columns[1]) !== 'qui est-ce pour ' + who[1] + ' ?') return;
  const rows = table.rows.filter(r => fold(r[0]) === who[2]);
  if (rows.length !== 1) return;
  const family = new Map([['tante','aunt'],['oncle','uncle'],['père','father'],['mère','mother'],['frère','brother'],
    ['sœur','sister'],['grand-père','grandfather'],['grand-mère','grandmother']]);
  const word = family.get(fold(rows[0][1].split(',')[0]).replace(/^s(?:a|on) /u, ''));
  if (!word) return;
  const name = rows[0][0];
  return { topic: 'family', expected: name + ' is my ' + word + '.', choices: [...family.values()].map(w=>name+' is my '+w),
    normalize: s => fold(s).replace(/^(\p{L}+)’s my /u, '$1 is my '),
    alternative: ['My ' + word + ' is ' + name],
    hint: 'Parle comme le personnage. Trouve le lien de famille dans le tableau et utilise « my ».' };
}

// Un déterminant possessif doit renvoyer à un seul possesseur explicite.
export function possessive(prompt: string): Reading | undefined {
  const gap = fold(prompt).match(/^écris le petit mot qui manque\s*:\s*«\s*(\p{L}+) is my (father|mother|grandmother|grandfather|brother|sister)\. (?:…|\.{3}) (?:sister|brother|husband|wife|son|daughter) is \p{L}+\.\s*»$/u);
  if (!gap) return;
  return { topic: 'possessive', expected: /^(?:father|grandfather|brother)$/u.test(gap[2]) ? 'His' : 'Her',
    choices: ['his','her','my','your','he','she','their','its'], normalize: fold,
    hint: 'De qui parles-tu dans la première phrase ? Choisis le possessif qui renvoie à cette personne.' };
}

function tableReading(prompt: string, support: StudySupport, data: StudyTableData): Reading | undefined {
  const target = prompt.match(/^(?:dans le tableau,? )?(?:lis|relève|recopie) (?:la valeur |la case )?(?:à la )?ligne «\s*([^»]+?)\s*»,? (?:et )?(?:à la )?colonne «\s*([^»]+?)\s*»[.?]?$/iu);
  const label = data.double_entry?.value_label ?? '';
  const celsius = /température/iu.test(label) && /(?:°\s*C|degrés(?: Celsius)?)\s*\)?$/iu.test(label);
  const temp = celsius && fold(prompt).match(/^quelle température (?:fait-il|a-t-on relevée) à (.+?) (?:le |la |à )?([^?]+?)\s*\?$/u);
  let row = target?.[1], column = target?.[2];
  if (!target && temp) {
    const matches = data.rows.flatMap(r => data.columns.slice(1).filter(c => {
      const phrase = fold(r[0]) + ' ';
      return ['', 'le ', 'la ', 'à '].some(det => phrase + det + fold(c) === fold(prompt).replace(/^.*? à /u,'').replace(/\s*\?$/u,''));
    }).map(c => [r[0],c]));
    if (matches.length !== 1) return;
    [row, column] = matches[0];
  }
  if (!row || !column) return;
  const cell = readTableCell(data, row, column, support.glossary);
  if (!cell || isTablePlaceholder(cell.value) || cell.meaning) return;
  // Ne retirer que les repères exacts de la question. Une autre ville ou un
  // autre moment rendent la réponse ambiguë, même avec la bonne température.
  const places = ['', 'le ', 'la ', 'à '].map(det => 'à ' + fold(row) + ' ' + det + fold(column));
  const normalize = celsius ? (v: string) => {
    let text = fold(v);
    for (const where of places) {
      if (text.startsWith(where + ', ') || text.startsWith(where + ' il fait ')) {
        text = text.slice(where.length).replace(/^,? /u, '');
        break;
      }
      if (text.endsWith(' ' + where)) {
        text = text.slice(0, -where.length - 1);
        break;
      }
    }
    return text.replace(/^il fait /u,'').replace(/\s*(?:°\s*c?|degrés?(?: celsius)?)$/u,'')
      .replace(',', '.').replace(/^(-?\d+)\.0+$/u,'$1');
  } : clean;
  return { topic: 'table', expected: cell.value, choices: data.rows.flatMap(r => r.slice(1)), normalize,
    location: 'ligne « ' + row + ' », colonne « ' + column + ' »',
    hint: 'Suis la ligne « ' + row + ' » jusqu’à la colonne « ' + column + ' ».' };
}

function pathLength(prompt: string, passage: string): Reading | undefined {
  const path = prompt.match(/^Calcule la longueur du trajet ([A-Z])\s*→\s*([A-Z])\s*→\s*([A-Z]),? en cm[.]?$/u);
  const proof = passage.trim().match(/^\((\w)\) est la médiatrice de \[([A-Z])([A-Z])\]\. ([A-Z]) est sur \(\1\)\. On a mesuré ([A-Z])([A-Z]) = (\d{1,4}(?:[.,]\d{1,2})?) cm\.$/u);
  if (!path || !proof || new Set(path.slice(1)).size !== 3) return;
  const [,a,k,b] = path;
  const [, ,p,q,r,x,y,n] = proof;
  if (r !== k || ![p+q,q+p].includes(a+b) || ![a+k,k+a,b+k,k+b].includes(x+y)) return;
  const hundredths = Math.round(Number(n.replace(',','.'))*100);
  if (!hundredths) return;
  const total = 2*hundredths/100;
  const normalize = (s: string) => {
    const val = clean(s).match(/^(\d+(?:[,.]\d{1,5})?)\s*(mm|cm|m)?$/u);
    if (!val) return '';
    const number = Number(val[1].replace(',','.'));
    const cm = number*(val[2]==='mm' ? 0.1 : val[2]==='m' ? 100 : 1);
    return Number.isFinite(cm) ? cm.toFixed(7) : '';
  };
  return { topic:'bisector', expected:String(total).replace('.',',')+' cm', choices:[], normalize, numeric:true,
    path: { first:a, middle:k, last:b, leg:n },
    hint:k+' est sur la médiatrice. Compare les distances '+k+a+' et '+k+b+', puis additionne les deux parties du trajet.' };
}

export function documentCheck(instruction: string, support?: StudySupport): Reading | undefined {
  if (!support || support.companion) return;
  const prompt = instruction.trim();
  const data = support.content;
  if (data.type === 'map') {
    const region = fold(prompt).match(/^(?:sur la carte,? )?quelle chaîne de montagnes se (?:trouve|situe) en (.+?)\s*\?$/u);
    if (region && data.base === 'world') {
      const locations = data.places.map(place => ranges.find(([name,,w,e,s,n]) =>
        noun(place.label) === name && place.lon >= w && place.lon <= e && place.lat >= s && place.lat <= n));
      const matches = locations.filter(loc => loc?.[1] === region[1]);
      if (matches.length !== 1 || locations.includes(undefined)) return;
      return {topic:'mountains', expected:data.places[locations.indexOf(matches[0])].label,
        choices:data.places.map(p=>p.label), normalize:s=>noun(fold(s)
          .replace(/^(?:ce sont|c’est|il s’agit de|la réponse est) /u,'')
          .replace(/^(?:la )?(?:cordillère|chaîne) (?:des |de |de l’)/u,'')), hint:'Repère le continent demandé. Lis le nom de la chaîne sur ce continent.'};
    }
    const map = readMapQuestion(prompt, support);
    if (!map || map.message || map.reading.matches.length !== 1) return;
    const type = map.reading.kind;
    const choices = type === 'places' ? data.places.map(place => place.label) :
      type === 'flow' ? (data.flows ?? []).map(f => f.meaning) : Object.values(data.legend ?? {}).filter(Boolean);
    return { expected: map.reading.matches[0], choices, normalize: (s: string) => normalizeMapLabel(clean(s)),
      hint: type === 'places' ? 'Compare les positions des points et regarde la légende.' : 'Suis le symbole jusqu’à sa légende.' };
  }
  if (data.type === 'table') return possessive(prompt) ?? relatives(prompt,data) ?? tableReading(prompt,support,data);
  if (data.type === 'text') {
    const path = pathLength(prompt, data.passage);
    if (path) return path;
    if (/^comment appelle-t-on ces champs plats taillés en marches dans la montagne\s*\?$/iu.test(prompt) &&
        /marches/iu.test(data.passage) && /champ plat/iu.test(data.passage))
      return {topic:'terraces',expected:'des terrasses',alternative:['terrasse','cultures en terrasses','champs en terrasses'],
        choices:['rizières','digues','polders'],normalize:s=>noun(fold(s)
          .replace(/^(?:ce sont|ces champs s’appellent|on les appelle|les habitants ont aménagé) /u,'')),hint:'Les marches retiennent la terre. Quel nom donne-t-on à ces champs en gradins ?'};
    if (/^d[’']après le texte, que manque-t-il pour circuler entre les villes du Groenland\s*\?$/iu.test(prompt) &&
        /(?:aucune route|pas de routes)/iu.test(data.passage))
      return {topic:'routes',expected:'des routes',alternative:['route','routes entre les villes'],choices:['bateaux','avions','motoneiges'],
        normalize:s=>noun(fold(s).replace(/^il (?:manque|n’y a (?:presque )?pas de) /u,'')),hint:'Cherche dans le texte ce qui manque entre les villes. Quel chemin relie habituellement deux villes ?'};
    const target = prompt.match(/^(?:cite|recopie) (la ligne|le vers) (\d{1,4})(?: du (?:texte|poème))?[.]?$/iu);
    const quote = target && readPassageQuote(data, Number(target[2]));
    if (!quote || (quote.unit === 'verse') !== (target[1].toLowerCase() === 'le vers')) return;
    return { expected: quote.text, choices: data.passage.split(/\r?\n/u).filter(Boolean),
      normalize: (v: string) => clean(clean(v).replace(/^«\s*|\s*»$/gu, '')),
      hint: 'Cherche le numéro dans la marge. Vérifie le premier et le dernier mot de la ligne.' };
  }
}

export function isBlockedAnswer(answer: string) {
  return /^(?:je (?:ne )?sais pas|je (?:ne )?comprends pas|je bloque|aucune idée|jsp|\?+|i don['’]t know)[.!?]*$/iu.test(answer.trim());
}

// « Je ne sais pas » peut aussi être le texte demandé dans une traduction.
export function requestsHint(prompt:string,answer:string) {
  return isBlockedAnswer(answer) &&
    !/(?:traduis|traduire|recopie|répète|écris|comment dis-tu).*(?:je (?:ne )?sais pas|je (?:ne )?comprends pas|aucune idée|i don['’]t know)/iu.test(prompt);
}

function pathFeedback(task: Reading, path: NonNullable<Reading['path']>, answer: string) {
  const { first:a, middle:k, last:b, leg } = path;
  const text = clean(answer).replace(/^(?:la longueur (?:du trajet )?est (?:de )?|le trajet mesure |j[’']obtiens )/iu, '');
  const parts = text.split('=').map(s => s.trim());
  const symbolic = parts[0].replace(/\s/gu,'').toUpperCase().split('+');
  const first = [a+k,k+a], second = [b+k,k+b];
  if (symbolic.length === 2 && ((first.includes(symbolic[0]) && second.includes(symbolic[1])) ||
      (first.includes(symbolic[1]) && second.includes(symbolic[0])))) parts.shift();
  if (parts.length < 1 || parts.length > 2) return;
  const sum = parts[0].split('+').map(task.normalize);
  const target = task.normalize(task.expected);
  const method = leg + ' + ' + leg + ' = ' + task.expected;
  const wrong = { status:'erreur', source:'document', hint:task.hint, example:method } as const;
  if (sum.length === 2 && sum.every(Boolean)) {
    if (sum.some(value => value !== task.normalize(leg))) return { ...wrong,
      explanation:'Les deux parties du trajet doivent avoir la même longueur que le segment mesuré.' };
    if (parts.length === 1) return { status:'incomplet', source:'document', hint:'Calcule la somme et indique le résultat en cm.',
      explanation:'Tu as trouvé les deux bonnes longueurs.', example:method } as const;
  } else if (parts.length !== 1 || sum.length !== 1) return;
  const result = task.normalize(parts.at(-1)!);
  if (!result) return;
  if (result !== target) return { ...wrong, explanation:sum.length === 2
    ? 'Tu as les deux bonnes longueurs. Vérifie leur somme et son unité.' : 'Vérifie la longueur de tout le trajet.' };
  return { status:'solide', source:'document', hint:'', explanation:sum.length === 2
    ? 'Tu as additionné les deux longueurs égales et trouvé le bon résultat.'
    : 'Tu as trouvé la longueur des deux parties du trajet réunies.' } as const;
}

export function documentFeedback(task: Reading, answer: string) {
  if (isBlockedAnswer(answer)) return {
    status:'incomplet', source:'document', explanation:'Commençons par un indice.', hint:task.hint,
    example:task.path ? task.path.leg+' + '+task.path.leg+' = '+task.expected : task.expected,
  } as const;
  if (task.path) return pathFeedback(task, task.path, answer);
  const given = task.normalize(answer);
  if (!given) return;
  if ([task.expected,...(task.alternative??[])].some(s=>task.normalize(s)===given))
    return { status:'solide', source:'document', explanation:task.location ? 'Tu as trouvé la bonne case, '+task.location+'.' :
      task.topic==='bisector' ? 'Tu as trouvé la longueur des deux parties du trajet réunies.' :
      task.topic==='possessive' || task.topic==='family' ? 'La réponse correspond au lien de famille.' :
      'Tu as retrouvé la bonne information dans le document.', hint:'' } as const;
  if (task.numeric || task.choices.some(v=>v && task.normalize(v)===given)) return {
    status:'erreur',source:'document',explanation:task.numeric ? 'Vérifie la longueur de tout le trajet.' :
      'Vérifie ce que la question demande exactement.', example:task.expected,hint:task.hint } as const;
}
