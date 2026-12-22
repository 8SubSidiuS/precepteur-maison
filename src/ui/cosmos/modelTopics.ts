import type { ObservatoireEntryOrigin } from './entryOrigin';

export const ballQuestion = 'Pourquoi mon ballon tombe-t-il ?';

export const moonOrbitQuestion = 'Pourquoi la Lune ne nous tombe-t-elle pas dessus ?';
export const stationQuestion = 'Pourquoi les astronautes flottent-ils dans la station ?';
export const returnQuestion = 'Comment les astronautes font-ils pour rentrer sur Terre ?';
export const heatQuestion = 'Pourquoi la capsule chauffe-t-elle en traversant l’air ?';
export const earthQuestions = {
  ballon: ballQuestion,
  'orbite-lune': moonOrbitQuestion,
  station: stationQuestion,
  retour: returnQuestion,
  bouclier: heatQuestion,
};
export function earthExperiment(view?: string | null) {
  return view && Object.hasOwn(earthQuestions, view) ? (view as keyof typeof earthQuestions) : null;
}
export type EarthExperiment = ReturnType<typeof earthExperiment>;

export function modelHref(origin: ObservatoireEntryOrigin, topic: string, guided = false) {
  const params = new URLSearchParams({ depuis: origin, mode: guided ? 'guide' : 'libre' });
  params.set(
    guided ? 'atelier' : 'scene',
    !guided && (topic === 'crepuscule' || earthExperiment(topic)) ? 'terre' : topic,
  );
  if (!guided && earthExperiment(topic)) params.set('vue', topic);
  return `/observatoire?${params}`;
}

export function earthObservationHref(
  origin: ObservatoireEntryOrigin,
  instant?: number,
  city?: string,
  point?: { latitude: number; longitude: number },
  camera?: { zoom: number; limb: number; sky: boolean; view: EarthExperiment },
) {
  const params = new URLSearchParams();
  if (instant !== undefined) params.set('instant', new Date(instant).toISOString());
  if (city) params.set('ville', city);
  if (point) {
    params.set('lat', point.latitude.toFixed(5));
    params.set('lon', (((((point.longitude + 180) % 360) + 360) % 360) - 180).toFixed(5));
  }
  if (camera) {
    if (camera.zoom) params.set('zoom', String(camera.zoom * 100));
    if (camera.limb) params.set('inclinaison', String(camera.limb * 100));
    if (camera.sky) params.set('ciel', '1');
    if (camera.view) params.set('vue', camera.view);
    else if (camera.zoom === 1) params.set('vue', 'nuages');
  }
  return modelHref(origin, 'crepuscule') + (params.size ? '&' + params : '');
}

export function ballObservationHref(origin: ObservatoireEntryOrigin, instant?: number, city?: string) {
  return earthObservationHref(origin, instant, city) + '&vue=ballon';
}

export function modelDestination(mode: string | null, atelier: string | null, scene: string | null) {
  const guided = mode === 'guide' || (mode !== 'libre' && !!atelier);
  const topic = guided ? (atelier ?? scene) : (scene ?? atelier);
  return { guided, topic: !guided && topic === 'terre' ? 'crepuscule' : topic };
}
