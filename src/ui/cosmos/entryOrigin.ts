/** Le paramètre « depuis » ne peut désigner qu’une entrée de l’application. */
const entries = {
  'hors-piste': { exitHref: '/hors-piste#activite-observatoire', exitLabel: 'Loisirs' },
  outils: { exitHref: '/outils#activite-observatoire', exitLabel: 'Boîte à outils' },
  base: { exitHref: '/#temps-libre-observatoire', exitLabel: 'Accueil' },
  recherche: { exitHref: '/outils#recherche-ciel', exitLabel: 'Recherche d’outils' },
} as const;

export type ObservatoireEntryOrigin = keyof typeof entries;

export interface ObservatoireNavigationContext {
  readonly origin: ObservatoireEntryOrigin;
  readonly exitHref: (typeof entries)[ObservatoireEntryOrigin]['exitHref'] | '/hors-piste';
  readonly exitLabel: string;
}

export function resolveObservatoireOrigin(rawOrigin: string | null | undefined): ObservatoireNavigationContext {
  if (rawOrigin && Object.hasOwn(entries, rawOrigin)) {
    const origin = rawOrigin as ObservatoireEntryOrigin;
    return { origin, ...entries[origin] };
  }
  return { origin: 'hors-piste', exitHref: '/hors-piste', exitLabel: 'Loisirs' };
}
