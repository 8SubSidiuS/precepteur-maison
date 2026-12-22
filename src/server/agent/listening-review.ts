import type { LessonVisual } from '@/engines/lesson-visual/recipe';
import type { ActivityOf } from '@/engines/lesson-visual/activities/schema';
import { sequencePauseMs } from '@/engines/lesson-visual/activities/listening';
import { documentsForInstruction } from '@/shared/agent/support-references';
import { studyDocumentHeading, studyDocuments, type StudySupport } from '@/shared/agent/study-support';

type Listening = ActivityOf<'listening'>;
type Source = 'primary' | 'companion' | 'workshop';
type Audio = 'not_checked' | 'missing' | 'attached';

function plan(document: Source, heading: string, activity: Listening) {
  const turns = new Map<string, number>();
  const lines = activity.lines.map(({ speaker, language }, index) => {
    const role = speaker?.normalize('NFC');
    const turn = role ? (turns.get(role) ?? 0) + 1 : undefined;
    if (role && turn) turns.set(role, turn);
    return {
      number: index + 1, language, ...(role && { speaker: role, turn }),
      pause_after_ms: sequencePauseMs(activity.lines, index, false),
      repeat_pause_after_ms: sequencePauseMs(activity.lines, index, true),
    };
  });
  return { document, heading, lines, selected: [] as number[], audio: 'not_checked' as Audio };
}

type Plan = ReturnType<typeof plan>;
const ordinals = ['première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième', 'huitième'];
const seconds = ['zéro', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];
const numbers = new Intl.ListFormat('fr');
const key = (s: string) => s.normalize('NFC').replaceAll("'", '’').replace(/\s+/gu, ' ').trim().toLocaleLowerCase('fr');
const reference = /(?<!\p{L})(?:réplique\s+(?:n[°º]\s*|numéro\s+)?(?<number>\d+)(?![\p{L}\d])|(?<ordinal>première|seconde|deuxième|troisième|quatrième|cinquième|sixième|septième|huitième|dernière|\d+(?:re|ère|e|ème)) réplique\b)/gu;

function promisedPause(suffix: string) {
  const match = /^\s*,?\s*(?:tu as|tu disposes de|la pause dure|il y a(?: une pause de)?) (?:exactement )?(\d+(?:[.,]\d+)?|\p{L}+) (secondes?|s|ms|millisecondes?)\b/u.exec(suffix);
  if (!match) return;
  const amount = /^\d/u.test(match[1]) ? Number(match[1].replace(',', '.')) : seconds.indexOf(match[1]);
  if (amount >= 0 && Number.isFinite(amount)) return Math.round(amount * (/^(ms|millisecondes?)$/u.test(match[2]) ? 1 : 1000));
}

function checkTurn(target: Plan, prompt: string, match: RegExpMatchArray) {
  const { number, ordinal } = match.groups!;
  const suffix = prompt.slice(match.index! + match[0].length);
  // « La deuxième réplique de Mia » counts Mia's turns. A button number is always absolute.
  const owner = /^(?: de | d’| du )([^,.;:?!]+)/u.exec(suffix);
  const asserted = /^,? (?:prononcée|dite|lue) par ([^,.;:?!]+)/u.exec(suffix);
  const role = asserted?.[1] ?? (owner && !/^(?:dialogue|document|texte|la conversation|la scène)\b/u.test(owner[1]) ? owner[1] : undefined);
  const bySpeaker = role && target.lines.filter(line => line.speaker &&
    (key(line.speaker) === role || (suffix.startsWith(' du ') && key(line.speaker) === 'le ' + role)));
  if (role && !bySpeaker?.length) {
    if (asserted || (owner && /^ (?:de |d’)/u.test(suffix) && !role.includes(' '))) {
      return 'Le rôle « ' + role + ' » manque dans les répliques. Vérifier les noms dans speaker.';
    }
    return;
  }
  const relative = !!(ordinal && owner && bySpeaker);
  const lines = relative && bySpeaker ? bySpeaker : target.lines;
  const n = number ? Number(number) : ordinal === 'dernière' ? lines.length : ordinal === 'seconde' ? 2
    : /^\d/u.test(ordinal) ? parseInt(ordinal, 10) : ordinals.indexOf(ordinal) + 1;
  const line = lines[n - 1];
  if (!line) {
    if (relative) return 'Tour ' + n + ' introuvable. ' + lines[0].speaker + ' intervient aux numéros ' +
      numbers.format(lines.map(l => String(l.number))) + '. Vérifier le tour demandé.';
    return 'Réplique ' + n + ' introuvable. Le document contient ' + lines.length + (lines.length > 1 ? ' répliques.' : ' réplique.');
  }
  if (!target.selected.includes(line.number)) target.selected.push(line.number);
  if (bySpeaker && !bySpeaker.includes(line)) {
    return 'La réplique ' + line.number + ' est dite par ' + line.speaker + '. Vérifier le numéro ou le rôle de ' + bySpeaker[0].speaker + '.';
  }
  if (!/après (?:la |cette )?$/u.test(prompt.slice(0, match.index))) return;
  const wanted = promisedPause(suffix);
  if (wanted === undefined) return;
  const pause = line.pause_after_ms;
  if (pause === null) return 'La réplique ' + line.number + ' termine l’écoute. Le lecteur s’arrête sans minuter de pause finale.';
  if (pause !== wanted) return 'Après la réplique ' + line.number + ', le lecteur prévoit ' + pause + ' ms. La consigne annonce ' +
    wanted + ' ms. ' + (wanted <= 10000 ? 'Adapter pause_after_ms ou la consigne.' : 'Prévoir une répétition libre ou réduire la durée à 10 secondes au plus.');
}

