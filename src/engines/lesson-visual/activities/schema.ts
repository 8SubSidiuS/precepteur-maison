import { visualCards } from './visual-cards';
import { recordingKeys, recordings, trackDuration, trackKey } from './recordings';
import { blocksSchema } from './program';
import { geometrySheet, movePoint } from './geometry';
import { z } from 'zod';
import { text as plainText } from '@/shared/agent/plain-text';

const words = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\p{Cc}]+$/u);
const short = words(48);
const bounded = z.number().min(-100000).max(100000);
const percent = z.number().min(0).max(100);
const unique = (s: readonly string[]) => new Set(s).size === s.length;
const unit = z
  .string()
  .trim()
  .max(12)
  .regex(/^[^\p{Cc}]*$/u);
const names = z.array(short).min(2).max(8).refine(unique, 'Donner des étiquettes distinctes.');
const pair = z.object({ left: short, right: short }).strict();
export const responseSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('number'),
      prompt: words(180),
      value: bounded,
      unit,
      tolerance: z.number().min(0).max(1000),
    })
    .strict(),
  z.object({ type: z.literal('order'), prompt: words(180), items: names }).strict(),
  z
    .object({
      type: z.literal('pairs'),
      prompt: words(180),
      pairs: z
        .array(pair)
        .min(2)
        .max(8)
        .refine(
          (p) => unique(p.map((x) => x.left)) && unique(p.map((x) => x.right)),
          'Chaque étiquette doit avoir un partenaire unique.'
        ),
    })
    .strict(),
  z
    .object({
      type: z.literal('short_text'),
      prompt: words(180),
      accepted: z.array(words(210)).min(1).max(8),
      match: z.enum(['exact', 'keywords']).optional(),
    })
    .strict()
    .refine(
      (a) => a.match !== 'keywords' || a.accepted.every((term) => /[\p{L}\p{N}]/u.test(term)),
      'Chaque mot-clé doit contenir une lettre ou un chiffre.'
    ),
]);
export type WorkshopResponse = z.infer<typeof responseSchema>;
const pointName = z.string().regex(/^[A-Z][0-9]?$/);
const geoPoint = z
  .object({ name: pointName, x: z.number().min(0.5).max(19.5), y: z.number().min(0.5).max(13.5) })
  .strict();
const segment = z.tuple([pointName, pointName]);
const angle = z.tuple([pointName, pointName, pointName]);
const construction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('perpendicular_bisector'), points: segment, compass: z.boolean().optional() }).strict(),
  z.object({ type: z.literal('midpoint'), points: segment }).strict(),
  z.object({ type: z.literal('segment'), points: segment }).strict(),
  z.object({ type: z.literal('circle'), points: segment }).strict(),
  z.object({ type: z.literal('parallel'), points: angle }).strict(),
  z.object({ type: z.literal('perpendicular'), points: angle }).strict(),
]).describe('Objectif vérifié sur les tracés de l’enfant. AB pour segment, milieu ou médiatrice. Centre A et passage par B pour cercle. Droite de référence AB et point de passage C pour parallèle ou perpendiculaire.');
export type ConstructionGoal = z.infer<typeof construction>;
const geometry = z
  .object({
    type: z.literal('geometry'),
    move: geoPoint.optional(),
    construction: construction.optional(),
    points: z.array(geoPoint).min(1).max(12),
    segments: z.array(segment).max(18),
    lengths: z.array(segment).max(8),
    angles: z.array(angle).max(6),
    circles: z
      .array(z.object({ center: pointName, through: pointName }).strict())
      .max(6)
      .optional(),
  })
  .strict()
  .refine((a) => {
    const points = new Set(a.points.map((p) => p.name));
    const groups = [
      ...a.segments,
      ...a.lengths,
      ...a.angles,
      ...(a.circles ?? []).map((c) => [c.center, c.through]),
    ];
    return (
      (!a.move || points.has(a.move.name)) &&
      (!a.construction || (!a.move && unique(a.construction.points) &&
        a.construction.points.every(p => points.has(p)))) &&
      points.size === a.points.length &&
      unique(a.points.map((p) => [p.x, p.y].join(','))) &&
      groups.every((g) => unique(g) && g.every((p) => points.has(p)))
    );
  }, 'Chaque point a un nom et une position uniques. Les tracés doivent référencer des points distincts et présents.');
