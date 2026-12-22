import { isArithmetic } from '@/shared/agent/calculation-variants';
import { obsoletePossessive } from './application';
import { examTopicInfo, type ExamTopic } from './exam-subject';
import { collegeSubjects, type LessonSubject } from '@/shared/agent/college-subjects';
import { z } from 'zod';
import { catalogueStops, recallTopic } from './recallTopics';
import { isIsoDay } from './day-clock';
import type { Echo20sFlashChallenge } from './echo-scheduler';
import { practiceHistorySchema, type Outcome } from './practice-history';

// Un constat par question et par jour. Ni réponse, ni énoncé, ni durée de lecture.
const observation = practiceHistorySchema.shape.events.element.extend({
  contentRevision: z.number().int().nonnegative().optional(),
  lessonSubject: z.enum(collegeSubjects).optional(),
  subject: z.string().trim().min(1).max(100),
  notion: practiceHistorySchema.shape.notion,
  source: z.string().min(1).max(220),
  guidedRecall: z.literal(true).optional(),
  // Aucune dictée ni note. La date de repli couvre un contrôle sorti du radar.
  postExam: z.object({id:z.string().min(1).max(200),on:z.string().refine(isIsoDay)}).strict().optional(),
  cueShown: z.literal(true).optional(),
  recovered: z.literal(true).optional(),
  consultedOnly: z.literal(true).optional(),
  trapMisses: z.number().int().min(1).max(5).optional(),
  workStep: z.number().int().min(1).max(5).optional(),
  kind: z.enum(['lesson', 'challenge', 'review', 'exercise']),
}).strict();
export type Observation = z.infer<typeof observation>;
export const success = (o: Outcome) => o === 'independent' || o === 'correct';
const weight: Record<Outcome, number> = { independent: 0, correct: 1, hint: 2, retry: 3, shown: 4, miss: 5 };
const key = (s: string) => s.normalize('NFC').replace(/[’]/g, "'").trim().toLowerCase().replace(/\s+/g, ' ');
// Une fiche révisée ou une autre leçon homonyme ne valide pas la question épinglée.
const topic = (v: Observation) => JSON.stringify([key(v.subject),key(v.notion),
  ...(v.kind==='exercise' && v.notion==='Devoir · étape '+v.workStep ? [v.source] : []),
  ...(/^echo-lecon-.+-e\d+(?:-trap)?$/.test(v.source) ? [v.source.replace(/-trap$/u,''),v.contentRevision ?? 0] : [])]);
export const skillLimit = 240;

export function compactLog(raw: unknown): Observation[] {
  if (!Array.isArray(raw)) return [];
  const valid: Observation[] = [];
  for (const item of raw) {
    const parsed = observation.safeParse(item);
    if (parsed.success) {
      const row = parsed.data;
      valid.push({ ...row, notion: recallTopic(row.source) ?? row.notion });
    }
  }
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  const kept: Observation[] = [];
  // À date égale, ne pas effacer l’aide demandée en refaisant la même activité.
  valid.sort((a, b) => b.day.localeCompare(a.day) ||
    Number(!!a.consultedOnly) - Number(!!b.consultedOnly) || weight[b.outcome] - weight[a.outcome] ||
    Number(b.method==='choice') - Number(a.method==='choice') || Number(!!b.recovered) - Number(!!a.recovered) || Number(!!b.guidedRecall) - Number(!!a.guidedRecall) || Number(b.kind === 'review') - Number(a.kind === 'review') ||
    (b.trapMisses ?? 0) - (a.trapMisses ?? 0) || Number(!!b.questionKey) - Number(!!a.questionKey) || a.source.localeCompare(b.source));
  // Une synchro peut apporter un constat plus prudent pour la même activité.
  // Garder aussi la place déjà utilisée par la réponse guidée.
  const eventKey = (v:Observation)=>JSON.stringify([topic(v),v.day,v.source,v.contentRevision ?? 0]);
  const guided = new Set(valid.filter(v=>v.guidedRecall && !v.consultedOnly).map(eventKey));
  const post = new Map(valid.filter(v=>v.postExam).map(v=>[eventKey(v),v.postExam]));
  const cues = new Set(valid.filter(v=>v.cueShown).map(eventKey));
  for (const v of valid) {
    const id = topic(v);
    const event = eventKey(v);
    const n = counts.get(id) ?? 0;
    if (n >= 6 || seen.has(event)) continue;
    kept.push({...v,...(guided.has(event) && {guidedRecall:true}),...(post.has(event) && {postExam:post.get(event)}),
      ...(cues.has(event) && {cueShown:true})});
    seen.add(event);
    counts.set(id, n + 1);
    if (kept.length >= skillLimit) break;
  }
  return kept;
}

