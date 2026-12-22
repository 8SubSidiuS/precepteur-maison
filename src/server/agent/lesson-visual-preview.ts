import type { RouteFigure } from '@/shared/agent/route-figure';
import { routeDrawing } from '@/engines/lesson-visual/route-drawing';
import { lessonSpeech, MissingDialogueRecording } from './lesson-speech';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { excerptWav, recordingPath } from '@/engines/lesson-visual/activities/recordings';
import { artworkPath } from '@/engines/lesson-visual/activities/artworks';
import { workshopPreview } from '@/engines/lesson-visual/activities/preview';
import { speechRequestFor } from '@/engines/lesson-visual/activities/listening';
import { globePreview } from '@/engines/lesson-visual/activities/globe-preview';
import { chartDrawing, studyMapDrawing } from '@/engines/lesson-visual/activities/figures';
import { mapReadings } from '@/engines/lesson-visual/activities/map-reading';
import { chartReadingMethod, chartReadings, inverseChartReadingMethod, type ChartReading } from '@/engines/lesson-visual/activities/chart-reading';
import type { StudyChain, StudyChart, StudyMap } from '@/engines/lesson-visual/activities/schema';
import { rhythmWav } from '@/engines/lesson-visual/activities/music';
import { periodDrawing, timelineLayout, timelineDrawing, timelineReadings, periodFor, periodLabel } from '@/engines/lesson-visual/timeline';
import { timelineIntervalDrawing, type TimelineInterval } from '@/engines/lesson-visual/timeline-interval';
import { compassConstruction, expectedOpening, constructionPrompt, sheetCenter } from '@/engines/lesson-visual/compass-construction';
import sharp from 'sharp';
import type { LessonDraft } from '@/shared/agent/schema';
import { actionLabel, labDrawing, labState, manipulate, startingSettings } from '@/engines/lesson-visual/electric-lab';
import { displayedMapPlaces, mapDrawing, mapLabels, pinNumber } from '@/engines/lesson-visual/orient-map';
import { circleExploration, circleMeasures, circleState, drawCircle, drawTriangle, prompts, trianglePrompt, rightTriangleVertex, triangleExamples, triangleState } from '@/engines/lesson-visual/plane-geometry';
import { drive, light, rideResult, robotStart, sensorSpacing, track } from '@/engines/lesson-visual/line-robot';
import { robotDrawing } from '@/engines/lesson-visual/robot-drawing';
import { circuitDrawing, geometryDrawing } from '@/engines/lesson-visual/drawing';
import type { LessonVisual } from '@/engines/lesson-visual/recipe';
import type { StudyDocumentData } from '@/shared/agent/study-support';
import { chainDrawing, chainReadings } from '@/engines/lesson-visual/activities/chain';
import { circuitAction, circuitQuestion, circuitState, geometryState } from '@/engines/lesson-visual/simulation';

export async function visualResult<T extends object>(result:T, drawings:string[], audio:Uint8Array[] = []) {
  const images = await Promise.all(drawings.map(async drawing => ({
    type: 'image' as const, mimeType: 'image/png', data: (await sharp(Buffer.from(drawing), { density: 144 }).png().toBuffer()).toString('base64'),
  })));
  return { structuredContent: result, content: [{ type: 'text' as const, text: JSON.stringify(result) }, ...images, ...audio.map(bytes => ({ type: 'audio' as const, mimeType: 'audio/wav', data: Buffer.from(bytes).toString('base64') }))] };
}

export function previewStudyTimeline(timeline: Extract<StudyDocumentData['content'], { type: 'timeline' }>, interval?: TimelineInterval) {
  return visualResult({ activity: timeline.type, observations: {...timelineReadings(timeline), ...(timeline.periods && {periods:timeline.periods})} },
    [timelineDrawing(timeline, timeline.events.map(event => event.year)), ...(timeline.periods ? [periodDrawing(timeline.periods)] : []), ...(interval ? [timelineIntervalDrawing(interval)] : [])]);
}

export function previewStudyChain(chain: StudyChain) {
  return visualResult({ activity: chain.type, observations: chainReadings(chain) }, [chainDrawing(chain)]);
}

export function previewStudyChart(chart: StudyChart, reading?: ChartReading) {
  const method = reading?.axis === 'y' ? inverseChartReadingMethod : chartReadingMethod;
  return visualResult({ activity: chart.type, observations: { ...chartReadings(chart), reading_method: method } },
    [chartDrawing(chart, true, reading)]);
}