export const mapBounds = {
  france: [-5.8, 41, 10, 51.5],
  europe: [-25, 34, 45, 71],
  world: [-180, -90, 180, 90],
  mediterranean: [-7, 28, 39, 47],
} as const;
const mapPlace = z.object({
  label: short,
  lon: z.number().min(-180).max(180).describe('Longitude en degrés, ouest négatif.'),
  lat: z.number().min(-90).max(90).describe('Latitude en degrés, sud négatif.'),
}).strict();
export const map = z
  .object({
    type: z.literal('map'),
    base: z.enum(['france', 'europe', 'world', 'mediterranean']),
    places: z
      .array(mapPlace)
      .min(2)
      .max(8),
  })
  .strict()
  .refine((a) => {
    const [west, south, east, north] = mapBounds[a.base];
    return (
      unique(a.places.map((p) => p.label)) &&
      unique(a.places.map((p) => [p.lon, p.lat].join(','))) &&
      a.places.every((p) => p.lon >= west && p.lon <= east && p.lat >= south && p.lat <= north)
    );
  }, 'Les repères doivent être distincts et dans les limites du fond.');
export const mapSymbol = z.enum(['circle', 'triangle', 'square', 'diamond']);
export type MapSymbol = z.infer<typeof mapSymbol>;
const symbolMeaning = plainText(48).regex(/^[^\p{Cc}]+$/u);
export const studyMap = map.safeExtend({
  regions: z.array(z.object({
    label: symbolMeaning, meaning: plainText(100), boundary: z.array(z.tuple([z.number(),z.number()])).min(3).max(40),
  }).strict()).min(1).max(5).optional(),
  flows: z.array(z.object({ from: short, to: short, meaning: plainText(100) }).strict()).min(1).max(8).optional(),
  sketch_output: z.enum(['practice','submit','area','flow','both']).optional().describe('Avec compose_legend true. Pour un devoir, practice pour explorer, submit pour un croquis libre à rendre, area pour une surface, flow pour un trajet, both pour les deux.'),
  compose_legend: z.boolean().optional().describe('Proposer de rédiger une légende à partir des figurés.'),
  places: z.array(mapPlace.extend({ symbol: mapSymbol.optional() })).min(1).max(8).describe('Repères du globe interactif. Le moteur cadre les lieux et place leurs étiquettes.'),
  legend: z.object({ circle: symbolMeaning, triangle: symbolMeaning, square: symbolMeaning, diamond: symbolMeaning })
    .partial().strict().optional().describe('Sens de chaque forme utilisée. Pour une carte thématique, attribuer un symbol à chaque lieu.'),
}).refine(a => {
  if (a.sketch_output && !a.compose_legend) return false;
  if (a.compose_legend && a.places.length < 2) return false;
  const names = new Set(a.places.map(p=>p.label));
  const [west,south,east,north]=mapBounds[a.base];
  if(a.flows?.some(f=>f.from===f.to || !names.has(f.from) || !names.has(f.to))) return false;
  if(a.regions?.some(r=>new Set(r.boundary.map(p=>p.join(','))).size<3 || r.boundary.some(([x,y])=>x<west || x>east || y<south || y>north) ||
    Math.abs(r.boundary.reduce((sum,[x,y],i)=>{const [nx,ny]=r.boundary[(i+1)%r.boundary.length];return sum+x*ny-nx*y;},0))<1e-9)) return false;
  if (!a.legend) return a.places.every(place => !place.symbol);
  const keys = Object.keys(a.legend);
  const used = new Set(a.places.map(place => place.symbol));
  return keys.length > 0 && used.size === keys.length && keys.every(key => used.has(key as MapSymbol));
}, { path: ['legend'], message: 'Vérifiez les symboles de la légende, les contours dans le fond choisi et les deux lieux de chaque flux.' })
  .meta({
    if: { required: ['legend'] },
    then: { properties: { places: { items: { required: ['symbol'] } } } },
    allOf: [{
      if: { required: ['sketch_output'] },
      then: { required: ['compose_legend'], properties: { compose_legend: { const: true } } },
    }, {
      if: { required: ['compose_legend'], properties: { compose_legend: { const: true } } },
      then: { properties: { places: { minItems: 2 } } },
    }, ...mapSymbol.options.map(symbol => ({
      if: { properties: { places: { contains: { properties: { symbol: { const: symbol } }, required: ['symbol'] } } } },
      then: { required: ['legend'], properties: { legend: { required: [symbol] } } },
      else: { properties: { legend: { not: { required: [symbol] } } } },
    }))],
  });