export function guidedCount(log: Observation[], day:string) {
  return log.filter(row=>row.day===day && row.guidedRecall && !row.consultedOnly).length;
}

export function evidence(echo: Echo20sFlashChallenge): Observation[] {
  if (!echo.sourceLessonId && !echo.sourceMissionId) return [];
  const history = practiceHistorySchema.safeParse(echo.practice);
  if (!history.success) return [];
  return history.data.events.map(({ day, outcome, questionKey, transfer, method }) => ({
    ...(method && {method}), ...(questionKey && {questionKey}), ...(transfer && {transfer}),
    ...(echo.contentRevision !== undefined && {contentRevision:echo.contentRevision}),
    ...(echo.lessonSubject && {lessonSubject:echo.lessonSubject}),
    subject: echo.subject === 'Autre matière' ? echo.subjectLabel ?? echo.subject : echo.subject,
    notion: history.data.notion, source: echo.echoId, day, outcome,
    kind: outcome === 'correct' || outcome === 'miss' ? 'review' : echo.sourceMissionId ? 'challenge' : 'lesson',
  }));
}

export type Skill = ReturnType<typeof summarizeSkills>[number];
export function summarizeSkills(log: Observation[]) {
  const groups = new Map<string, Observation[]>();
  for (const item of compactLog(log)) {
    if (obsoletePossessive(item.notion,item.questionKey)) continue;
    const id = topic(item);
    const entries = groups.get(id) ?? [];
    entries.push(item);
    groups.set(id, entries);
  }
  return [...groups].map(([id, entries]) => {
    const attempts = entries.filter(e => !e.consultedOnly);
    const latest = attempts[0] ?? entries[0];
    const lastHelp = attempts.findIndex(e => !success(e.outcome));
    // La reconnaissance d’un résultat reste visible, mais ne valide pas
    // deux calculs produits sans les choix, même sur des jours différents.
    const wins = (lastHelp < 0 ? attempts : attempts.slice(0, lastHelp)).filter(e=>e.method!=='choice');
    // Les anciens défis de devoir ne portaient que l'identifiant du devoir.
    // Ne jamais transformer deux de ces identifiants en preuve de variété.
    const dated = new Set(wins.map(e => e.day)).size >= 2;
    const known = wins.filter(e => e.questionKey);
    const distinct = new Set(known.map(e => e.questionKey)).size;
    const varied = latest.method!=='choice' && dated && (known.length
      ? distinct >= 2 && new Set(known.map(e => e.day)).size >= 2
      : new Set(wins.filter(e => !/^echo-(devoir|reprise)-/u.test(e.source)).map(e => e.source)).size >= 2);
    const transfer = varied && known.some(e => e.transfer && known.some(other => other.day < e.day && other.questionKey !== e.questionKey));
    const repeated = latest.method!=='choice' && dated && known.length === wins.length && distinct === 1;
    const label = latest.kind==='exercise' && latest.recovered ? 'Corrigé dans le devoir' :
      latest.kind==='exercise' ? 'À revoir dans le devoir' : latest.consultedOnly ? 'Règle consultée, sans réponse' : latest.recovered ? 'Retrouvé après correction' :
      latest.cueShown && latest.outcome==='hint' ? 'Trouvé avec une piste' :
      lastHelp === 0 ? 'À reprendre' : latest.method==='choice' ? 'Reconnu parmi les choix' :
      latest.method==='spoken' && !transfer ? 'Réponse dictée sans les choix' :
      latest.method==='written' && !transfer ? 'Réponse écrite sans les choix' :
      latest.method==='number' && !transfer ? 'Résultat trouvé sans les choix' : transfer ? 'Réussi en situation nouvelle' :
      varied ? 'Autre exemple réussi' : repeated ? 'Retrouvé sur le même exemple' :
      lastHelp > 0 ? 'Réussi après une aide' : 'À confirmer sur un autre exemple';
    const needsProduction=lastHelp>0 && latest.method==='choice' &&
      (isArithmetic(latest.notion) || attempts.some(e=>e.method==='number' || e.method==='written' || e.method==='spoken')) &&
      !wins.some(e=>e.method==='number' || e.method==='written' || e.method==='spoken');
    return { id, entries, latest, label, needsProduction, needsHelp: lastHelp === 0 && !(latest.kind==='exercise' && latest.recovered), varied, transfer, repeated };
  }).sort((a, b) => Number(b.needsHelp) - Number(a.needsHelp) || b.latest.day.localeCompare(a.latest.day));
}

