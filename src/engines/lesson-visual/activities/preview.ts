import { acceptedLabels } from './fraction-cards';
import { cardsDrawing } from './card-drawing';
import { cardChoices, graphicDescription } from './visual-cards';
import { globePreview } from './globe-preview';
import { spokenLine } from './dictation';
import { LANGUAGE_LABELS, listeningLabel } from './listening';
import { annotationGroups, initialOrder } from './text';
import { observe, sampleDials } from './observation';
import { recordings, trackDuration } from './recordings';
import { scaleDrawing } from './scale';
import { isScaleAnswer, readScale, scaleAnswer } from './scale-reading';
import { solidFacts } from './solid-reading';
import { meterDrawing, meterState } from './meter';
import { inspectMeasurement } from './geometry-reading';
import { geometrySheet, movePoint } from './geometry';
import { programmingLesson } from './program';
import { createExecution, describeWorldState, evaluateGoal, runExecution } from '../../programming/interpreter';
import { chartDrawing, markers, placeDrawing, textPanel } from './figures';
import { gearPrompt, gearQuestion } from './gears';
import { gearDrawing, rollDice, simulate, simulationDrawing, solidDrawing } from './models';
import { beatTimes } from './music';
import { circle, label, line, svg } from '../drawing';
import type { Execution } from '../../programming/types';
import type { Workshop } from './schema';

