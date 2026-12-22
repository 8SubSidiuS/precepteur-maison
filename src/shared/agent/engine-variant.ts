import { contentFingerprint } from '@/shared/contentFingerprint';
import { calculationSeries } from './calculation-variants';
import type { FlashValidation15s, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { subjectSeries, subjectTopic } from './subject-practice';
import { coreColors, subjectLabels } from './college-subjects';
import { calculationTask, normalizeCalculation } from '@/engines/numbers/calculation-check';
import { formatRat, ratAdd, ratInt } from '@/engines/numbers/rational';
import { rectangleTask } from '../practice-context';
import type { Revisits, RevisitSituation } from './discovery';
import { familyChallenge } from '../familyChallenge';

// Les cartes reposent uniquement sur des modèles fermés. Aucune clé de
// l’auteur ni proposition de Codex n’entre dans les réponses possibles.
function card(question: string, answer: string, wrong: string, explanation: string, hint: string): RevisitSituation {
  return { question, answer, explanation, hint, distractors: [{ answer: wrong, feedback: hint }] };
}
function boundary(place: string, a: number, b: number) {
  return card(place + ' mesure ' + a + ' m sur ' + b + ' m. Quelle longueur de ruban pour en faire le tour ?',
    2 * (a + b) + ' m', a + b + ' m',
    'Tu reviens au départ après quatre côtés. ' + [a,b,a,b].join(' + ') + ' = ' + 2 * (a + b) + ' m.',
    'Repère ton point de départ. Après deux côtés, es-tu revenu au début ?');
}
export function variantTopic(statement: string, instruction: string) {
  const shape = rectangleTask(statement, instruction);
  if (shape && !shape.square) return 'Périmètre du rectangle';
  const normalized = normalizeCalculation(instruction);
  const expr = normalized.replace(/^calcule(?:r)?\s*:?\s*/iu,'').replace(/\s+/gu,'').replace(/[.=?]+$/u,'');
  if (/^\d{1,2}\+\d{1,2}[×*]\d{1,2}$/u.test(expr)) return 'Priorité de la multiplication';
  const fractions = expr.match(/^(\d{1,2})\/(\d{1,2})\+1\/(\d{1,2})$/u);
  if (fractions && Number(fractions[1])>0 && Number(fractions[1])<Number(fractions[2]) &&
      Number(fractions[2])*2===Number(fractions[3])) return 'Addition de fractions';
  const decimals = expr.match(/^(\d{1,3}[.,]\d{1,2})[-−](\d{1,3}[.,]\d{1,2})$/u);
  if (decimals && Number(decimals[1].replace(',','.'))>=Number(decimals[2].replace(',','.')))
    return 'Soustraction de nombres décimaux';
  const diff = expr.match(/^(\d{1,3})[-−](\d{1,3})$/u);
  if (diff && Number(diff[1]) >= Number(diff[2])) return 'Soustraction de deux entiers';
  const div = expr.match(/^(\d{1,3})[÷/](\d{1,2})$/u);
  if (div && Number(div[1]) % Number(div[2]) === 0) return 'Division exacte';
  if (/[.,]/u.test(expr) && /^\d{1,3}(?:[.,]\d{1,2})?\+\d{1,3}(?:[.,]\d{1,2})?$/u.test(expr)) return 'Addition de nombres décimaux';
  if (/^\(\d{1,2}\+\d{1,2}\)[×*]\d{1,2}$/u.test(expr)) return 'Priorité des parenthèses';
  const op = normalized.match(/^(?:calcule(?:r)?\s*:?\s*)?([1-9]\d?)\s*([+×*])\s*([1-9]\d?)\s*[.=?]?$/iu);
  if (op) return op[2] === '+' ? 'Addition de deux entiers' : 'Multiplication de deux entiers';
}

type Topic = NonNullable<ReturnType<typeof variantTopic>>;
function series(topic: Topic, prompt: string, rotation=0): [RevisitSituation, Revisits] {
  const offset = (a: number) => {
    const values = new Set((prompt.match(/\d+/gu) ?? []).map(Number));
    while (values.has(a)) a += 10;
    return a;
  };
  if (topic === 'Périmètre du rectangle') return [
    boundary('Une affiche rectangulaire', offset(5), 2),
    [
      { ...boundary('Un cadre rectangulaire', offset(7), 3),
        retry: { ...boundary('Un tapis rectangulaire', offset(9), 4), link: 'On longe deux fois chaque dimension.' } },
      { ...card('Pour entourer la cour avec un grillage, que dois-tu mesurer ?', 'La longueur du contour', 'La surface du sol',
        'Le grillage suit le bord de la cour. La surface servirait à recouvrir le sol.', 'Trace le trajet du grillage avec ton doigt.'),
        retry: { ...card('Pour poser une bordure autour d’un tapis, que faut-il connaître ?', 'Son périmètre', 'Son aire',
          'La bordure longe les côtés du tapis. Elle ne recouvre pas le tapis.', 'Suis le bord du tapis du doigt.'),
          link: 'On mesure le contour de la surface à entourer.' } },
      { ...card('Un jardin rectangulaire de 8 m sur 6 m a un portail de 2 m. Combien de mètres de clôture faut-il en plus du portail ?',
        '26 m', '28 m', 'Le tour mesure 28 m. Le portail occupe déjà 2 m. Il reste 26 m à fermer.',
        'Calcule le tour complet puis repère la partie déjà fermée.'),
        retry: { ...card('Une cour de 10 m sur 5 m a une entrée de 3 m. Quelle longueur de grillage faut-il pour fermer le reste ?',
          '27 m', '30 m', 'Les quatre côtés mesurent ensemble 30 m. On laisse 3 m libres pour entrer.',
          'La clôture ne passe pas devant l’entrée.'), link: 'On enlève la largeur du passage au tour complet.' } },
    ],
  ];
  return calculationSeries(topic,normalizeCalculation(prompt),rotation);
}

export function mathsApplications(notion:string) {
  if (notion==='Périmètre du rectangle') return series(notion,'')[1][2];
}

function discipline(m:SlicedHomeworkMission) {
  return Object.entries(coreColors).find(([,color])=>color===m.subjectBridgeColor)?.[0] ??
    Object.entries(subjectLabels).find(([,label])=>label===m.subjectLabel)?.[0] ?? 'autre';
}

// Même règle pour le rappel complémentaire et l’inventaire vocal du serveur.
export function obstacleTopic(mission: SlicedHomeworkMission, step: SlicedHomeworkMission['steps'][number]) {
  if (mission.aidsSource !== 'agent' || mission.homeworkMode !== 'exercise' || mission.answerMode !== 'self_check' ||
      step.stepKind !== 'answer' || step.notion || mission.observatory) return;
  const subject = discipline(mission);
  const topic = subjectTopic(subject, { instruction: step.planAHighEnergy.instructionLine, support: step.support, visual: step.visual });
  if (topic !== mission.steps[(mission.flashValidation15s.transferStep ?? 0) - 1]?.notion) return topic;
}

export function canAdaptChallenge(m:SlicedHomeworkMission) {
  return m.answerMode==='self_check' || (m.answerMode==='verified_key' &&
    m.provenance==='parent_reviewed_agent' && (!m.flashValidation15s.transferStep || isEngineVariant(m)));
}

export function withEngineVariant(m: SlicedHomeworkMission, preferredStep?: number): SlicedHomeworkMission {
  // Un défi explicitement relu avec sa série a priorité sur les modèles.
  return canAdaptChallenge(m) ? generateVariant(m,preferredStep) : m;
}

function generateVariant(m:SlicedHomeworkMission, preferredStep?:number):SlicedHomeworkMission {
  if (m.aidsSource !== 'agent' || m.homeworkMode !== 'exercise' ||
      m.observatory || !m.missionId.startsWith('mission_agent_')) return m;
  const subject = discipline(m);
  // Une réponse passe avant une simple manipulation quand les deux sont disponibles.
  const entries = preferredStep === undefined
    ? [...m.steps.entries()].sort(([,a],[,b]) => Number(a.stepKind==='check')-Number(b.stepKind==='check'))
    : [[preferredStep-1, m.steps[preferredStep-1]] as const];
  for (const [index, step] of entries) {
    if (!step) continue;
    if ((step.stepKind !== 'answer' && step.stepKind !== 'check') || step.parentAnswerRule) continue;
    const prompt = step.planAHighEnergy.instructionLine;
    const maths = subject === 'maths' && step.stepKind === 'answer' && !step.support && !step.visual && !step.requiredSupports?.length
      ? variantTopic(m.rawStatementText, prompt) : undefined;
    const other = !step.requiredSupports?.length && subjectTopic(subject, {instruction:prompt,support:step.support,visual:step.visual});
    const notion = maths ?? other;
    const questions = maths ? series(maths, prompt, m.practiceRotation) : other && subjectSeries(other,prompt,m.practiceRotation);
    if (!notion || !questions) continue;
    const [item, revisits] = questions;
    const options = [{ id: 'a', label: item.answer, isCorrect: true },
      { id: 'b', label: item.distractors[0].answer, feedback: item.distractors[0].feedback, isCorrect: false }];
    const order=contentFingerprint([m.missionId, String(index), prompt, item.question]);
    if (parseInt(order.split('-')[1],36)%2) options.reverse();
    const flash: FlashValidation15s = { transferStep: index + 1, format: 'MIROIR_INVERSE',
      formatLabel: 'Un autre exemple', prompt: item.question, focusEclair30sExplanation: item.explanation,
      options: options.map((o, i) => ({ ...o, id: 'choix-' + (i + 1) })) };
    return { ...m, steps: m.steps.map(s => s === step ? { ...s, notion, revisits } : s),
      flashValidation15s: flash, prideMoment60s: familyChallenge(m.steps.length, flash) };
  }
  return m;
}

// Une variante par étape éligible. L’ordre ne change que si une difficulté est constatée.
export function engineVariants(m: SlicedHomeworkMission) {
  return m.steps.flatMap((_,i) => {
    const variant = withEngineVariant(m,i+1);
    return variant === m ? [] : [variant];
  });
}

// Un simple drapeau « vérifié » importé ne suffit pas. Recalculer le défi
// pour le comparer à ce qui a réellement été présenté, y compris les choix.
export function isEngineVariant(m: SlicedHomeworkMission) {
  try {
    if (!m.flashValidation15s?.transferStep || !(m.answerMode==='self_check' ||
        m.answerMode==='verified_key' && m.provenance==='parent_reviewed_agent')) return false;
    const expected = generateVariant(m, m.flashValidation15s.transferStep);
    if (expected === m) return false;
    const flash = m.flashValidation15s;
    const n = expected.flashValidation15s.transferStep! - 1;
    return flash.transferStep === n + 1 && flash.prompt === expected.flashValidation15s.prompt &&
      m.steps[n].notion === expected.steps[n].notion &&
      (m.answerMode!=='verified_key' || JSON.stringify(m.steps[n].revisits)===JSON.stringify(expected.steps[n].revisits)) &&
      flash.options.length === expected.flashValidation15s.options.length &&
      flash.options.every((choice, i) => {
        const other = expected.flashValidation15s.options[i];
        return choice.label === other.label && choice.isCorrect === other.isCorrect && choice.id === other.id;
      });
  } catch { return false; }
}

// L’aperçu et le devoir choisissent la difficulté avant la disponibilité des cartes.
// Une question de méthode n'attribue ni maîtrise disciplinaire ni rappel à un autre calcul.
export function challengeForNeeds(m:SlicedHomeworkMission, needs:readonly {step:number; weight:number}[]) {
  if (!canAdaptChallenge(m) || m.homeworkMode!=='exercise' || m.observatory ||
      m.aidsSource!=='agent' || !m.missionId.startsWith('mission_agent_')) return m;
  const target = needs.filter(n=>n.weight>0 && m.steps[n.step-1]?.stepKind==='answer')
    .sort((a,b)=>b.weight-a.weight || a.step-b.step)[0];
  if (!target) return m;
  const variant = withEngineVariant(m,target.step);
  if (variant!==m) return variant;
  if (m.answerMode==='verified_key') return m;
  const step = m.steps[target.step-1];
  const prompt = 'Reprends l’étape '+target.step+'. '+step.planAHighEnergy.instructionLine;
  // Sans modèle de transfert, faire refaire le calcul initial. Aucune copie
  // personnelle ne sert de distracteur et ce rappel ne valide pas une variante.
  const calculation = m.subjectBridgeColor==='ROUGE_MATHS' && !step.support && !step.visual &&
    !step.requiredSupports?.length && !step.answerUnit && (!step.answerPolicy || step.answerPolicy==='meaning') &&
    calculationTask(step.planAHighEnergy.instructionLine);
  if (calculation) {
    const {expected,hint}=calculation;
    const options=[
      {id:'r1',label:expected.text,isCorrect:true},
      {id:'r2',label:formatRat(ratAdd(expected.value,ratInt(1))),isCorrect:false,feedback:hint},
    ];
    if (target.step%2) options.reverse();
    const flash:FlashValidation15s={format:'MIROIR_INVERSE',formatLabel:'Refaire le calcul',
      prompt:prompt+' '+hint,options,focusEclair30sExplanation:expected.steps.join(' = ')+'.'};
    return {...m,flashValidation15s:flash,prideMoment60s:familyChallenge(m.steps.length,flash)};
  }
  const hint = step.parentReviewedHints?.[0] || step.hintLadder?.[0] || step.selfCheck || 'Relis la consigne et refais le premier geste.';
  const flash:FlashValidation15s = {
    format:'MIROIR_INVERSE', formatLabel:'Revoir ma méthode',
    prompt:prompt+' Quel geste peut t’aider à vérifier ta réponse ?',
    options:[{id:'m1',label:'Refaire cette étape et comparer les résultats.',isCorrect:true},
      {id:'m2',label:'Recopier ma réponse sans la relire.',isCorrect:false,feedback:hint}],
    focusEclair30sExplanation:hint,
  };
  return {...m,flashValidation15s:flash,prideMoment60s:familyChallenge(m.steps.length,flash)};
}