export function skillForExam(exam: ExamTopic, skill: Skill) {
  const {subject,topic,lessonSubject} = examTopicInfo(exam);
  if (exam.revisionQuestion === 'paper') return false;
  if (exam.revisionQuestion || exam.revisionLesson) {
    if (key(subject) !== key(skill.latest.subject) || subject === 'Autre matière') return false;
    if (lessonSubject && skill.latest.lessonSubject && lessonSubject !== skill.latest.lessonSubject) return false;
    const link = exam.revisionLesson;
    return skill.entries.some(e => {
      const match = e.source.match(/^echo-(.+)-e(\d+)(?:-trap)?$/u);
      if (!match) return false;
      const revision = e.contentRevision ?? 0;
      if (exam.revisionQuestion) return exam.revisionQuestion === JSON.stringify([match[1],revision,Number(match[2])]);
      return link?.id === match[1] && revision === link.revision;
    });
  }
  const origin = skill.latest.source.replace(/-trap$/u,'');
  const source = origin.match(/^echo-(lecon-.+)-e(\d+)$/u);
  if (source && recallTopic(origin) && key(subject)===key(skill.latest.subject) &&
      catalogueStops(source[1],topic).includes(Number(source[2]))) return true;
  return matchesExam(subject, topic, skill, lessonSubject);
}

// Alias de chapitres sans lien explicite. Une ressemblance de mots ou un
// chapitre transversal (« La routine ») ne suffisent pas à choisir une notion.
const arithmeticTitles:Record<string,RegExp> = {
  'Addition de deux entiers': /^(?:additions?|additionner)(?: (?:des |de deux )?(?:nombres )?entiers)?$/u,
  'Soustraction de deux entiers': /^(?:soustractions?|soustraire)(?: (?:des |de deux )?(?:nombres )?entiers)?$/u,
  'Multiplication de deux entiers': /^(?:multiplications?|multiplier)(?: (?:des |de deux )?(?:nombres )?entiers)?$/u,
  'Division exacte': /^divisions? exactes?$/u,
  'Addition de nombres décimaux': /^(?:additions?|additionner) (?:de |des )?(?:nombres )?decimaux$/u,
  'Soustraction de nombres décimaux': /^(?:soustractions?|soustraire) (?:de |des )?(?:nombres )?decimaux$/u,
  'Addition de fractions': /^(?:additions?|additionner) (?:de |des )?fractions$/u,
};

