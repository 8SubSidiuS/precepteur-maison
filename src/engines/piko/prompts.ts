import { effects, hues, moves, rhythms, triggers, type Idea, type Rule } from '@/shared/piko';
import { labels } from './game';

// A small local vocabulary, not a model. Never copy a child's text to a
// structured idea, saved game, telemetry, URL or the Codex request.
const words: Record<Idea[keyof Idea], RegExp> = {
  calin: /\b(calins?|caress(?:e[sz]?|er)|gratouill(?:e[sz]?|er))\b/,
  gouter: /\b(goute[rs]?|mang(?:e[sz]?|er)|repas|cerises?)\b/,
  sieste: /\b(reveil(?:s|l(?:e[sz]?|er|ant))?|sieste|dodo)\b/,
  memoire: /\b(memo|memoire)\b/,
  revision: /\b(quiz|quizz|revisions?)\b/,
  saute: /\b(saut(?:s|e[sz]?|er|ant|illant|ille[sz]?|iller)?|bondi(?:r|s|t|ssant|ssez))\b/,
  danse: /\b(dans(?:e[sz]?|er|ant))\b/,
  tourne: /\b(tourn(?:e[sz]?|er|ant)|pirouettes?)\b/,
  flotte: /\b(flott(?:e[sz]?|er|ant)|planer)\b/,
  etoiles: /\b(etoiles?)\b/,
  coeurs: /\b(coeurs?)\b/,
  bulles: /\b(bulles?)\b/,
  fleurs: /\b(fleurs?)\b/,
};

// These optional details stay on the child's device as criteria for comparison.
const tempo = {
  doux: /\b(doucement|lentement|paisiblement|lent[e]?s?|doux|douce|au ralenti)\b/,
  vif: /\b(vite|vif|vive|rapide(?:s|ment)?)\b/,
  double: /\b(deux|2) fois\b/,
};
const color = {
  soleil: /\b(dore(?:e)?s?|or)\b/, corail: /\bcorail\b/,
  lagon: /\bturquoises?\b/, lilas: /\b(violet(?:te)?s?|lilas)\b/,
};

// The limit is the game's, not a rule for writing to an AI.
export const negationHint = 'Ce jeu ne sait pas lire « pas » ou « sans ». Une IA y arrive souvent. Ici, dis ce que tu veux voir.';
const plain = (text: string) => text.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').replace(/œ/g, 'oe');

// Words that carry no wish of their own. Everything else must be known or reported.
const small = new Set(('au aux avec ce ces cet cette chaque comme dans de des du elle elles en et ou eux il ils je la le les leur lui ' +
  'ma me mes moi mon ne nous on par pas plus pour qu que qui quand lorsque sa se ses si son sur ta te tes toi ton tu un une vous y ' +
  'ca est es soit sera sont etre ai as ont ait avoir fais fait faire faites font fasse veux veut voudrais voudrait aimerais ' +
  'peux peut dois doit faut mets met mettre voir voit montre montrer apparait apparaitre apparaissent apparaisse ' +
  'apres avant pendant puis ensuite alors aussi mais donc tres trop tout toute tous toutes autour debut fin moment ' +
  'piko ajoute ajouter geste gestes effet effets couleur couleurs rythme prompt stp merci sans jamais aucun aucune ni sauf').split(' '));

/** The child's own words that the game will not act on. Shown on screen, never stored or sent. */
export function ignoredWords(text: string, known: readonly RegExp[], extra: readonly string[] = []) {
  const heard = (word: string) => word.length < 2 || small.has(word) || extra.includes(word) || known.some(rule => rule.test(word));
  const found = new Map<string, string>();
  for (const [word] of text.normalize('NFC').matchAll(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu)) {
    const key = plain(word);
    if (!heard(key) && !key.split('-').every(heard)) found.set(key, word.toLowerCase());
  }
  return [...found.values()];
}
const vocabulary = [...Object.values(words), ...Object.values(tempo), ...Object.values(color)];
// Parts of the phrases above that only make sense together, such as « deux fois » or « je gagne au mémo ».
const partners = ['deux', 'fois', 'ralenti', 'gagne', 'gagner', 'gagnes', 'reponds', 'repondre', 'fini', 'finit'];

export function readPrompt(text: string) {
  const clean = plain(text);
  const choices = <T extends keyof typeof words>(options: readonly T[]) => options.filter(id => words[id].test(clean));
  const events = choices(triggers), gestures = choices(moves), trails = choices(effects);
  const speeds = rhythms.filter(key => tempo[key].test(clean));
  const colors = hues.filter(key => color[key].test(clean));
  const hint = /\b(pas|sans|jamais|aucune?|ni|sauf|evite|plus de)\b/.test(clean)
    ? negationHint
    : !events.length ? 'Quand Piko doit-il réagir ? Essaie « après le quiz » ou « au réveil ».'
    : events.length > 1 ? 'Choisis un seul moment pour cette réaction.'
    : !gestures.length ? 'Quel geste veux-tu ? Essaie « saute », « danse », « tourne » ou « flotte ».'
    : gestures.length > 1 ? 'Choisis un seul geste pour commencer. Tu pourras choisir le dernier geste après l’essai.'
    : !trails.length ? 'Ajoute un effet à voir. Par exemple, des bulles ou des fleurs.'
    : trails.length > 1 ? 'Choisis un seul effet pour cet essai.'
    : colors.length > 1 ? 'Choisis une seule couleur pour pouvoir la vérifier.'
    : speeds.length > 1 ? 'Choisis un seul rythme pour le premier geste.' : undefined;
  const idea: Idea | undefined = hint ? undefined : { trigger: events[0], move: gestures[0], effect: trails[0] };
  const extra = /\b(vite|doucement|lentement|rapide(?:s|ment)?|deux fois|2 fois|couleurs?|dore|dorees?|dores|corail|turquoises?|violet(?:te)?s?|bleue?s?|rose[sz]?|rouges?|verte?s?|jaunes?)\b/.test(clean);
  const wish = { rhythm: speeds[0], hue: colors[0] };
  return { idea, hint, ignored: ignoredWords(text, vocabulary, partners), events, gestures, trails, wish, extra: extra || !!wish.rhythm || !!wish.hue };
}

const parts = {
  trigger: 'Moment', move: 'Geste', effect: 'Effet', rhythm: 'Rythme', hue: 'Couleur', encore: 'Dernier geste',
} satisfies Record<keyof Rule, string>;

export function differences(before: Rule, after: Rule) {
  return (Object.keys(parts) as (keyof Rule)[]).flatMap(key => before[key] === after[key]
    ? [] : [{ key, name: parts[key], from: labels[before[key]], to: labels[after[key]] }]);
}
