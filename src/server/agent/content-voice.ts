import { lessonLanguage } from '@/shared/agent/answer-language';
import { challengeForNeeds, engineVariants, obstacleTopic, withEngineVariant } from '@/shared/agent/engine-variant';
import { autonomousSeries, subjectSeries } from '@/shared/agent/subject-practice';
import { additionalGuidance, isArithmetic, previousCalculations } from '@/shared/agent/calculation-variants';
import { sequenceSpeech } from '@/shared/agent/discovery';
import { mentionsName } from '@/shared/privateText';
import { createHash } from 'node:crypto';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { englishPracticeLines, englishPracticeWord } from '@/shared/agent/english-practice';
import { escaleSpokenText } from '@/shared/agent/lesson-fiche';
import type { ImportedLesson } from '@/shared/agent/schema';
import { getFamilyRegistry } from '@/server/sync/family';
import { readSyncConfig } from '@/server/sync/config';
import { lessonAccess } from '@/server/famille/lesson-access';
import { comparisonGuide, numberedPassage, workedExampleLines } from '@/shared/agent/study-support';
import { spokenChart } from '@/engines/lesson-visual/activities/chart-reading';
import { alternateExamExamples, examExamples, exampleFor, notebook } from '@/engines/daily-life/examExamples';
import { lessonRevisionQuestions } from '@/engines/daily-life/lessonQuestions';
import { listLessons, type PlayableLesson } from '@/ui/lecons/data';
import englishCatalogue from '@/ui/lecons/prononciations-catalogue';
import vocabulary from '@/ui/outils/anglais/vocabulaire-catalogue';
import frenchCatalogue from '../../../public/audio/fr/manifest.json';
import { readingBlocks } from '@/ui/reading/followPassage';
import { voixAnglaise } from './english-audio';
import { voiceKey } from '@/ui/lib/audioKey';
import { readingUnits, type ReadingUnit as Unit } from '@/shared/agent/reading-voice';
import { speechRequestFor } from '@/engines/lesson-visual/activities/listening';
import { spokenLine } from '@/engines/lesson-visual/activities/dictation';
import { dialogueFile, hasPublishedDialogue, publishedDialogueAudio, readDialogueAudio } from './dialogue-audio';
import prononciation from '../../../audio/prononciation.json';
import options from '../../../audio/voix.json';
const voix = {...options, voiceId: process.env.PRECEPTEUR_FRENCH_VOICES?.split(',')[0] ?? ''};
import { fetchVoiceBytes, VoiceError } from './elevenlabs';
import { withAgentLifecycle } from './lifecycle';
import { agentDataRevision, transaction, type AgentData } from './storage';
import { ensureVoiceFile, hasVoiceFile, listVoiceFiles, readVoiceFile, voiceGeneration, type StartVoiceRequest } from './voice-cache';

/**
 * Voix des leçons et devoirs publiés (par Claude ou le parent) : chaque phrase lue à voix haute reçoit un fichier
 * ElevenLabs, avec la voix et les réglages des phrases fixes de l'application (`audio/voix.json`). La clé d'une phrase
 * est celle du client (`audioKey`), qui enchaîne ces fichiers comme ceux de `/audio/fr/`.
 *
 * - Génération en tâche de fond, après chaque publication et quand un appareil demande la liste : la publication ne
 *   l'attend pas ; en cas d’échec la phrase reste disponible à l’écrit et sera reprise plus tard.
 * - Une phrase qui contient le prénom d'un enfant de la famille n'est jamais envoyée au service vocal.
 * - Les fichiers vivent dans le cache des voix de la famille (purgé avec elle).
 */

// Une série déjà programmée reste lisible après une évolution du modèle.
// Recalculer les anciens textes, sans se fier aux choix stockés dans la fiche.
function previousSpeech(mission:SlicedHomeworkMission) {
  const n = mission.flashValidation15s?.transferStep;
  if (!n || mission.answerMode!=='self_check' || mission.aidsSource!=='agent') return [];
  const step = mission.steps[n-1];
  if (!step?.revisits || !isArithmetic(step.notion)) return [];
  const [flash,cards]=previousCalculations(step.notion,step.planAHighEnergy.instructionLine);
  if (flash.question!==mission.flashValidation15s.prompt || cards[0].question!==step.revisits[0]?.question) return [];
  const current=withEngineVariant(mission,n).steps[n-1].revisits;
  if (current?.every((c,i)=>c.question===cards[i].question && c.retry?.question===cards[i].retry?.question)) return [];
  return [...sequenceSpeech({revisits:cards}),...additionalGuidance(step.notion,cards)];
}

