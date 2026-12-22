import { challengeIssue } from './question-integrity';
import type { z } from 'zod';
import { discoveryKey as normal, type Discovery, type Revisits, type RevisitSituation } from './discovery';
import { demoSpeech } from './demonstration';
import { NEEDS_THE_LESSON_ON_SCREEN } from './recall';
import { inspectStepMaterial } from './homework-material';

// Une amorce de devoir est lisible avant la première réponse. Détecter les
// solutions littérales. La relecture humaine reste indispensable pour le sens.
export function revealsSolution(item: Discovery, solutions: string[]) {
  const d = item.demonstration;
  return containsSolution(
    [
      item.question,
      ...item.guesses,
      item.explanation,
      item.usefulness,
      item.application ?? '',
      item.application_example ?? '',
      ...demoSpeech(d),
      ...(d && d.type !== 'perimeter' && d.items ? d.items.map((f) => f.label) : []),
    ],
    solutions
  );
}

function containsSolution(values: string[], solutions: string[]) {
  return solutions.some((answer) => {
    const term = normal(answer);
    if (!term || /^(oui|non|vrai|faux)$/u.test(term)) return false;
    const token = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/(\d) (?=\p{L})/gu, '$1\\s*');
    const exact = new RegExp('(?:^|[^\\p{L}\\p{N}])' + token + '(?![\\p{L}\\p{N}])', 'u');
    return values.some(
      (v) => normal(v) === term || ((term.length >= 3 || /\d/u.test(term)) && exact.test(normal(v)))
    );
  });
}

