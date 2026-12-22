import type { MonoconsigneStep as Step, SlicedHomeworkMission as Mission } from '@/ai/schemas/monoconsigne.schema';
import { isPaperLine } from '@/shared/paper';
import type { LessonVisual } from '@/engines/lesson-visual/recipe';
import { studentActivity } from '@/engines/lesson-visual/activities/geometry-reading';
import { geometrySheet } from '@/engines/lesson-visual/activities/geometry';
import { triangleState } from '@/engines/lesson-visual/plane-geometry';
import { checkConstruction } from '@/engines/geometry/constructionCheck';
import { replay } from '@/engines/geometry/figure';
import { isFeuilleDraft } from '@/ui/outils/geometrie/draft';
import { compassWorkKey, readConstruction } from '@/ui/lecons/compassWork';
import { validPins, validPosition, visualWorkKey } from '@/ui/lecons/activities/visualWork';
import { versionOf } from '@/ui/lecons/activities/VisualCards';
import { stepDraftKey } from './stepDraft';

// Le cahier enregistre le support utilisé, sans recopier une réponse graphique.
export function completedMedium(step: Step, line?: string) {
  const n = step.stepNumber;
  if (isPaperLine(n, line)) return 'paper';
  if (!line || step.stepKind !== 'check') return;
  const label = line.replace(/\.$/u, '');
  if (label === n + ') Travail fait sur papier') return 'paper';
  if (label === n + ') Activité sur écran' || label === n + ') Étape à reprendre') return 'screen';
  if (label === n + ') Action terminée') return 'check';
}

type Exercise = { visual: LessonVisual; title: string; paperPractice?: boolean };
export function visualExercise(step: Step): Exercise | undefined {
  const visual = step.visual;
  if (visual?.kind === 'learning_activity') {
    const a = visual.activity;
    if (a.type === 'geometry') return { title: 'Figure', visual };
    if (a.type === 'map') return { title: 'Carte', visual };
    if (a.type === 'visual_cards' && step.stepKind === 'check') return { title: 'Classement', visual };
  }
  if (visual?.kind === 'ancient_orient_map') return { title: 'Carte', visual };
  if (visual?.kind === 'plane_geometry' && visual.stage.startsWith('triangle_')) return { title: 'Triangle', visual };
  if (visual?.kind === 'plane_geometry' && visual.construction) return { title: 'Cercle', visual };
  if (visual?.kind === 'perpendicular_bisector') return { title: 'Médiatrice', visual };
  // Sans coordonnées de la feuille, proposer une figure distincte et ne jamais
  // attribuer la réussite de cet exemple à la construction faite sur papier.
  const text = step.planAHighEnergy.instructionLine;
  if (
    visual ||
    step.stepKind !== 'check' ||
    !/médiatrice/iu.test(text) ||
    !/\[AB\]/u.test(text) ||
    !/compas/iu.test(text) ||
    !/(?:fiche|papier|feuille)/iu.test(text)
  )
    return;
  const inclined = /figure|niveau 2/iu.test(text);
  return {
    title: 'Médiatrice sur écran',
    paperPractice: true,
    visual: {
      kind: 'learning_activity',
      version: 1,
      instruction: 'Construis la médiatrice de [AB]. Garde les deux tracés du compas.',
      activity: {
        type: 'geometry',
        points: [
          { name: 'A', x: 6, y: inclined ? 5 : 7 },
          { name: 'B', x: 14, y: inclined ? 9 : 7 },
        ],
        segments: [['A', 'B']],
        lengths: [],
        angles: [],
        construction: { type: 'perpendicular_bisector', points: ['A', 'B'], compass: true },
      },
    },
  };
}

type Report = { status: 'ready' | 'adjust' | 'done' | 'observe'; message: string; details?: string[] };
const missing: Report = { status: 'ready', message: 'Aucun essai enregistré. Tu peux essayer ici.' };