// Seuls les nombres issus de modèles scolaires fermés sont ajoutés à l’index.
// Ni les valeurs de la clé parent ni les réponses saisies ne font partie de ce calcul.
export function numericPassages(mission?: SlicedHomeworkMission) {
  const values = new Set<string>();
  if (!mission) return values;
  const texts = previousSpeech(mission);
  for (const variant of engineVariants(mission)) {
    const flash = variant.flashValidation15s;
    const step = variant.steps[flash.transferStep! - 1];
    texts.push(flash.prompt, flash.focusEclair30sExplanation, ...flash.options.map(o=>o.label),
      ...sequenceSpeech({revisits:step.revisits}), ...additionalGuidance(step.notion,step.revisits));
  }
  for (const text of texts) for (const {sentence} of readingUnits(text)) {
    if (/^[\d\s.,+−×÷=()\-]+$/u.test(sentence) && /\d/u.test(sentence)) values.add(sentence);
  }
  return values;
}

const MP3_MAX_BYTES = 2 * 1024 * 1024;
/** Plafond d'un passage de génération (les suivants reprennent le reste). */
const SENTENCES_PER_RUN = 1500;
/** Après un refus du service vocal (crédits, clé, limite), pas de nouvel essai avant ce délai. */
const BACKOFF_MS = 10 * 60_000;

type Delivered = { lesson?: ImportedLesson; mission?: SlicedHomeworkMission };

function push(out: string[], value: unknown) {
  if (typeof value === 'string' && value.trim()) out.push(value);
}

/** Textes d'une leçon livrée que les écrans de l'enfant lisent à voix haute (pas les mots anglais ni la phonétique). */
export function lessonSpokenTexts(lesson: PlayableLesson, separateChoices=false): string[] {
  const out: string[] = [];
  push(out, lesson.chapterTitle);
  push(out, lesson.objective);
  for (const stop of lesson.stopovers ?? []) {
    push(out, stop.title);
    // Exactement le texte que l'appareil lit pour l'escale (phrase à retenir, explication, exemple, astuce), et le résumé
    // seul, que relisent le brouillard et les échos : sans point final, sa dernière phrase n'a pas la même clé dans les deux.
    push(out, escaleSpokenText(stop));
    push(out, stop.visibleSummary);
    push(out, stop.keyPoint);
    push(out, stop.example);
    const revisits = stop.revisits ?? (lesson.lessonId.startsWith('lecon-agent-') ? autonomousSeries(stop.fogQuestionPrompt) : undefined);
    out.push(...sequenceSpeech({ discovery: stop.discovery, revisits }));
    push(out, stop.memoryHook);
    push(out, stop.memoryAid?.takeaway);
    for (const hint of stop.fogFeedback ?? []) push(out, hint);
    if (separateChoices) continue;
    push(out, stop.fogQuestionPrompt);
    push(out, stop.expectedFogAnswer);
    for (const answer of stop.expectedFogAnswers ?? []) push(out, answer);
  }
  for (const question of lessonRevisionQuestions(lesson)) {
    if (!separateChoices) push(out, question.question);
    for (const answer of question.answers) { if (!separateChoices) push(out,answer.label); push(out,answer.feedback); }
  }
  for (const item of lesson.trueOrTrapStatements ?? []) {
    push(out, item.statement);
    push(out, item.explanation);
    push(out, item.memoryAid?.takeaway);
  }
  const role = lesson.roleReversalChallenge;
  if (role) {
    push(out, role.precepteurHesitantClaim);
    push(out, role.mistakeToCorrect);
    push(out, role.memoryAid?.takeaway);
    push(out, role.victoryReplyFromPrecepteur);
  }
  push(out, lesson.roleHints?.hint);
  push(out, lesson.roleHints?.reveal);
  for (const puzzle of lesson.syllablePuzzles ?? []) push(out, puzzle.frenchMeaning);
  if (!separateChoices) for (const choices of Object.values(lesson.fogDistractors ?? {})) for (const choice of choices ?? []) push(out, choice);
  for (const hint of Object.values(lesson.fogHints ?? {})) push(out, hint);
  return out;
}

