import { useScenePainting } from '../useScenePainting';

export function useCourtPainting(moon: boolean, heightM: number) {
  const painting = useScenePainting(moon ? 'sol-lunaire' : 'cour');
  const figure = useScenePainting((moon ? 'scaphandre' : 'joueur') + (heightM <= 1 ? '-accroupi' : ''));
  const arm = useScenePainting(moon ? 'bras-scaphandre' : 'bras-joueur');
  return { painting, figure, arm };
}