export function visualReport(
  mission: Mission,
  step: Step,
  visual: LessonVisual,
  drafts: Record<string, unknown>
): Report {
  const key = stepDraftKey(mission.missionId, step.stepNumber);
  if (visual.kind === 'learning_activity') {
    const a = studentActivity(visual);
    const id = visualWorkKey(key, a);
    const raw = drafts[id];
    if (a.type === 'map' && validPins(raw, a.places.length)) {
      const total = a.places.length;
      const correct = raw.current.filter((v, i) => v === i).length;
      const details = raw.first.flatMap((first, i) => {
        if (first === i || first === -1) return [];
        const action =
          raw.current[i] === i ? 'Tu as ensuite trouvé le bon repère.' : 'Cherche le repère ' + (i + 1) + '.';
        return [
          a.places[i].label + ' · Au premier essai, tu as choisi le repère de ' + a.places[first].label + '. ' + action,
        ];
      });
      return {
        status: correct === total ? 'done' : 'adjust',
        message:
          correct === total
            ? 'Tous les lieux sont bien placés.'
            : 'Repères trouvés · ' + correct + ' sur ' + total + '. Continue sur la carte.',
        details,
      };
    }
    if (a.type === 'geometry') {
      if (a.move) {
        const pos = drafts[id + '/mobile'];
        if (validPosition(pos, a))
          return {
            status: 'observe',
            message: 'Position de ' + a.move.name + ' enregistrée. Compare les mesures avant et après.',
          };
      }
      if (!isFeuilleDraft(raw) || !raw.cursor) return missing;
      const ops = raw.ops.slice(0, raw.cursor);
      const base = geometrySheet(a).ops;
      if (a.construction) return checkConstruction(base, ops, a.construction);
      const result = replay([...base, ...ops], base.length);
      return {
        status: 'observe',
        message: 'Ton tracé est enregistré. Je ne peux pas le vérifier : compare-le avec la consigne.',
        details: result.program,
      };
    }
    if (a.type === 'visual_cards') {
      const v = drafts['support/' + key + '/fiches'] as { index: number; solved: boolean; version: number } | undefined;
      if (
        v?.version === versionOf(a) &&
        Number.isInteger(v.index) &&
        v.index >= 0 &&
        v.index < a.cards.length &&
        typeof v.solved === 'boolean'
      ) {
        const count = v.index + Number(v.solved);
        return {
          status: count === a.cards.length ? 'done' : 'adjust',
          message: 'Fiches bien classées : ' + count + ' sur ' + a.cards.length + '.',
          details: a.cards.slice(0, count).map((c) => c.clue + ' → ' + c.label),
        };
      }
    }
  }
  if (visual.kind === 'plane_geometry' && visual.stage.startsWith('triangle_')) {
    const p = drafts['support/' + compassWorkKey(mission, step) + '/sommet'] as { x: number; y: number } | undefined;
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) <= 3 && p.y >= 0.5 && p.y <= 4.5) {
      const shape = triangleState(p);
      if (visual.right_angle_at) {
        const at = visual.right_angle_at;
        return Math.abs(shape.angles[at] - 90) < 1e-7
          ? { status: 'done', message: 'Le triangle est rectangle en ' + at + '.' }
          : { status: 'adjust', message: 'Regarde l’angle en ' + at + '. Déplace C pour obtenir 90°.' };
      }
      return { status: 'observe', message: 'Ton triangle est ' + shape.name + '. Compare ses côtés et ses angles.' };
    }
  }
  if (visual.kind === 'plane_geometry' && visual.construction) {
    const work = readConstruction(drafts[compassWorkKey(mission, step)], visual.construction);
    if (work)
      return work.traced
        ? {
            status: 'done',
            message: 'Cercle tracé avec le bon rayon de ' + String(work.opening).replace('.', ',') + ' cm.',
          }
        : { status: 'adjust', message: 'Le centre est placé. Vérifie l’ouverture du compas puis trace le cercle.' };
  }
  if (visual.kind === 'ancient_orient_map') {
    const p = drafts[visualWorkKey(key, visual.places)] as { index: number; choice: string } | undefined;
    if (p && Number.isInteger(p.index) && p.index >= 0 && p.index <= visual.places.length) {
      const solved = p.index + Number(p.index < visual.places.length && p.choice === visual.places[p.index]);
      return {
        status: solved === visual.places.length ? 'done' : 'adjust',
        message: 'Lieux bien placés : ' + solved + ' sur ' + visual.places.length + '.',
      };
    }
  }
  if (visual.kind === 'perpendicular_bisector') {
    const p = drafts[visualWorkKey(key, visual)] as { moved: boolean; answer: string } | undefined;
    if (p?.moved)
      return p.answer === 'MA = MB'
        ? { status: 'done', message: 'Bien vu, MA et MB sont égales.' }
        : { status: 'adjust', message: 'Compare les deux distances entre M et les extrémités du segment.' };
  }
  return missing;
}