/** Textes d'un devoir livré que les écrans de l'enfant lisent à voix haute (jamais le corrigé ni la question au parent). */
export function missionSpokenTexts(mission: SlicedHomeworkMission): string[] {
  const out: string[] = [];
  push(out, mission.title);
  push(out, mission.passion20PercentHook);
  for (const step of mission.steps ?? []) {
    for (const plan of [step.planAHighEnergy, step.planBBivouac]) {
      push(out, plan?.instructionLine);
      push(out, plan?.preFilledStarter);
      push(out, plan?.secHintInverseQuestion);
    }
    push(out, step.selfCheck);
    if (mission.answerMode === 'verified_key') out.push(...sequenceSpeech(step));
    push(out, step.memoryAid?.takeaway);
    push(out, step.unitTrapWarning);
    push(out, step.completedLineForNotebook);
    for (const hint of step.hintLadder ?? []) push(out, hint);
    for (const hint of step.parentReviewedHints ?? []) push(out, hint);
    push(out, step.ballparkCheck?.prompt);
    for (const option of step.ballparkCheck?.options ?? []) {
      push(out, option.label);
      push(out, option.feedback);
    }
  }
  // Une ancienne livraison n'a pas forcément le défi que l'écran calcule.
  // Seules les séries issues de modèles fermés sont ajoutées en auto-vérification.
  out.push(...previousSpeech(mission));
  const current = withEngineVariant(mission);
  for (const variant of engineVariants(mission)) {
    const flash = variant.flashValidation15s;
    const generated = variant.steps[flash.transferStep! - 1];
    if (flash.transferStep !== current.flashValidation15s.transferStep) {
      push(out,flash.prompt);
      for (const o of flash.options) { push(out,o.label); push(out,o.feedback); }
      push(out,flash.focusEclair30sExplanation);
    }
    out.push(...sequenceSpeech({ revisits: generated.revisits }), ...additionalGuidance(generated.notion,generated.revisits));
  }
  for (const step of current.steps ?? []) {
    if (step.stepKind==='answer' && withEngineVariant(current,step.stepNumber)===current) {
      const fallback=challengeForNeeds(current,[{step:step.stepNumber,weight:3}]);
      if (fallback!==current) {
        push(out,fallback.flashValidation15s.prompt);
        for (const option of fallback.flashValidation15s.options) push(out,option.label);
        push(out,fallback.flashValidation15s.focusEclair30sExplanation);
      }
    }
    const topic = obstacleTopic(current, step);
    if (topic) out.push(...sequenceSpeech({ revisits: subjectSeries(topic,step.planAHighEnergy.instructionLine,current.practiceRotation)[1] }));
  }
  const flash = current.flashValidation15s;
  if (flash) {
    push(out, flash.prompt);
    for (const option of flash.options ?? []) { push(out, option.label); push(out, option.feedback); }
    push(out, flash.focusEclair30sExplanation);
  }
  // Les anciennes consignes de récit ne sont plus affichées. Le jeu en famille reste privé.
  return out;
}

function deliveredTexts(delivery: Delivered): string[] {
  if (delivery.lesson) return lessonSpokenTexts(delivery.lesson,true);
  if (delivery.mission) return missionSpokenTexts(delivery.mission);
  return [];
}

export { mentionsName } from '@/shared/privateText';

/** Remplacements de prononciation de l'application (`audio/prononciation.json`), sur des mots entiers (copie de `scripts/audio/generer.mjs`). */
export function applyPronunciation(text: string, rules: Record<string, string> = prononciation): string {
  let out = text;
  for (const [from, to] of Object.entries(rules)) {
    const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'gu'), to);
  }
  return out;
}

/** Nom du fichier d'une phrase : la voix et ses réglages en font partie, pour ne jamais rejouer une ancienne voix. */
export function contentVoiceFile(sentence: string): string {
  const id = createHash('sha256')
    .update(JSON.stringify(['contenu', voix.voiceId, voix.modelId, voix.outputFormat, voix.voiceSettings, prononciation, sentence]))
    .digest('hex');
  return `${id}.mp3`;
}