function chapterMatches(subject:string, title:string, notion:string) {
  const name = key(title).normalize('NFD').replace(/\p{M}/gu,'')
    .replace(/^(?:controle|evaluation)\s*[:·-]\s*/u,'').replace(/^(?:les? |la |l')/u,'');
  if (subject === 'Mathématiques' && Object.hasOwn(arithmeticTitles,notion)) return arithmeticTitles[notion].test(name);
  if (subject === 'Anglais') {
    const stops = catalogueStops('lecon-anglais-ferry-routine-6e',title);
    if (stops.length !== 1) return false;
    return recallTopic('echo-lecon-anglais-ferry-routine-6e-e'+stops[0]) === notion ||
      (stops[0]===1 && notion==='Fréquence en anglais');
  }
  return false;
}

export function matchesExam(subject: string, title: string, skill: Skill, discipline?: LessonSubject) {
  if (discipline && skill.latest.lessonSubject && discipline !== skill.latest.lessonSubject) return false;
  if (key(subject) !== key(skill.latest.subject) || subject === 'Autre matière') return false;
  const tokens = (s: string) => ' ' + key(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
  const name = tokens(skill.latest.notion);
  return (name.trim().length >= 4 && tokens(title).includes(name)) ||
    chapterMatches(subject,title,skill.latest.notion);
}

/** Résout les conflits sans combiner la date de l’un et le palier de l’autre. */
export function compareAttempts(a: Echo20sFlashChallenge, b: Echo20sFlashChallenge) {
  if (a.sourceLessonId && a.sourceLessonId===b.sourceLessonId && a.echoId===b.echoId &&
      (a.contentRevision??0)!==(b.contentRevision??0)) return (b.contentRevision??0)-(a.contentRevision??0);
  const last = (e: Echo20sFlashChallenge) => practiceHistorySchema.safeParse(e.practice).data?.events.at(-1);
  const x = last(a), y = last(b);
  const day = (e: Echo20sFlashChallenge, d?: string) =>
    [d, e.promotedOnIso].filter((v): v is string => isIsoDay(v)).sort().at(-1) ?? '';
  const status = (e: Echo20sFlashChallenge) => e.completedStatus === 'DUE_TONIGHT' ? 0 : e.completedStatus === 'NEEDS_REANCHOR_J3' ? 2 : 1;
  return day(b, y?.day).localeCompare(day(a, x?.day)) || status(b) - status(a)
    // Une vraie réponse du même soir prime sur une simple consultation, qui prime sur une question ouverte.
    || Number(!!a.solutionOnIso) - Number(!!b.solutionOnIso)
    || (y ? weight[y.outcome] : -1) - (x ? weight[x.outcome] : -1)
    // Une réouverture sur un autre appareil conserve l'aide déjà consultée.
    || Number(!!b.hintOnIso && b.hintOnIso === b.promotedOnIso) - Number(!!a.hintOnIso && a.hintOnIso === a.promotedOnIso)
    || Number(!!b.choicesSeen) - Number(!!a.choicesSeen)
    || String(a.dueOnIso ?? '').localeCompare(String(b.dueOnIso ?? ''));
}

/** Fenêtre du journal local. Le défi initial et les cartes futures sont exclus.
 * Une consultation sans réponse et une carte laissée de côté restent hors du dénominateur. */
export function delayedSummary(catalog: Echo20sFlashChallenge[], log: Observation[], subject = '') {
  let recognized=0;
  const result = { attempted: 0, independent: 0, assisted: 0, missed: 0, viewed: 0, pending: 0 };
  const observations = compactLog(log);
  for (const echo of catalog) {
    if (!echo.series || !echo.practice) continue;
    const label = echo.subject === 'Autre matière' ? echo.subjectLabel ?? echo.subject : echo.subject;
    if (subject && label !== subject) continue;
    const start = echo.series.start;
    const rows = observations.filter(v => v.source === echo.echoId && v.day > start &&
      (v.contentRevision ?? 0) === (echo.contentRevision ?? 0));
    if (echo.completedStatus === 'DUE_TONIGHT' && !rows.some(v => v.day === echo.promotedOnIso)) result.pending++;
    for (const v of rows) {
      if (v.consultedOnly || v.outcome === 'shown') result.viewed++;
      else if (v.recovered) result.assisted++;
      else if (v.outcome === 'miss') result.missed++;
      else if (v.outcome === 'hint' || v.outcome === 'retry') result.assisted++;
      else if (v.outcome === 'correct' && v.method==='choice') recognized++;
      else if (v.outcome === 'correct') result.independent++;
    }
  }
  result.attempted = result.independent + result.assisted + result.missed + recognized;
  return { ...result, ...(recognized ? {recognized} : {}) };
}