export type StudyMap = z.infer<typeof studyMap>;
const ink = z.enum(['blue', 'green', 'gold', 'pink', 'grey']);
const shape = z
  .object({
    form: z.enum(['ellipse', 'box', 'line', 'arrow', 'lamp', 'motor', 'resistor']),
    x: percent,
    y: percent,
    end_x: percent,
    end_y: percent,
    color: ink,
  })
  .strict()
  .refine(
    (s) =>
      s.form !== 'line' && s.form !== 'arrow'
        ? s.x !== s.end_x && s.y !== s.end_y
        : s.x !== s.end_x || s.y !== s.end_y,
    'La forme doit avoir une étendue visible.'
  );
export const diagram = z
  .object({
    type: z.literal('diagram'),
    image: z.enum(['railway', 'childhood', 'beech', 'magnolia']).optional(),
    shapes: z.array(shape).max(48),
    zones: z
      .array(z.object({ label: short, x: percent, y: percent }).strict())
      .min(2)
      .max(8),
  })
  .strict()
  .refine(
    (a) =>
      (!!a.image || a.shapes.length > 0) &&
      unique(a.zones.map((p) => p.label)) &&
      unique(a.zones.map((p) => [p.x, p.y].join(','))),
    'Utiliser des zones distinctes.'
  );
export const studyDiagram = diagram.safeExtend({
  description: plainText(700).optional().describe('Version textuelle du dessin. Indiquer les relations utiles, le sens des flèches et les repères visuels que l’élève doit pouvoir comparer.'),
});
const chainCaption = plainText(64).regex(/^[^\p{Cc}]+$/u);
export const studyChain = z.object({
  type: z.literal('chain'),
  arrow_meaning: plainText(180).describe('Expliquer ce que les flèches représentent dans ce document, en langage courant.'),
  start: chainCaption.describe('Nom du premier élément, affiché dans un cadre.'),
  links: z.array(z.object({
    label: chainCaption.describe('Texte porté par cette flèche, par exemple un message, une transformation ou un moyen de transport.'),
    to: chainCaption.describe('Nom de l’élément atteint par la pointe. La flèche suivante repart de cet élément.'),
  }).strict()).min(1).max(5),
}).strict();

export type StudyChain = z.infer<typeof studyChain>;

const chartSeries = z
  .object({
    type: z.literal('chart'),
    style: z.enum(['line', 'bars']),
    x_label: short,
    y_label: short,
    unit,
    data: z
      .array(z.object({ x: bounded, y: bounded }).strict())
      .min(2)
      .max(12),
  })
  .strict()
  .refine(
    (a) => a.data.every((p, i) => !i || p.x > a.data[i - 1].x),
    { path: ['data'], message: 'Ordonner les abscisses de la plus petite à la plus grande, sans doublon.' }
  );
export const studyChart = chartSeries.safeExtend({
  x_unit: unit.describe('Unité de l’axe horizontal, par exemple min ou km. Chaîne vide pour un simple numéro.'),
  unit: unit.describe('Unité de l’axe vertical, par exemple °C ou cm. Chaîne vide pour un dénombrement.'),
});
export type StudyChart = z.infer<typeof studyChart>;
const graph = chartSeries.safeExtend({
  target: z.number().int().min(0).max(11),
  task: z.enum(['read', 'plot']),
}).refine(a => a.target < a.data.length, 'Choisir un point du tableau.');
const lang = z.enum(['fr-FR', 'en-GB', 'es-ES', 'de-DE', 'it-IT', 'pt-PT', 'el-GR']);
const speechLine = z
  .object({ language: lang, text: words(210), spoken_text: words(280).optional(),
    pause_between_sentences_ms: z.number().int().min(0).max(3000).optional()
      .describe('Pause ElevenLabs entre phrases dans la réplique, en ms. Par défaut 900 en anglais. 0 pour le rythme naturel.') })
  .strict();