/** Uniquement les contenus publiés et visibles aujourd’hui, les plus récents d’abord. */
export function* visibleDeliveries(data: AgentData, children: readonly string[] | null, today: string) {
  const drafts = [...data.drafts].sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
  for (const draft of drafts) {
    const delivery = draft.delivery;
    if (draft.status !== 'published' || delivery?.status !== 'published' || delivery.child !== draft.child) continue;
    if (delivery.release_on > today) continue;
    if (children && !children.includes(draft.child)) continue;
    yield delivery as Delivered;
  }
}

export async function familyNames(): Promise<string[]> {
  const members = await getFamilyRegistry(readSyncConfig().dataDir).list();
  return members.map((member) => member.name).filter((name): name is string => typeof name === 'string');
}

async function generateSentence(sentence: string, generation: string, start?: StartVoiceRequest): Promise<Buffer> {
  const file = contentVoiceFile(sentence);
  const id = file.slice(0, -'.mp3'.length);
  return ensureVoiceFile({
    id,
    extension: 'mp3',
    generation, start,
    read: () => readVoiceFile(file, MP3_MAX_BYTES),
    generate: (key, timeout) =>
      fetchVoiceBytes(
        { text: applyPronunciation(sentence).replace(/(\d)\s*([−÷=+])\s*(?=\d)/gu,
          (_, n, op:string) => n + ({'−':' moins ', '÷':' divisé par ', '=':' égale ', '+':' plus '}[op] ?? op)), model_id: voix.modelId, voice_settings: voix.voiceSettings },
        voix.voiceId, key, timeout, voix.outputFormat, 'audio/mpeg', MP3_MAX_BYTES,
      ),
  });
}

let running: Promise<void> | null = null;
let again = false;
let pausedUntil = 0;

// Compléter également les choix lus séparément pendant les révisions.
const catalogue = new Map<string, Unit>();
const activities = [notebook,exampleFor('Mathématiques','fractions'),exampleFor('Histoire-Géographie','déserts froids')];
const activityTexts = activities.flatMap(m=>m ? [m.summary,m.example,...m.prompts.flatMap(p=>[p.text,p.explanation])] : []);
for (const text of [...Object.values(examExamples).flat(),...Object.values(alternateExamExamples).flat(),...activityTexts]) {
  for (const unit of readingUnits(text)) catalogue.set(voiceKey(unit.sentence,unit.language),unit);
}
for (const lesson of listLessons()) {
  const spoken = new Set(lessonRevisionQuestions(lesson).flatMap(q=>[q.question,...q.answers.flatMap(a=>[a.label,a.feedback])]));
  for (const text of lessonSpokenTexts(lesson)) {
    const units = [...readingUnits(text)];
    if (!units.some(unit => unit.language === 'en') &&
        !spoken.has(text)) continue;
    for (const unit of units) catalogue.set(voiceKey(unit.sentence, unit.language), unit);
  }
}

function* catalogueUnits(names: string[]) {
  for (const [key, unit] of catalogue) {
    if (!bundled(unit, key) && !mentionsName(unit.sentence, names)) yield unit;
  }
}

const bundledEnglish = new Set([...englishCatalogue.clips, ...vocabulary.themes.flatMap(theme => theme.words)].map(clip => clip.word.toLowerCase()));

function bundled(unit: Unit, key: string) {
  return unit.language === 'fr' ? Object.hasOwn(frenchCatalogue.fichiers, key)
    : unit.language === 'en' && bundledEnglish.has(unit.sentence.toLowerCase());
}

/** Estimation pour les brouillons. Ne révèle ni le cache familial ni les
 * noms exclus. La disponibilité réelle reste vérifiée après publication. */
export function previewSpeech(texts: (string|{text:string;language?:string})[], numeric?: ReadonlySet<string>) {
  const seen = new Set<string>();
  const languages = new Set<string>();
  let bundledCount = 0;
  let gaps = 0;
  for (const text of texts) for (const unit of typeof text==='string' ? readingUnits(text) : readingUnits(text.text,text.language)) {
    if (!/\p{L}/u.test(unit.sentence) && !numeric?.has(unit.sentence)) continue;
    if (unit.gapBefore) gaps++;
    const key = voiceKey(unit.sentence,unit.language);
    if (seen.has(key)) continue;
    seen.add(key);
    languages.add(unit.language);
    if (bundled(unit,key)) bundledCount++;
  }
  return { languages:[...languages], segments:seen.size, bundled:bundledCount,
    to_check_after_publication:seen.size - bundledCount, gaps };
}