export function workshopPreview(w: Workshop, after: boolean, imageHref?: string) {
  const a = w.activity;
  switch (a.type) {
    case 'visual_cards': {
      const choices = cardChoices(a);
      return {
        drawing: cardsDrawing(a, after),
        details: {
          choices,
          cards: a.cards.map(card => {
            const { clue, focus, graphic, label, explanation } = card;
            const accepted = after && acceptedLabels(card, choices, w.instruction);
            return {
              clue, focus, ...(graphic && { description: graphicDescription(graphic) }),
              ...(after && { label, explanation }),
              ...(accepted && accepted.length > 1 && { accepted_labels: accepted }),
            };
          }),
        },
      };
    }
    case 'geometry': {
      const measurement = inspectMeasurement(w);
      const shown = after ? measurement?.solved ?? (a.move ? movePoint(a, a.move) : a) : measurement?.initial ?? a;
      const sheet = geometrySheet(shown, undefined, after ? measurement?.names : undefined);
      return {
        drawing: sheet.drawing,
        details: {
          points: shown.points,
          segments: a.segments,
          measurements: sheet.measures,
          ...(measurement?.check && { measurement_check: measurement.check }),
          instruments: ['règle', 'compas', 'équerre', 'rapporteur'],
        },
      };
    }
    case 'map':
    case 'diagram': {
      const pins = markers(a);
      return {
        drawing: placeDrawing(a, after ? pins.map((_, i) => i) : [], imageHref),
        details: { ...(a.type === 'map' && { globe: globePreview(a.places) }), legend: pins.map((p, i) => ({ pin: i + 1, label: p.label })) },
      };
    }
    case 'chart':
      return {
        drawing: chartDrawing(a, after || a.task === 'read'),
        details: { data: a.data, target: a.data[a.target], unit: a.unit },
      };
    case 'light_mix':
    case 'perspective':
    case 'microscope':
      return observe(a, sampleDials(a, after));
    case 'graduated_reading': {
      const tick = after ? (a.tick < a.divisions ? a.tick + 1 : a.tick - 1) : a.tick;
      return {
        drawing: scaleDrawing(a, tick),
        response: !w.response || isScaleAnswer(w.response) ? scaleAnswer(a, tick, w.response) : w.response,
        details: { tick, value: readScale(a, tick), unit: a.unit, step: a.step, start: a.start, divisions: a.divisions,
          instrument: a.instrument, reading: 'En entraînement, la correction suit la marque. La phase after montre un déplacement d’une graduation. Pour une lecture simple, omettre response.' },
      };
    }
    case 'electric_meter':
      return {
        drawing: meterDrawing(a, after, 'both'),
        details: { load: meterState(a, false), bypass: meterState(a, true) },
      };
    case 'solid_net':
      return {
        drawing: solidDrawing(a, after ? 0 : 100, 0),
        details: { ...solidFacts(a), view: after ? 'net' : 'closed',
          note: 'Les nombres de faces, d’arêtes et de sommets concernent le solide fermé. Les longueurs sont en centimètres.' },
      };
    case 'simulation': {
      if (a.model === 'gears') {
        const target = gearQuestion(gearPrompt(w.instruction, w.response));
        const input = target ?? (after ? 6 : 1);
        const hidden = target !== undefined && !after;
        return {
          drawing: gearDrawing(a, input, hidden),
          details: { ...simulate(a, input), result_hidden: hidden,
            note: 'factor = dents de la roue 2 ÷ dents de la roue 1. Les dents ne sont dessinées que si teeth est renseigné.' },
        };
      }
      const input = a.model === 'dice' ? 100 : after ? 6 : 1;
      // A repeatable sample keeps the image and observations aligned across MCP previews.
      let seed = 415;
      const counts =
        a.model === 'dice' && after
          ? rollDice(input, () => {
              seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
              return seed / 4294967296;
            })
          : undefined;
      return {
        drawing: simulationDrawing(a, input, counts),
        details: {
          ...simulate(a, input),
          ...(counts && { sample_counts: counts }),
          ...(a.model === 'dice' && {
            note: 'Exemple de tirage dans l’aperçu après manipulation. Chaque série de l’enfant est aléatoire.',
          }),
        },
      };
    }
    case 'blocks': {
      const spec = programmingLesson(a);
      const exec = after ? runExecution(spec.program, spec.scene) : createExecution(spec.program, spec.scene);
      return {
        drawing: programDrawing(exec),
        details: {
          program: spec.program,
          state: exec.state,
          steps: exec.steps,
          feedback: describeWorldState(exec.state),
          goal: evaluateGoal(exec),
        },
      };
    }
    case 'recorded_listening':
      return {
        drawing: textPanel(
          a.tracks.flatMap((t) => [t.caption, ...(t.markers ?? []).map((m) => m.seconds + ' s · ' + m.label)])
        ),
        details: { ...(a.listening_focus && { listening_focus: a.listening_focus }),
          tracks: a.tracks.map(t => ({ ...t, ...recordings[t.clip],
            ...(t.excerpt && { source_duration_seconds: recordings[t.clip].duration, duration: trackDuration(t) }) })) },
      };
    case 'listening':
      return {
        drawing: textPanel(
          after ? a.lines.map((l) => [l.speaker, LANGUAGE_LABELS[l.language], l.text].filter(Boolean).join(' · '))
            : a.lines.map((_, i) => 'Écouter ' + listeningLabel(a.lines, i))
        ),
        details: {
          lines: a.lines.map((lineItem) => ({ ...lineItem, spoken_text: spokenLine(lineItem) })),
          playback: 'Voix de Précepteur. Une piste WAV par phrase, dans l’ordre du lecteur.',
        },
      };
    case 'rhythm':
      return {
        drawing: textPanel([a.bpm + ' battements par minute', a.beats.length + ' frappes : ' + a.beats.join(' · ') + ' temps']),
        details: { onsets_seconds: beatTimes(a), timbre: a.timbre },
      };
    case 'annotation':
      return {
        drawing: textPanel(
          after
            ? annotationGroups(a.segments).map((s) => s.text + (s.tag ? ' — ' + s.tag : ''))
            : [
                annotationGroups(a.segments)
                  .map((s) => s.text)
                  .join(' '),
              ]
        ),
        details: { segments: a.segments },
      };
    case 'practice':
      if (w.response?.type === 'order') {
        const items = after ? w.response.items : initialOrder(w.response.items);
        return { drawing: textPanel([w.response.prompt, ...items.map((s, i) => (i + 1) + '. ' + s)]), details: { mode: 'order', items } };
      }
      return { drawing: textPanel([w.response!.prompt]), details: { mode: w.response!.type } };
  }
}

function programDrawing({ scene, state }: Execution) {
  const k = Math.min(260 / scene.width, 174 / scene.height),
    left = (360 - k * scene.width) / 2,
    top = 12;
  const x = (v: number) => left + (v + 0.5) * k,
    y = (v: number) => top + (v + 0.5) * k;
  const shapes: string[] = [];
  for (let i = 0; i <= scene.width; i++)
    shapes.push(line(left + i * k, top, left + i * k, top + scene.height * k, '#a9bbc0'));
  for (let i = 0; i <= scene.height; i++)
    shapes.push(line(left, top + i * k, left + scene.width * k, top + i * k, '#a9bbc0'));
  scene.obstacles.forEach((p) => shapes.push(label(x(p.x), y(p.y) + 5, '×')));
  shapes.push(
    circle(x(scene.goal.x), y(scene.goal.y), k * 0.34, '#e7c76a'),
    label(x(state.x), y(state.y) + 4, { north: '↑', south: '↓', east: '→', west: '←' }[state.direction])
  );
  shapes.push(label(180, 209, 'Cap : case (' + (state.x + 1) + ', ' + (state.y + 1) + ') · Rond jaune = arrivée'));
  return svg(223, shapes);
}