export function previewStudyMap(map: StudyMap, question: string) {
  const observations = mapReadings(map);
  return visualResult({ kind: 'learning_activity', phase: 'after', activity: map.type, question, observations: { ...observations, globe: globePreview(map.places) } },
    [studyMapDrawing(map, observations)]);
}

export async function previewLessonVisual(visual: LessonVisual, phase: 'initial' | 'after' = 'after') {
  let drawing: string;
  let result;
  if (visual.kind === 'learning_activity') {
    const artwork = visual.activity.type === 'diagram' ? visual.activity.image : undefined;
    let imageHref: string | undefined;
    if (artwork) {
      const file = await readFile(path.join(process.cwd(), 'public', artworkPath(artwork)));
      const png = await sharp(file).resize({ width: 600 }).png().toBuffer();
      imageHref = 'data:image/png;base64,' + png.toString('base64');
    }
    const preview = workshopPreview(visual, phase === 'after', imageHref);
    const { drawing, details } = preview;
    let audio: Uint8Array[] = [];
    let playback: string | undefined;
    if(visual.activity.type==='listening'){
      const { lines } = visual.activity;
      try { for (const index of lines.keys()) audio.push(await lessonSpeech(speechRequestFor(lines, index))); }
      catch (error) {
        if (error instanceof MissingDialogueRecording) playback = 'Enregistrement manquant. Écoute indisponible. Reprendre generate_listening_audio avec les répliques actuelles.';
        else throw error;
        audio = [];
      }
    }
    if (visual.activity.type === 'rhythm') audio = [rhythmWav(visual.activity)];
    if (visual.activity.type === 'recorded_listening') {
      audio = await Promise.all(visual.activity.tracks.map(async t => {
        const wav = await readFile(path.join(process.cwd(), 'public', recordingPath(t.clip)));
        return t.excerpt ? excerptWav(wav, t.excerpt) : wav;
      }));
    }
    return visualResult({
      kind: visual.kind, activity: visual.activity.type, phase,
      question: visual.instruction, observations: playback ? { ...details, playback } : details,
      response: 'response' in preview ? preview.response : visual.response,
    }, [drawing], audio);
  }
  if (visual.kind === 'historical_timeline') {
    const ordered = timelineLayout(visual).map(({ year, label }) => ({ year, label }));
    const first = ordered[0];
    const period = periodFor(first.year, visual.period);
    const after = { ordered, oldest: first, period: { ...period, label: periodLabel(period.number, first.year, visual.period) } };
    return visualResult({ kind: visual.kind, phase, initial: { events: visual.events }, after },
      [timelineDrawing(visual, phase === 'initial' ? [] : ordered.map(e => e.year), true, phase === 'after')]);
  }
  if (visual.kind === 'electric_lab') {
    const drawings:string[]=[];
    const setups=visual.setups.map(setup=>{
      const before=startingSettings(setup), control=setup.controls[0], after=manipulate(before,control);
      drawings.push(labDrawing(setup, phase==='initial'?before:after));
      return {title:setup.title, observe:setup.observe, action:actionLabel(before,control), initial:labState(setup,before),
        after:labState(setup,after),
        ...(setup.resistor ? { resistor_positions: (['wire','series','parallel'] as const).map(position => ({
          position, ...labState(setup, { ...before, resistor: position }),
        })) } : {}),
        controls:setup.controls.map(id=>actionLabel(before,id))};
    });
    return visualResult({kind:visual.kind, phase, setups}, drawings);
  }
  if (visual.kind === 'ancient_orient_map') {
    const answer=visual.places.map(id=>({place:mapLabels[id],pin:pinNumber(id)}));
    return visualResult({kind:visual.kind,phase,question:'Place '+answer[0].place+' sur la carte.',answer},
      [mapDrawing(phase==='initial'?[]:visual.places, displayedMapPlaces(visual.places))]);
  }
  if (visual.kind === 'plane_geometry') {
    const stage = visual.stage;
    const meta = { kind: visual.kind, stage, phase, question: prompts[stage] };
    if (stage === 'circle_point' || stage === 'circle_radius') {
      const diameter = stage === 'circle_radius';
      const figure = circleExploration(stage, visual.construction);
      const initial = circleState(figure.initial, diameter ? 0 : 45, figure);
      const after = circleState(figure.target, diameter ? 0 : 135, figure);
      const shown = phase === 'initial' ? initial : after;
      result = { ...meta, question: figure.question, initial, after, measurements: circleMeasures(shown, figure, diameter),
        point_labels: { center: figure.center, moving: figure.point, ...(diameter && { opposite: figure.opposite }) } };
      drawing = drawCircle(shown, diameter, figure, true);
      if (visual.construction) {
        const task = visual.construction;
        const built = compassConstruction(task, sheetCenter, expectedOpening(task), true);
        const empty = compassConstruction(task, null, 1, false);
        return visualResult({ ...result, construction: { prompt: constructionPrompt(task),
          radius_cm: built.radius, diameter_cm: built.diameter, program: built.program } },
          [drawing, phase === 'initial' ? empty.drawing : built.drawing]);
      }
    } else {
      const angles = stage === 'triangle_angles';
      const initial = triangleState(angles ? triangleExamples.Isocèle : triangleExamples.Quelconque);
      const after = triangleState(angles ? triangleExamples.Équilatéral : rightTriangleVertex(visual.right_angle_at));
      result = { ...meta, question: trianglePrompt(stage, visual.right_angle_at), initial, after };
      const shown = phase === 'initial' ? initial : after;
      drawing = drawTriangle(shown, angles ? 'with-readout' : false);
    }
  } else if (visual.kind === 'line_robot') {
    const path = track('gauche');
    const poses = drive(path, 33, 48, visual.stage === 'predict');
    const sensor = visual.stage === 'sensor';
    const initial = { light: light(robotStart, 25, path), left: light(robotStart, -sensorSpacing, path), right: light(robotStart, sensorSpacing, path) };
    const after = sensor ? { light: light(robotStart, -sensorSpacing, path) } : { result: rideResult(poses, path), direction: 'gauche' };
    result = { kind: visual.kind, stage: visual.stage, phase, initial, after };
    drawing = robotDrawing(
      path,
      phase === 'initial' || sensor ? [robotStart] : poses,
      sensor ? (phase === 'initial' ? 25 : -sensorSpacing) : null,
      sensor ? undefined : phase === 'initial' ? { left: 40, right: 40 } : { left: 33, right: 48 },
    );
  } else if (visual.kind === 'circuit') {
    const initial = circuitState(visual, false), after = circuitState(visual, true);
    result = { kind: visual.kind, phase, initial, after, question: circuitQuestion(visual), action: circuitAction(visual) };
    drawing = circuitDrawing(visual, phase === 'initial' ? initial : after);
  } else {
    const initial = geometryState(visual, visual.start_cm), after = geometryState(visual, visual.try_cm);
    result = { kind: visual.kind, phase, initial, after, question: 'Que remarques-tu lorsque M se déplace ?' };
    drawing = geometryDrawing(visual, phase === 'initial' ? initial : after);
  }
  return visualResult(result,[drawing]);
}