type Work = { unit: Unit } | { line: ReturnType<typeof speechRequestFor> };

function pendingVoices(data: AgentData, names: string[], today: string, files: Set<string>) {
  const jobs = new Map<string, Work>();
  for (const delivery of visibleDeliveries(data, null, today)) {
    for (const unit of deliveryUnits(delivery, names)) {
      if (unit.language !== 'fr' && unit.language !== 'en') continue;
      const file = passageFile(unit);
      if (!files.has(file)) jobs.set(file, { unit });
      if (jobs.size >= SENTENCES_PER_RUN) return jobs;
    }
    for (const line of deliveryDialogues(delivery, names)) {
      if (line.language !== 'fr-FR' && line.language !== 'en-GB') continue;
      const file = dialogueFile(line);
      if (!files.has(file)) jobs.set(file, { line });
      if (jobs.size >= SENTENCES_PER_RUN) return jobs;
    }
  }
  for (const unit of catalogueUnits(names)) {
    const file = passageFile(unit);
    if (!files.has(file)) jobs.set(file, { unit });
    if (jobs.size >= SENTENCES_PER_RUN) break;
  }
  return jobs;
}

async function generateMissing(): Promise<void> {
  const snapshot = await withAgentLifecycle(async () => {
    const names = await familyNames();
    const today = localIsoDay(new Date());
    const generation = await voiceGeneration();
    const files = await listVoiceFiles();
    const revision = await agentDataRevision();
    const jobs = await transaction(data => pendingVoices(data, names, today, files), { write: false });
    return { jobs, generation, revision, names };
  });
  // Un cours retiré ou un nouveau prénom peut invalider la liste pendant
  // la génération. Contrôler juste avant l'appel payant, même après l'attente
  // d'un autre lecteur. Le réseau reste hors du verrou de la famille.
  let stale = false;
  const phase = <T>(run: () => Promise<T>) => withAgentLifecycle(async () => {
    if (await agentDataRevision() !== snapshot.revision ||
        JSON.stringify(await familyNames()) !== JSON.stringify(snapshot.names)) {
      stale = true;
      throw new VoiceError('unavailable');
    }
    return run();
  });
  const start: StartVoiceRequest = run => phase(async () => ({ response: run() }));
  let timeouts = 0;
  for (const job of snapshot.jobs.values()) {
    try {
      if ('unit' in job) await generatePassage(job.unit, snapshot.generation, start);
      else if (!await readDialogueAudio(job.line)) {
        await publishedDialogueAudio(job.line, snapshot.generation, phase);
      }
      timeouts = 0;
    } catch (error) {
      if (stale) {
        again = true;
        return;
      }
      if (!(error instanceof VoiceError) || error.code !== 'timeout' || ++timeouts >= 3) {
        const retry = error instanceof VoiceError ? error.retryAfterSeconds ?? 0 : 0;
        pausedUntil = Date.now() + Math.max(BACKOFF_MS, retry * 1000);
        return;
      }
    }
  }
}

/**
 * Lance (en tâche de fond) la génération des voix qui manquent aux contenus publiés. Sans clé ElevenLabs, ou pendant
 * la pause qui suit un refus du service, ne fait rien. Un seul passage à la fois ; une demande pendant un passage en
 * relance un autre à la fin (une publication arrivée entre-temps).
 */
export function scheduleContentVoices(): void {
  if (!process.env.ELEVENLABS_API_KEY?.trim() || Date.now() < pausedUntil) return;
  if (running) {
    again = true;
    return;
  }
  running = (async () => {
    do {
      again = false;
      await generateMissing();
    } while (again && Date.now() >= pausedUntil);
  })()
    .catch(() => {
      pausedUntil = Date.now() + BACKOFF_MS;
    })
    .finally(() => {
      running = null;
    });
}

/** Pour les tests : attend la fin du passage en cours. */
export async function settleContentVoices(): Promise<void> {
  while (running) await running;
}

