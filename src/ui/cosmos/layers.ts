// Calques vectoriels légers. Les simulations gardent leurs propres positions et échelles.
function layer(width: number, height: number, drawing: string) {
  const view = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${drawing}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(view);
}

const disk = layer(120,120,
  '<g fill="none" stroke-linecap="round"><circle cx="60" cy="60" r="44" stroke="#688db0" opacity=".17" stroke-width="24"/>' +
  Array.from({length:3},(_,i)=>`<path d="M60 60C70 49 90 62 81 80S32 105 18 73Q6 35 46 11" transform="rotate(${i*120} 60 60)" stroke="#bce2ff" stroke-width="6" opacity=".48"/>`).join('') +
  '</g><circle cx="60" cy="60" r="14" fill="#ffa956" opacity=".4"/><circle cx="60" cy="60" r="7" fill="#ffe1ac"/>');

const cloud = '<path d="M16 40C1 39 2 17 20 18C24 -1 51 -2 58 16C69 5 88 10 92 22C114 17 119 42 100 44Z" fill="#edd2bd"/><path d="M14 37Q37 21 55 35Q95 22 107 39Q75 51 14 37" fill="#b5acbc"/>';
const coast = (altitude:number) => layer(350,120,
  `<path d="M0 0H350V${altitude}H0Z" fill="#406489"/><path d="M0 ${altitude}H350V120H0Z" fill="#134762" stroke="#a9ecf7" stroke-width="2"/>`);
const skyline = layer(280,127,'<path d="M0 100H280V127H0Z" fill="#16293a"/><path d="M0 100H280" stroke="#eda96d" stroke-width="2"/>');
const art: Record<string,string> = {
  spirale: disk, andromede: disk, nuage: layer(114,56,cloud),
  'crepuscule-nuage': layer(350,121,'<g transform="translate(145 10)">'+cloud+'</g>'),
  'crepuscule-sol': layer(350,121,'<path d="M0 87.5H350V121H0Z" fill="#182739"/>'),
  'horizon-prairie':skyline, toits:skyline, village:skyline,
  'retour-air':coast(83), 'retour-orbite':coast(64), 'retour-mer':coast(82),
  'trois-terrains':layer(600,400,'<path fill="#35617a" d="M0 0H200V400H0Z"/><path fill="#37394d" d="M200 0H400V400H200Z"/><path fill="#1e3346" d="M400 0H600V400H400Z"/>'),
  'station-exterieure':layer(120,40,'<path d="M3 5H43V35H3ZM77 5H117V35H77Z" fill="#65a8ee" stroke="#d7ecff" stroke-width="2"/><path d="M4 20H116M23 5V35M97 5V35" stroke="#e6d5bd" stroke-width="3"/><rect x="51" y="1" width="18" height="38" fill="#e1e3e3" rx="4"/>'),
  seau:layer(40,40,'<path d="M4 14H36L31 38H9Z" fill="#fa6343" stroke="#5d2f29" stroke-width="2"/><path d="M6 17C6 -2 34 -2 34 17M3 14H37" stroke="#ffe2a1" stroke-width="4" fill="none"/>'),
  noyau:layer(30,26,'<path d="M1 12L9 2 24 6 29 18 15 24 2 20Z" fill="#b8a797" stroke="#f4efcc" stroke-width="2"/>'),
  jets:layer(344,181,'<path d="M87 97L4 22 31 16Z M181 55L163 0 202 0Z" fill="#badbea" opacity=".68"/><path d="M44 120L87 97 128 60 181 55 212 43 296 85 282 135 180 157 74 143Z" fill="#96867a"/><path d="M44 120L128 106 181 55 160 148 282 135 296 85 316 115 244 166 89 155Z" fill="#665b5a"/><ellipse cx="215" cy="93" rx="20" ry="12" fill="#504842"/>'),
};

export const sceneArt = (name:string) => art[name] ?? '/couche-vide.svg';
