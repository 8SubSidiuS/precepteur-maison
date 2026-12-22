import { effects, moves, type Idea, type Rule } from '@/shared/piko';
import { asIdea, labels, type Island, type Letter } from './game';
import { friends } from './reef';
import { differences } from './prompts';

// The six postcards rotate at the child's pace. No streak or deadline.
export function nextLetter(island: Island): Letter | undefined {
  if (island.draft || !island.album.length) return;
  const last = island.album.find(entry => entry.letter)?.letter;
  const sender = last ? (last.sender + 1) % friends.length : 0;
  const { rule, codex, tuned } = island.album[0];
  return { sender, original: { rule, codex, tuned } };
}

export function startLetter(island: Island): Island {
  const letter = nextLetter(island);
  if (!letter) return island;
  return { ...island, draft: asIdea(letter.original.rule), workshop: { index: 0, variant: 0, letter } };
}

export function goalOf({ original: { rule }, sender }: Letter) {
  const field = (['effect', 'encore', 'move'] as const)[sender % 3];
  const other = moves.filter(move => move !== rule.move && move !== rule.encore);
  const target = { ...rule };
  if (field === 'effect') {
    target.effect = effects[(effects.indexOf(rule.effect) + (sender < 3 ? 2 : 1)) % effects.length];
  } else {
    target[field] = other[sender < 3 ? 0 : other.length - 1];
  }
  const infinitive = { saute: 'sauter', danse: 'danser', flotte: 'flotter', tourne: 'tourner' };
  const change = labels[rule[field]] + ' → ' + labels[target[field]];
  const message = field === 'effect' ? 'J’aimerais voir des ' + labels[target.effect].toLowerCase() + ' autour de Piko. Garde tout le reste !'
    : field === 'move' ? 'Fais ' + infinitive[target.move] + ' Piko au début. Ne change que ce geste !'
    : 'Pour mon spectacle, je veux voir Piko ' + infinitive[target.encore] + ' à la fin. Garde le reste !';
  return { field, target, name: friends[sender].name, message, change };
}

export function promptHint(letter: Letter, idea: Idea) {
  const { name, target, field } = goalOf(letter);
  if (idea.trigger !== target.trigger) return 'Garde le même moment. Choisis « ' + labels[target.trigger] + ' ».';
  if (field !== 'move' && idea.move !== target.move) return 'Garde le geste « ' + labels[target.move] + ' ».';
  if (field !== 'effect' && idea.effect !== target.effect) return 'Garde l’effet « ' + labels[target.effect] + ' ».';
  if (field !== 'encore' && idea[field] !== target[field]) return name + ' aimerait « ' + labels[target[field]] + ' ». Relis la lettre.';
}

export function checkLetter(letter: Letter, rule: Rule) {
  const { target, field } = goalOf(letter);
  const delta = differences(letter.original.rule, rule);
  const fits = delta.length === 1 && delta[0].key === field && rule[field] === target[field];
  return { fits, delta };
}

export type Evidence = NonNullable<Island['workshop']>['evidence'];
type Move = Rule['move'];

// A tiny conditional frequency model. Only the rehearsals are counted.
// The friend's request is the test case. It never counts as a training example.
export function predictEnding(samples: Move[]) {
  const counts = moves.map(move => ({ move, count: samples.filter(x => x === move).length }))
    .sort((a, b) => b.count - a.count);
  return counts[0].count > counts[1].count ? counts[0].move : undefined;
}

export function rehearsals(letter: Letter, evidence: Evidence) {
  const { target } = goalOf(letter);
  const first = letter.original.rule;
  const beach = letter.sender === 1 ? 'la plage' : 'le récif';
  const club = [first.encore, first.encore, first.encore];
  const other = [target.encore, target.encore];
  const examples = evidence === 'unknown' ? [] : evidence === 'context' ? other : evidence === 'all' ? [...club, ...other] : club;
  const end = predictEnding(examples);
  return { beach, club, other, end, size: examples.length, frequency: examples.filter(m => m === end).length };
}