const recordingId = z.uuid().optional().describe('Référence renvoyée par generate_listening_audio pour cette réplique.');
export const lessonSpeechRequest = speechLine.extend({
  voice_slot: z.number().int().min(0).max(7).optional(), voice_language: lang.optional(), recording_id: recordingId,
});
export const listeningLine = speechLine.extend({
  pause_after_ms: z.number().int().min(0).max(10000).optional()
    .describe('Temps pour répondre ou répéter avant la réplique suivante. Par défaut 1500 ms en anglais, 350 ms sinon.'),
  recording_id: recordingId,
  speaker: plainText(40).regex(/^[^\r\n\t]+$/u).optional()
    .describe('Rôle affiché en français, par exemple « La voyageuse ». Dans un dialogue, nommer chaque réplique et garder le même libellé pour la même personne.'),
});
export const listening = z
  .object({
    type: z.literal('listening'),
    lines: z.array(listeningLine).min(1).max(8)
      .refine(lines => lines.every(l => l.speaker) || lines.every(l => !l.speaker),
        'Nommez le rôle de chaque réplique du dialogue, ou omettez speaker pour un ensemble de phrases.')
      .meta({ anyOf: [{ items: { required: ['speaker'] } }, { items: { not: { required: ['speaker'] } } }] }),
  })
  .strict();
const excerptSeconds = z.number().min(0).refine(seconds => seconds === Math.round(seconds * 1000) / 1000,
  'Donner les secondes à la milliseconde près.');
const audioTrack = z
  .object({
    clip: z.enum(recordingKeys),
    caption: short,
    excerpt: z.object({
      start_seconds: excerptSeconds,
      end_seconds: excerptSeconds,
    }).strict().optional().describe('Bornes en secondes dans le fichier source, à la milliseconde près. Seul ce passage est entendu, en commençant à zéro dans le lecteur.'),
    sound_description: plainText(280).optional().describe('Alternative écrite que l’enfant peut ouvrir. Décrire les indices audibles sans donner la conclusion de l’exercice.'),
    markers: z
      .array(z.object({ seconds: z.number().min(0), label: short }).strict())
      .min(1)
      .max(5)
      .optional().describe('Points de réécoute en secondes depuis le début du passage joué.'),
  })
  .strict()
  .refine(t => !t.excerpt || (t.excerpt.start_seconds < t.excerpt.end_seconds && t.excerpt.end_seconds <= recordings[t.clip].duration),
    { path: ['excerpt'], message: 'Choisir un passage de durée positive compris dans cet enregistrement.' })
  .refine(
    (t) =>
      !t.markers ||
      t.markers.every(
        (m, i) => m.seconds < trackDuration(t) && (i === 0 || m.seconds > t.markers![i - 1].seconds)
      ),
    'Ordonner les repères à l’intérieur de l’extrait.'
  );
export const recordedListening = z
  .object({
    type: z.literal('recorded_listening'),
    listening_focus: plainText(180).optional().describe('Un indice à écouter, par exemple la hauteur de la première et de la dernière note de chaque passage.'),
    tracks: z
      .array(audioTrack)
      .min(1)
      .max(3)
      .refine(tracks => unique(tracks.map(trackKey)), 'Choisir des extraits distincts.')
      .refine(tracks => !tracks.some(t => t.excerpt) || unique(tracks.map(t => t.caption.normalize('NFC'))),
        'Donner un titre distinct à chaque passage.'),
  })
  .strict();
const rhythm = z
  .object({
    type: z.literal('rhythm'),
    bpm: z.number().int().min(45).max(160),
    beats: z.array(z.number().min(0.5).max(4).multipleOf(0.5)).min(2).max(12),
    timbre: z.enum(['bell', 'drum', 'reed']),
    notes: z.array(z.number().int().min(48).max(84)).min(2).max(12).optional(),
  })
  .strict()
  .refine(
    (a) => (!a.notes || a.notes.length === a.beats.length) && a.beats.reduce((n, x) => n + x, 0) <= 32,
    'Prévoir une note par attaque et au plus 32 temps.'
  );
const annotation = z
  .object({
    type: z.literal('annotation'),
    segments: z
      .array(z.object({ text: words(80), tag: short.optional() }).strict())
      .min(2)
      .max(24),
  })
  .strict()
  .refine((a) => a.segments.some((s) => !!s.tag), 'Prévoir au moins un groupe à annoter.');
