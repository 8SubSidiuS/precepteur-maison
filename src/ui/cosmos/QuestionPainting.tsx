import { skyQuestions } from './questionCatalogue';

export type Subject = keyof typeof skyQuestions;
type Art = (typeof skyQuestions)[Subject]['art'];

const sun = '<circle r="26" fill="#ffb252" stroke="#ffe0a2" stroke-width="4"/>';
const earth = '<circle r="30" fill="#3ba5c1"/><path d="M-25 -9Q-19 -28 0 -29L6 -18 -7 -12 0 -4 -7 2Z M-4 5L15 4 2 24Z" fill="#b9dda0"/><path d="M0 -30A30 30 0 0 1 0 30Q29 0 0 -30" fill="#0b233f" opacity=".65"/>';
const moon = '<circle r="15" fill="#e1dfd4"/><circle cx="-6" cy="-6" r="4" fill="#b6b7b7"/><circle cx="6" cy="3" r="6" fill="#c6c5c6"/>';
const spiral = '<g transform="scale(1 .52)"><path d="M0 0C48 -25 36 58 -12 46S-72 0 -47 -48M0 0C-48 25 -36 -58 12 -46S72 0 47 48" stroke="#89c3e7" stroke-width="8" fill="none" stroke-linecap="round"/><circle r="14" fill="#ffd28c"/></g>';
const at = (x:number,y:number,body:string,scale=1,angle=0) =>
  `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">${body}</g>`;
const arc = (cx:number,cy:number,rx:number,ry:number) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="#c1d9ec" stroke-width="1.8" stroke-dasharray="5 4"/>`;
const rays = '<path d="M49 44H126m-79 16h79M49 76H126" stroke="#ffe08b" stroke-width="2"/>';
const horizon = at(90,198,earth,4.2);
const tilt = '<path d="M0 -42V42" stroke="#ffe19c" stroke-width="2"/>';
const views: Record<Art,[string,string]> = {
  lunaison: [at(37,60,moon,1.42)+at(90,60,moon,1.42)+at(143,60,moon,1.42)+'<path d="M37 39a21 21 0 0 0 0 42ZM143 39a21 21 0 0 1 0 42Z" fill="#182f47"/>',
    'Observe la partie éclairée de la Lune. Au fil des nuits, sa forme apparente change.'],
  marees: ['<ellipse cx="70" cy="60" rx="53" ry="37" fill="#5086cd"/>'+at(70,60,earth)+at(151,60,moon),
    'Les deux bosses bleues montrent les marées, très exagérées ici. L’une fait face à la Lune, l’autre est à l’opposé.'],
  orbites: [arc(90,60,70,42)+at(55,60,sun,.75)+at(160,60,earth,.48),
    'Suis les pointillés. La planète change de direction tout au long de sa course autour du Soleil.'],
  terre: [at(44,68,sun)+horizon,'Regarde le bord de la Terre. Le Soleil disparaît derrière ce bord quand ton côté de la Terre tourne vers la nuit.'],
  ballon: [horizon+'<path d="M88 50V64" stroke="#f8dda3" stroke-width="2"/><rect x="83" y="62" width="10" height="9" fill="#f3cb8c"/><circle cx="88" cy="31" r="20" fill="#eb9170"/>',
    'Le ballon monte dans l’air. La couche d’air qui entoure la Terre devient moins dense avec l’altitude.'],
  fuseaux: [rays+at(24,60,sun,.75)+at(115,60,earth+ '<path d="M0 -30V30M0 -30Q-35 0 0 30M0 -30Q35 0 0 30" stroke="#e1f3ff" fill="none"/>',1.45),
    'Le Soleil est à gauche. Compare le côté de la Terre qui reçoit sa lumière et celui qui est dans la nuit.'],
  'orbite-lune': [arc(90,60,66,46)+at(90,60,earth)+at(156,60,moon),'La Lune tourne autour de la Terre. Les pointillés indiquent le trajet vu de biais.'],
  station: [horizon+at(86,39,'<path d="M-54 0H54" stroke="#fff" stroke-width="3"/><path d="M-50 -17H-14V17H-50ZM14 -17H50V17H14Z" fill="#649add" stroke="#cfe5ff"/><rect x="-7" y="-19" width="14" height="38" fill="#ffdda5"/>',1,-12),
    'Repère les panneaux solaires de chaque côté de la station. Elle avance assez vite pour rester en orbite.'],
  retour: [horizon+'<path d="M30 14Q120 28 142 87" stroke="#ffb973" stroke-width="3" stroke-dasharray="6 4" fill="none"/>'+at(104,40,'<path d="M-10 7V-7L12 0Z" fill="#fff3db"/>',1,34),
    'Suis la trajectoire orange. En traversant l’atmosphère, la capsule ralentit.'],
  bouclier: ['<path d="M45 68L72 32H108L135 68Q90 96 45 68" fill="#cbdde7"/><path d="M38 69Q90 112 142 69" fill="none" stroke="#ffa649" stroke-width="10" stroke-linecap="round"/>',
    'Le bord orange indique le bouclier thermique. Il protège la capsule de la chaleur pendant la rentrée.'],
  'eclipse-soleil': [rays+at(25,60,sun,.77)+at(143,60,earth,.89)+at(86,60,moon,.73),
    'La Lune se place entre le Soleil et la Terre. Son ombre peut atteindre une petite zone de la Terre.'],
  'eclipse-lune': [rays+at(25,60,sun,.77)+at(92,60,earth,.86)+'<circle cx="151" cy="60" r="14" fill="#d27353"/>',
    'La Terre se place entre le Soleil et la Lune. Dans l’ombre de la Terre, la Lune peut paraître rouge.'],
  saisons: [at(29,60,earth+tilt,.75,-23)+at(90,60,sun,.75)+at(151,60,earth+tilt,.75,-23),
    'Compare les deux positions de la Terre à six mois d’intervalle. Son axe garde la même inclinaison et pointe dans la même direction.'],
  cometes: [at(25,73,sun,.66)+'<path d="M89 59L164 18 98 67Z" fill="#9adff3"/><path d="M89 59Q122 81 171 58Q133 96 89 71Z" fill="#ffdb9a"/><circle cx="90" cy="65" r="11" fill="#ebece8"/>',
    'Cherche le noyau clair. La queue de gaz ionisé s’étire à l’opposé du Soleil. La poussière peut dessiner une traînée courbe.'],
  'matiere-noire': [at(90,60,spiral,1.05,-18)+arc(90,60,78,50),'Autour du centre lumineux, suis l’orbite en pointillés. Compare le mouvement du gaz avec et sans halo.'],
  andromede: [at(49,42,spiral,.72,-20)+at(130,79,spiral,.65,23),'Chaque spirale est une galaxie. Compare les distances entre leurs centres au cours de l’expérience.'],
};

export function sketch(art: Art) {
  const [shapes, caption] = views[art];
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 120"><rect width="180" height="120" fill="#10243d"/><path d="M13 18h.1M51 92h.1M137 19h.1M153 98h.1M67 28h.1M105 103h.1M169 38h.1" stroke="#cee5f5" stroke-width="2" stroke-linecap="round"/>' + shapes + '</svg>';
  return { src:'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), caption };
}

export function QuestionPainting({ subject, className }: {subject: Subject; className?: string; sizes?: string}) {
  return <img src={sketch(skyQuestions[subject].art).src} alt="" width={510} height={340} className={className} />;
}
