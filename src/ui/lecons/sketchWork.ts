import { contentFingerprint } from '@/stores/backupFormat';
import { z } from 'zod';
import { mapBounds, type StudyMap } from '@/engines/lesson-visual/activities/schema';

const point = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
export const sketch = z.object({
  boundary: z.array(point).max(20),
  region: z.string().max(80),
  from: z.number().int().nonnegative().max(7),
  to: z.number().int().nonnegative().max(7),
  flow: z.string().max(80),
  showFlow: z.boolean(),
});
export const initial: z.infer<typeof sketch> = {
  boundary: [],
  region: '',
  from: 0,
  to: 1,
  flow: '',
  showFlow: false,
};

export const sketchPart = (map: StudyMap) => 'croquis/' + contentFingerprint([JSON.stringify(map)]);

export const citationKey = (workKey: string, map: StudyMap) => workKey + '/citation-' + contentFingerprint([JSON.stringify(map)]);

/** Une citation intacte et unique peut être remplacée avec l'accord de l'enfant.
 * On signale les anciennes légendes sans reconstituer la limite de sa phrase. */
export function changedCitation(line: string | undefined, previous:unknown, legend:string) {
  if (!line || !legend || previous === legend) return;
  if (typeof previous === 'string' && previous && line.includes(previous)) {
    const start = line.indexOf(previous);
    const unique = start === line.lastIndexOf(previous);
    const updated = unique ? line.slice(0,start) + legend + line.slice(start+previous.length) : undefined;
    return { previous, updated };
  }
  if (line.includes(legend)) return;
  if (/Surface hachurée · |Flèche de .+ à .+ · /u.test(line)) return {previous:line, updated:undefined};
}

export function sketchModel(map: StudyMap, value: typeof initial) {
  const places = map.places;
  const hasArea =
    value.boundary.length >= 3 &&
    Math.abs(
      value.boundary.reduce((sum, p, i, a) => {
        const next = a[(i + 1) % a.length];
        return sum + p[0] * next[1] - next[0] * p[1];
      }, 0)
    ) > 0.000001;
  const hasFlow = value.showFlow && value.from !== value.to && !!places[value.from] && !!places[value.to];
  const figure: StudyMap = {
    ...map,
    regions: hasArea
      ? [{ label: 'Ma zone', meaning: value.region || 'Zone dessinée', boundary: value.boundary }]
      : undefined,
    flows: hasFlow
      ? [
          {
            from: places[value.from].label,
            to: places[value.to].label,
            meaning: value.flow || 'Déplacement dessiné',
          },
        ]
      : undefined,
  };
  const keyPoints = value.boundary.map((p) => p.map((v) => v.toLocaleString('fr-FR') + '°').join(' ; ')).join(' / ');
  const legend = [
    hasArea && value.region.trim() && 'Surface hachurée · ' + value.region.trim(),
    hasFlow &&
      value.flow.trim() &&
      'Flèche de ' + places[value.from].label + ' à ' + places[value.to].label + ' · ' + value.flow.trim(),
  ]
    .filter(Boolean)
    .join('. ');
  return {hasArea,hasFlow,figure,keyPoints,legend};
}

/** Un dessin ne peut être joint que complet, légendé et dans le fond proposé. */
export function printableSketch(map: StudyMap, raw: unknown) {
  const parsed = sketch.safeParse(raw);
  if (!parsed.success) return;
  const v = parsed.data;
  const [west,south,east,north] = mapBounds[map.base];
  if (v.boundary.some(([x,y])=>x<west || x>east || y<south || y>north)) return;
  const {hasArea,hasFlow,figure,legend} = sketchModel(map,v);
  const target = map.sketch_output;
  if (!legend || (v.boundary.length && (!hasArea || !v.region.trim())) ||
      (v.showFlow && (!hasFlow || !v.flow.trim())) ||
      ((target === 'both' || target === 'area') && !hasArea) ||
      ((target === 'both' || target === 'flow') && !hasFlow)) return;
  return {figure,legend};
}