/** Compatible with clients that only discover the original draft tools. */
export async function previewDraftStopovers(draftResult: object, stopovers: (Pick<LessonDraft['stopovers'][number],'title'|'visual'> & { figure?: RouteFigure })[], unit: 'step'|'stopover'='stopover') {
  const previews = [];
  const media = [];
  // Bound memory to one stopover's render at a time. Only caller-supplied recipes are rendered.
  for (const [index, stopover] of stopovers.entries()) {
    if (stopover.figure) {
      const sketch = await visualResult({ activity: 'route', [unit]: index + 1, title: stopover.title, images: 1 }, [routeDrawing(stopover.figure)]);
      previews.push(sketch.structuredContent);
      media.push(...sketch.content.filter(item => item.type === 'image'));
    }
    if (!stopover.visual) continue;
    const preview = await previewLessonVisual(stopover.visual);
    const drawings = preview.content.filter(item => item.type === 'image');
    previews.push({ [unit]: index + 1, title: stopover.title, images: drawings.length, ...preview.structuredContent });
    media.push(...preview.content.filter(item => item.type !== 'text'));
  }
  const result = { ...draftResult, visual_previews: previews };
  return { structuredContent: result, content: [{ type: 'text' as const, text: JSON.stringify(result) }, ...media] };
}