export function checkSequence(
  item: { notion?: string; discovery?: Discovery; revisits?: Revisits },
  originals: string[],
  ctx: z.RefinementCtx,
  path: (string | number)[] = []
) {
  if (!item.discovery && !item.revisits) return;
  if (!item.notion)
    ctx.addIssue({
      code: 'custom',
      path: [...path, 'notion'],
      message: 'Nommer la notion à découvrir ou à réviser.',
    });
  const seen = new Set(originals.map(normal));
  function check(question: string, field: (string | number)[], name = 'question') {
    if (seen.has(normal(question)))
      ctx.addIssue({
        code: 'custom',
        path: [...path, ...field, name],
        message: 'Changer la situation, cette question est déjà utilisée.',
      });
    const material = inspectStepMaterial({ instruction: question });
    if (material.issues.length || material.figure || material.paper)
      ctx.addIssue({
        code: 'custom',
        path: [...path, ...field, name],
        message:
          'Inclure les données directement dans la question. Elle est présentée sans document ni figure.',
      });
    seen.add(normal(question));
  }
  const cards = item.revisits ?? [];
  const situations = cards.flatMap((q) => (q.retry ? [q, q.retry] : [q]));
  function checkChallenge(source: Discovery | RevisitSituation, field: (string | number)[]) {
    const d = source.demonstration;
    if (d?.type !== 'compare' || !d.challenge) return;
    check(d.challenge.question, [...field, 'demonstration', 'challenge']);
    d.items.forEach((f, i) => check(f.text, [...field, 'demonstration', 'items', i], 'text'));
    const next = d.challenge.next_case;
    if (!next) return;
    const target = [...field, 'demonstration', 'challenge', 'next_case'];
    check(next.text, target, 'text');
    check(next.question, target);
    const labels = d.items.map((f) => f.label.replaceAll('’', "'"));
    for (const name of ['text', 'question'] as const) {
      if (containsSolution([next[name].replaceAll('’', "'")], labels))
        ctx.addIssue({
          code: 'custom',
          path: [...path, ...target, name],
          message: 'Laisser choisir entre les deux titres sans les recopier dans le nouveau cas.',
        });
    }
    // L'explication est accessible même si l'enfant ne choisit pas.
    const index = situations.findIndex((card) => card === source);
    const future = situations.slice(index + 1);
    const known = [source.answer, ...d.items.map((f) => f.label)].map(normal);
    for (const name of ['text', 'question', 'result'] as const) {
      if (
        future.some(
          (q) =>
            normal(q.question) === normal(next[name]) ||
            (!known.includes(normal(q.answer)) && containsSolution([next[name]], [q.answer]))
        )
      )
        ctx.addIssue({
          code: 'custom',
          path: [...path, ...target, name],
          message: 'Changer les données du nouvel exemple pour ne pas révéler la suite.',
        });
    }
  }
  if (item.discovery) {
    check(item.discovery.question, ['discovery']);
    checkChallenge(item.discovery, ['discovery']);
    if (item.discovery.application && item.discovery.application_example)
      check(item.discovery.application, ['discovery'], 'application');
  }
  function checkCard(q: RevisitSituation, field: (string | number)[]) {
    const issue=challengeIssue(q);
    if (issue) ctx.addIssue({code:'custom',path:[...path,...field,'answer'],message:issue});
    check(q.question, field);
    checkChallenge(q, field);
    if (q.application) check(q.application, field, 'application');
    if (q.hint) {
      const material = inspectStepMaterial({ instruction: q.hint });
      const bare = q.answer.replace(/^(?:(?:les?|la|des?|du|un|une|son|sa|ses)\s+|l[’'])/iu, '');
      if (
        !normal(q.hint) ||
        material.issues.length ||
        material.figure ||
        material.paper ||
        NEEDS_THE_LESSON_ON_SCREEN.test(q.hint) ||
        normal(q.hint) === normal(q.question) ||
        normal(q.hint) === normal(q.explanation) ||
        normal(q.hint) === normal(q.answer) ||
        containsSolution([q.hint], [q.answer, bare]) ||
        (/^(oui|non|vrai|faux)$/iu.test(q.answer) &&
          new RegExp('^' + q.answer + '(?:$|[ ,.!])', 'iu').test(q.hint))
      )
        ctx.addIssue({
          code: 'custom',
          path: [...path, ...field, 'hint'],
          message: 'Donner une piste autonome, différente de la question et de sa réponse.',
        });
    }
    const d = q.demonstration;
    if (d?.type === 'perimeter') {
      const distance = 2 * (d.width + d.height) - (d.opening ?? 0);
      if (q.answer.replace(/\s/gu, '') !== String(distance) + d.unit)
        ctx.addIssue({
          code: 'custom',
          path: [...path, ...field, 'answer'],
          message: 'Indiquer la longueur obtenue par la démonstration avec son unité.',
        });
    }
  }
  cards.forEach((q, i) => {
    checkCard(q, ['revisits', i]);
    const bridge = q.bridge;
    if (bridge) {
      const later = cards.slice(i + 1).flatMap((c) => (c.retry ? [c, c.retry] : [c]));
      const unseen = [...(q.retry ? [q.retry] : []), ...later];
      const known = cards.slice(0, i + 1).map((c) => normal(c.answer));
      if (
        unseen.some(
          (c) =>
            normal(c.question) === normal(bridge) ||
            (!known.includes(normal(c.answer)) && containsSolution([bridge], [c.answer]))
        )
      )
        ctx.addIssue({
          code: 'custom',
          path: [...path, 'revisits', i, 'bridge'],
          message:
            'Expliquer le lien entre les exemples déjà vus sans dévoiler une variante ou un rappel à venir.',
        });
    }
    if (q.retry) checkCard(q.retry, ['revisits', i, 'retry']);
  });
}

type Stop = { notion?: string; fog_question: string; discovery?: Discovery; revisits?: Revisits };

export function checkLessonSequences(stops: Stop[], ctx: z.RefinementCtx) {
  if (stops.filter((s) => s.revisits).length > 2)
    ctx.addIssue({
      code: 'custom',
      path: ['stopovers'],
      message: 'Choisir deux notions au plus pour les séries de rappels.',
    });
  const originals = stops.map((o) => o.fog_question);
  const discoveries = new Set<string>();
  const series = new Set<string>();
  stops.forEach((s, i) => {
    const path = ['stopovers', i];
    checkSequence(s, originals, ctx, path);
    if (!s.notion) return;
    const key = normal(s.notion);
    if (s.discovery) {
      if (discoveries.has(key))
        ctx.addIssue({
          code: 'custom',
          path: [...path, 'discovery'],
          message: 'Une seule découverte par notion.',
        });
      discoveries.add(key);
      originals.push(s.discovery.question);
    }
    if (s.revisits) {
      if (series.has(key))
        ctx.addIssue({
          code: 'custom',
          path: [...path, 'revisits'],
          message: 'Une seule série de rappels par notion.',
        });
      series.add(key);
      originals.push(...s.revisits.flatMap((q) => (q.retry ? [q.question, q.retry.question] : [q.question])));
    }
  });
}