/** Pour les tests : oublie la pause qui suit un refus du service. */
export function resumeContentVoices(): void {
  pausedUntil = 0;
}

export function* deliveryDialogues(delivery: Delivered, names: string[]) {
  for (const stage of delivery.lesson?.stopovers ?? delivery.mission?.steps ?? []) {
    const workshop = stage.visual?.kind === 'learning_activity' ? stage.visual.activity : undefined;
    for (const activity of [workshop, stage.support?.content, stage.support?.companion?.content]) {
      if (activity?.type !== 'listening') continue;
      for (const index of activity.lines.keys()) {
        const line = speechRequestFor(activity.lines, index);
        if (!mentionsName(spokenLine(line), names)) yield line;
      }
    }
  }
}

function* passages(delivery: Delivered) {
  const lesson = delivery.lesson;
  if (lesson) for (const stop of lesson.stopovers) {
    const language=lessonLanguage(stop,lesson.subjectBridgeColor);
    yield {text:stop.fogQuestionPrompt,language:stop.questionLanguage};
    for (const text of [...(stop.expectedFogAnswers ?? [stop.expectedFogAnswer]),...(lesson.fogDistractors?.[stop.stopoverNumber] ?? [])]) {
      if (text) yield {text,language};
    }
    for (const text of englishPracticeLines(stop)) yield { text, language: 'en' };
  }
  if (lesson?.subjectBridgeColor === 'VIOLET_ANGLAIS') {
    for (const puzzle of lesson.syllablePuzzles ?? []) {
      const text = englishPracticeWord(puzzle.fullWord);
      if (text && !lesson.pronunciation?.some(clip => clip.word.toLowerCase() === text.toLowerCase())) {
        yield { text, language: 'en' };
      }
    }
  }
  for (const stage of delivery.lesson?.stopovers ?? delivery.mission?.steps ?? []) {
    const support = stage.support;
    if (!support) continue;
    const guide = comparisonGuide(support);
    if (guide) yield { text: [...guide.steps.flatMap(step => [step.heading, step.prompt]), guide.connect].join('\n') };
    for (const doc of [support, support.companion]) {
      if (!doc) continue;
      yield { text: doc.context };
      if (doc.worked_example) yield { text: workedExampleLines(doc.worked_example).join('\n') };
      const content = doc.content;
      if (content.type === 'chart') yield { text: spokenChart(content, doc.context) };
      if (content.type === 'text') {
        const blocks = numberedPassage(content)?.groups.map(group => group.map(line => line.text).join('\n'))
          ?? readingBlocks(content.passage);
        for (const text of blocks) yield { text, language: content.language };
      }
    }
  }
}

function* deliveryUnits(delivery: Delivered, names: string[], includeBundled = false): Generator<Unit> {
  const numeric = numericPassages(delivery.mission);
  const blocks: { text: string; language?: string }[] = [
    ...deliveredTexts(delivery).map(text => ({ text })), ...passages(delivery),
  ];
  const seen = new Set<string>();
  for (const block of blocks) {
    for (const unit of readingUnits(block.text, block.language)) {
      if ((!/\p{L}/u.test(unit.sentence) && !numeric.has(unit.sentence)) || mentionsName(unit.sentence, names)) continue;
      const key = voiceKey(unit.sentence, unit.language);
      if (seen.has(key) || (!includeBundled && bundled(unit, key))) continue;
      seen.add(key);
      yield unit;
    }
  }
}

/** Inventory only. Use the same language splitting and privacy filters as playback.
 * No global cache scan, network, synthesis, recording reference or source text. */
export async function deliveryVoiceInventory(delivery: Delivered, names: string[]) {
  const groups = new Map<string, { kind: 'reading' | 'dialogue'; language: string; total: number; ready: number }>();
  const limit = 300;
  let checked = 0;
  let truncated = false;
  function count(kind: 'reading' | 'dialogue', language: string, ready: boolean) {
    const key = kind + '/' + language;
    const row = groups.get(key) ?? { kind, language, total: 0, ready: 0 };
    row.total++;
    if (ready) row.ready++;
    groups.set(key, row);
    checked++;
  }
  for (const unit of deliveryUnits(delivery, names, true)) {
    if (checked === limit) { truncated = true; break; }
    const key = voiceKey(unit.sentence, unit.language);
    count('reading', unit.language, bundled(unit, key) || await hasVoiceFile(passageFile(unit), MP3_MAX_BYTES));
  }
  const lines = new Set<string>();
  for (const line of deliveryDialogues(delivery, names)) {
    const key = dialogueFile(line);
    if (lines.has(key)) continue;
    if (checked === limit) { truncated = true; break; }
    lines.add(key);
    count('dialogue', line.language, await hasPublishedDialogue(line));
  }
  return { groups: [...groups.values()], truncated };
}

