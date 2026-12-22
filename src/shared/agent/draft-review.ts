import { autonomousSeries } from './subject-practice';
import { practicePlan } from './practice-plan';
import { previewSequence } from './discovery';
import { reviewMissionMaterials } from './homework-material';
import { recallAvailability } from './recall';
import type { LessonDraft, MissionDraft } from './schema';

// Même contrôle en simulation MCP et au moment de la relecture. Aucun appel audio
// ni publication. Les messages décrivent un point à vérifier, jamais une note.
const documentWords = /(?:sur (?:la carte|le (?:schéma|dessin|plan|graphique))|dans (?:le tableau|ce document)|ci-dessous|ci-contre|d’après l’image)/iu;
function containsAnswer(text: string, answer: string) {
  const clean = (s: string) => ' ' + s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
  return answer.trim().length >= 3 && clean(text).includes(clean(answer));
}

export function draftReview(draft: LessonDraft | MissionDraft, plan = practicePlan(draft)) {
  const checks: string[] = [];
  if (plan.context_to_check?.length || plan.document_stops?.length || plan.role_needs_document)
    checks.push('Rendre la consigne autonome avec les seules données utiles. Si le document est indispensable, prévoir une vérification avec un adulte.');
  if (plan.due_status === 'unknown') checks.push('Date de rendu inconnue. Ne pas déduire une échéance de la date de publication.');
  if ('stopovers' in draft) {
    draft.stopovers.forEach((s, i) => {
      const row = 'Escale ' + (i + 1) + ' · ';
      if (!s.support && !s.visual && documentWords.test(s.fog_question)) checks.push(row + 'Joindre le document cité.');
      if (s.visual && !s.support && !s.revisits && !autonomousSeries(s.fog_question)) checks.push(row + 'Cette question a besoin de l’activité à l’écran. Pour la question éclair de 20 secondes, prévoir une question qui se comprend sans elle.');
      if (!s.notion) checks.push(row + 'Nommer la notion, pour la retrouver dans un autre exercice.');
      if (!s.fog_feedback) checks.push(row + 'Prévoir un indice pour chaque réponse fausse.');
      else if (new Set(s.fog_feedback).size < s.fog_feedback.length) checks.push(row + 'Plusieurs indices sont identiques. En écrire un différent pour chaque réponse fausse.');
      const answers = Array.isArray(s.fog_answer) ? s.fog_answer : [s.fog_answer];
      if (answers.some(a => [s.fog_question, s.fog_hint, ...(s.fog_feedback ?? [])].some(t => containsAnswer(t, a))))
        checks.push(row + 'Vérifier que la question et ses indices ne donnent pas déjà la réponse.');
    });
  } else if (draft.homework_mode !== 'organize_only') {
    const materials = reviewMissionMaterials(draft);
    draft.steps.forEach((s, i) => {
      const row = 'Étape ' + (i + 1) + ' · ';
      for (const issue of materials.steps[i].issues) checks.push(row + issue);
      if (s.kind !== 'answer') return;
      if (!s.notion && !plan.steps?.some(step => step.step === i + 1 && step.engine)) checks.push(row + 'Nommer la notion travaillée.');
      if (new Set(s.hints).size < s.hints.length) checks.push(row + 'Des indices sont identiques. Chaque indice doit aider un peu plus que le précédent.');
      const t = s.transfer;
      if (!t) return;
      if (documentWords.test(t.question)) checks.push(row + 'Le Défi Flash doit se comprendre sans document.');
      if (t.question.trim() === s.instruction.trim()) checks.push(row + 'Le Défi Flash répète la question de l’étape. Changer la situation ou les nombres.');
      if ([t.question, ...t.distractors.map(o => o.feedback)].some(v => containsAnswer(v, t.answer)))
        checks.push(row + 'Vérifier que les indices du Défi Flash ne donnent pas la réponse.');
    });
    if (plan.variant !== 'engine' && draft.steps.some(s => s.kind === 'answer') && !draft.steps.some(s => s.transfer))
      checks.push('Si c’est utile, ajouter un Défi Flash : une nouvelle question qui vérifie la méthode sur un autre exemple.');
  }
  const lesson = 'stopovers' in draft;
  const rows = lesson ? draft.stopovers : draft.steps;
  const discoveries = rows.flatMap((s,i)=>s.discovery || s.revisits
    ? [{position:i+1,notion:s.notion,...previewSequence(s)}] : []);
  discoveries.forEach(({reviews,position})=>reviews?.forEach(q=>{
    for (const card of q.retry ? [q, q.retry] : [q]) {
      if ([card.question, card.hint ?? '', ...card.distractors.map(o=>o.feedback)].some(t=>containsAnswer(t,card.answer)))
        checks.push('Rappel prévu '+q.target_day+' jours après · '+(lesson ? 'escale ' : 'étape ')+position+(card === q ? '' : ' · autre exemple')+' · Vérifier que les indices ne donnent pas la solution.');
    }
  }));
  if (discoveries.some(d=>d.after?.application_example || d.reviews?.some(q=>q.application_example || q.retry?.application_example)))
    checks.push('Relire la question « Avec tes mots » sans ouvrir son exemple. Vérifier que la formulation proposée explique le raisonnement et laisse les prochains exercices à résoudre.');
  if (discoveries.some(d=>d.reviews?.some(q=>!q.hint || (q.retry && !q.retry.hint))))
    checks.push('Prévoir un indice facultatif pour aider à commencer sans donner la solution.');
  if (discoveries.some(d=>d.reviews?.some(q=>q.hint_focus || q.retry?.hint_focus)))
    checks.push('Ouvrir « Voir l’indice dans la question ». Vérifier que les mots soulignés aident à raisonner sans donner la réponse. S’il y a un croquis, vérifier ses mesures.');
  if (discoveries.some(d=>d.after?.demonstration || d.reviews?.some(q=>q.demonstration || q.retry?.demonstration)))
    checks.push('Essayer chaque démonstration après la réponse. Vérifier que les exemples et les mesures correspondent à la question.');
  const models = discoveries.flatMap(d=>[d.after?.demonstration,...(d.reviews ?? []).flatMap(q=>[q.demonstration,q.retry?.demonstration])]);
  if (models.some(demo=>demo?.type==='bars'))
    checks.push('Vérifier le schéma en barres. Le point d’interrogation doit correspondre à ce qui est demandé. Vérifier ensuite les parts, le total et l’unité du calcul.');
  const challenges = models.flatMap(demo=>demo?.type==='compare' && demo.challenge ? [demo.challenge] : []);
  if (challenges.length)
    checks.push('Essayer « Comment faire la différence ? » avant de lire les titres. Vérifier qu’un seul cas convient et que les indices expliquent la différence sans donner la solution d’un autre exercice.');
  if (challenges.some(c=>c.next_case))
    checks.push('Ouvrir « Essayer un autre exemple ». Vérifier que le contexte change, qu’un seul titre convient et que l’explication aide à écarter l’autre choix.');
  if (discoveries.some(d=>d.reviews?.some(q=>q.bridge)))
    checks.push('Comparer chaque rappel au précédent. Vérifier que le lien explique une méthode valable dans les deux cas et laisse les prochains exemples à résoudre.');
  if (discoveries.some(d=>d.reviews?.some(q=>q.retry)))
    checks.push('Comparer chaque rappel avec son autre exemple. Garder la même méthode et la même difficulté. Vérifier le point commun et les deux corrigés.');
  else if (discoveries.some(d=>d.reviews))
    checks.push('Si une confusion est probable, préparer un autre exemple pour le deuxième essai.');
  if (!discoveries.length && !plan.revisit_series && (lesson || draft.steps.some(s=>s.kind==='answer') && draft.homework_mode !== 'organize_only'))
    checks.push('Pour une notion importante, ajouter une question de départ sans note, une utilité concrète et trois rappels variés.');
  if (discoveries.length) checks.push('Essayer chaque question de départ et chaque rappel. Vérifier les explications. Rien ne doit y donner la réponse de l’exercice principal.');
  const minutes = lesson ? 2 * rows.length + 2 : 2 * rows.length + (draft.homework_mode === 'organize_only' ? 0 : 1);
  return {
    practice_plan: plan,
    estimated_minutes: minutes + discoveries.filter(s => s.before).length,
    discoveries,
    revision_targets: lesson ? draft.stopovers.map((s, index) => ({
      stopover: index + 1, notion: s.notion ?? null, question: s.fog_question,
      availability: recallAvailability(s.fog_question, Array.isArray(s.fog_answer) ? s.fog_answer : [s.fog_answer],
        s.fog_distractors, !!s.support, !!s.visual),
      check: 'Vérifier que cette question fait utiliser précisément cette notion.',
    })) : [],
    documents: rows.filter(s => s.support || s.visual).length,
    suggestions: checks,
    manual_checks: [
      'Vérifier que chaque question fait bien travailler la notion annoncée.',
      'Répondre à chaque question avec seulement ce que l’enfant voit, puis comparer avec la réponse attendue.',
      'Ouvrir les documents sur un téléphone et sur un ordinateur. Écouter chaque enregistrement jusqu’au bout.',
    ],
  };
}