/** No transcript or recording identifiers in the batch result. Only the preview checks for audio bytes. */
export function inspectListening(instruction: string, support?: StudySupport, visual?: LessonVisual) {
  const docs = support ? studyDocuments(support) : [];
  const plans = docs.flatMap(doc => doc.content.type === 'listening'
    ? [plan(doc === support ? 'primary' : 'companion', studyDocumentHeading(doc), doc.content)] : []);
  if (visual?.kind === 'learning_activity' && visual.activity.type === 'listening') {
    plans.push(plan('workshop', 'Atelier', visual.activity));
  }
  const issues = new Set<string>();
  if (plans.length) {
    for (const raw of instruction.split('\n')) {
      const prompt = key(raw);
      const matches = [...prompt.matchAll(reference)];
      if (!matches.length) continue;
      const scope = support ? documentsForInstruction(raw, support) : [];
      const targets = plans.filter(p => p.document === 'workshop' ? !support || scope.length === docs.length
        : scope.some(doc => (doc === support ? 'primary' : 'companion') === p.document));
      if (targets.length !== 1) {
        if (targets.length) issues.add('Plusieurs écoutes sont disponibles. Indiquer le document de la réplique demandée.');
        else if (scope.length === 1) issues.add('« ' + studyDocumentHeading(scope[0]) + ' » ne contient pas les répliques annoncées. Vérifier le document cité.');
        continue;
      }
      for (const match of matches) {
        const problem = checkTurn(targets[0], prompt, match);
        if (problem) issues.add('« ' + targets[0].heading + ' » ' + problem);
      }
    }
  }
  return { plans, issues: [...issues] };
}

/** Only compare unambiguous single targets. A shortened reminder may omit the locator entirely. */
export function reviewListeningPair(path: string, instruction: string, brief: string, support?: StudySupport, visual?: LessonVisual) {
  const full = inspectListening(instruction, support, visual);
  const short = inspectListening(brief, support, visual);
  const findings = short.issues.filter(issue => !full.issues.includes(issue))
    .map(message => ({ path: path + '.instruction_short', medium: 'audio' as const, message }));
  const targets = (plans: Plan[]) => plans.flatMap(p => p.selected.map(n => ({ doc: p.document, name: 'réplique ' + n + ' de « ' + p.heading + ' »' })));
  const a = targets(full.plans), b = targets(short.plans);
  if (!full.issues.length && !short.issues.length && a.length === 1 && b.length === 1 &&
      (a[0].doc !== b[0].doc || a[0].name !== b[0].name)) {
    findings.push({ path: path + '.instruction_short', medium: 'audio',
      message: 'La consigne courte vise la ' + b[0].name + ' et la consigne complète la ' + a[0].name + '. Vérifier les numéros dans le lecteur.' });
  }
  return { issues: full.issues, findings };
}