function* scopedUnits(data: AgentData, scope: readonly string[] | null, names: string[], today: string) {
  for (const delivery of visibleDeliveries(data, scope, today)) yield* deliveryUnits(delivery, names);
  yield* catalogueUnits(names);
}

/** Le client filtre les demandes avant d’envoyer une clé. Le serveur vérifie
 * à nouveau chaque autorisation, y compris si le compte a changé entre-temps. */
export async function voiceIndex(scope: readonly string[] | null) {
  const names = await familyNames();
  const today = localIsoDay(new Date());
  const units = await transaction(data => [...scopedUnits(data, scope, names, today)], { write: false });
  const files = await listVoiceFiles();
  const ready = new Set<string>();
  const pending = new Set<string>();
  for (const unit of units) {
    const key = voiceKey(unit.sentence, unit.language);
    (files.has(passageFile(unit)) ? ready : pending).add(key);
  }
  return { cles: [...ready], autorisees: [...pending] };
}

async function resolveVoice(request: Request, key: string): Promise<Unit | undefined> {
  const { scope } = await lessonAccess(request);
  if (scope instanceof Response) return;
  return voiceInScope(scope, key);
}

async function voiceInScope(scope: readonly string[] | null, key: string): Promise<Unit | undefined> {
  const names = await familyNames();
  const today = localIsoDay(new Date());
  return transaction(data => {
    for (const unit of scopedUnits(data, scope, names, today)) {
      if (voiceKey(unit.sentence, unit.language) === key) return unit;
    }
  }, { write: false });
}

const passageModel = 'eleven_flash_v2_5';

function passageFile({ sentence, language }: Unit): string {
  if (language === 'fr') return contentVoiceFile(sentence);
  const voice = language === 'en' ? voixAnglaise() : voix.voiceId;
  return createHash('sha256').update(JSON.stringify(['passage', voice, passageModel, voix.outputFormat, language, sentence])).digest('hex') + '.mp3';
}

/** Même périmètre et même clé que l'index, y compris pour les extraits en anglais. */
export async function readPublishedVoice(scope: readonly string[] | null, key: string) {
  const unit = await voiceInScope(scope, key);
  return unit ? readVoiceFile(passageFile(unit), MP3_MAX_BYTES) : null;
}

async function generatePassage({ sentence, language }: Unit, generation: string, start?: StartVoiceRequest) {
  if (language === 'fr') return generateSentence(sentence, generation, start);
  const voice = language === 'en' ? voixAnglaise() : voix.voiceId;
  if (!/^[A-Za-z0-9]{20,40}$/u.test(voice)) throw new VoiceError('unavailable');
  const id = passageFile({ sentence, language }).slice(0, -4);
  return ensureVoiceFile({
    id, extension: 'mp3', generation, start,
    read: () => readVoiceFile(id + '.mp3', MP3_MAX_BYTES),
    generate: (key, timeout) => fetchVoiceBytes(
      { text: sentence.replace(/[<>]/gu, ' '), language_code: language, model_id: passageModel },
      voice, key, timeout, voix.outputFormat, 'audio/mpeg', MP3_MAX_BYTES,
    ),
  });
}

export async function voiceOnDemand(request: Request, key: string): Promise<Buffer | null> {
  const snapshot = await withAgentLifecycle(async () => {
    const unit = await resolveVoice(request, key);
    return unit && { unit, generation: await voiceGeneration() };
  });
  if (!snapshot) return null;
  const bytes = await generatePassage(snapshot.unit, snapshot.generation);
  return withAgentLifecycle(async () => {
    const current = await resolveVoice(request, key);
    return current?.sentence === snapshot.unit.sentence && current.language === snapshot.unit.language ? bytes : null;
  });
}