const simulation = z
  .object({
    type: z.literal('simulation'),
    model: z.enum(['gears', 'proportion', 'dice', 'shadow']),
    factor: z.number().positive().max(100).optional(),
  })
  .strict()
  .refine(
    (a) => (a.model === 'dice' ? a.factor === undefined : a.model === 'shadow' ? (a.factor ?? 2) >= 1 : true),
    'Pour une ombre, le rapport écran/objet vaut au moins 1. Le dé ne prend pas de coefficient.'
  );
const meter = z
  .object({
    type: z.literal('electric_meter'),
    voltage: z.number().min(1).max(24),
    load_ohm: z.number().min(1).max(1000),
    internal_ohm: z.number().min(0.1).max(20),
  })
  .strict();
const solid = z
  .object({
    type: z.literal('solid_net'),
    width: z.number().int().min(1).max(8),
    height: z.number().int().min(1).max(8),
    depth: z.number().int().min(1).max(8),
  })
  .strict();
const scale = z
  .object({
    type: z.literal('graduated_reading'),
    instrument: z.enum(['number_line', 'cylinder', 'balance']),
    start: bounded,
    step: z.number().min(0.001).max(1000),
    divisions: z.number().int().min(2).max(20),
    tick: z.number().int().min(0).max(20),
    unit,
  })
  .strict()
  .refine(
    (a) => a.tick <= a.divisions && (a.instrument === 'number_line' || a.start >= 0),
    'La marque doit être sur la graduation et la mesure physique positive ou nulle.'
  );
const channel = z.number().int().min(0).max(100).multipleOf(5);
const lightMix = z.object({ type: z.literal('light_mix'), rgb: z.tuple([channel, channel, channel]) }).strict();
const perspective = z
  .object({
    type: z.literal('perspective'),
    vanishing_x: z.number().int().min(10).max(90),
    horizon: z.number().int().min(10).max(80),
  })
  .strict();
const microscope = z
  .object({
    type: z.literal('microscope'),
    specimen: z.literal('onion_epidermis'),
    zoom: z.number().int().min(1).max(4),
  })
  .strict();
const practice = z.object({ type: z.literal('practice') }).strict();

export const activitySchema = z.discriminatedUnion('type', [
  geometry,
  visualCards,
  map,
  diagram,
  graph,
  listening,
  recordedListening,
  rhythm,
  annotation,
  simulation,
  meter,
  blocksSchema,
  solid,
  scale,
  lightMix,
  perspective,
  microscope,
  practice,
]);
export type Activity = z.infer<typeof activitySchema>;
export type ActivityOf<T extends Activity['type']> = Extract<Activity, { type: T }>;

export const workshopSchema = z
  .object({
    kind: z.literal('learning_activity'),
    version: z.literal(1),
    instruction: words(200),
    activity: activitySchema,
    response: responseSchema.optional(),
  })
  .strict()
  .refine(
    (w) => w.activity.type !== 'practice' || w.response !== undefined,
    'Une activité de réponse doit préciser la réponse attendue.'
  )
  .superRefine((w, ctx) => {
    if (w.activity.type === 'geometry') {
      try {
        geometrySheet(w.activity);
        const {construction: goal, points, segments, circles} = w.activity;
        if (goal) {
          const [a,b,c] = goal.points.map(k => points.find(p => p.name === k)!);
          const length = Math.hypot(a.x-b.x,a.y-b.y);
          const given = segments.some(pair => pair.includes(a.name) && pair.includes(b.name));
          if (length < 0.5 || (goal.type !== 'segment' && goal.type !== 'circle' && !given))
            throw new Error('Choisir deux points distincts à au moins 5 mm et fournir le segment de référence pour cette construction.');
          if ((goal.type === 'segment' && given) ||
              (goal.type === 'midpoint' && points.some(p => Math.hypot(p.x-(a.x+b.x)/2,p.y-(a.y+b.y)/2) <= 0.1)) ||
              (goal.type === 'circle' && circles?.some(o => o.center === a.name && o.through === b.name)) ||
              (goal.type === 'parallel' && Math.abs((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x))/length <= 0.1))
            throw new Error('La construction doit être distincte des éléments déjà tracés.');
        }
        if (w.activity.move) geometrySheet(movePoint(w.activity, w.activity.move));
      } catch (error) {
        ctx.addIssue({
          code: 'custom',
          path: ['activity'],
          message: error instanceof Error ? error.message : 'Construction invalide.',
        });
      }
    }
  });
export type Workshop = z.infer<typeof workshopSchema>;
