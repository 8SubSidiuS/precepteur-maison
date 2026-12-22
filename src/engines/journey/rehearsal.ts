import type { Rehearsal, StageBeat } from '@/stores/projects/journey';

export const stageBeats: readonly StageBeat[] = ['before', 'entrance', 'after'];
export const moments = {
  before: { label: 'Rideau fermé', hint: 'Elle lèvera la main en entrant. À deux, ton partenaire peut faire ce signe.', scene: 'Le rideau est fermé. La comédienne attend en coulisse.', result: 'La flûte annonce son arrivée avant qu’on la voie.' },
  entrance: { label: 'Entrée', hint: 'Elle lève la main.', scene: 'Le rideau est ouvert. La comédienne entre sur scène.', result: 'La flûte accompagne son entrée.' },
  after: { label: 'Salut', hint: 'Elle a baissé la main pour saluer.', scene: 'La comédienne est sur scène. Elle salue le public.', result: 'La flûte accompagne son salut, après son entrée.' },
};

export function rehearsalSummary(take: Rehearsal) {
  if (take.role === 'observe') return `Exemple du Studio · ${moments[take.beat].label}`;
  if (take.cue) return moments[take.cue].result;
  if (take.beat === 'after') return 'La scène est arrivée au salut en silence.';
  return `À la régie · ${moments[take.beat].label} · Flûte silencieuse`;
}

export function takeLabel(take: Rehearsal, imported = false): string {
  if (take.role === 'observe') return 'Exemple du Studio';
  if (take.provenance === 'adapted') return 'Essai venu d’un fichier, que j’ai changé';
  if (take.provenance === 'external-history') return 'Essai venu d’un fichier';
  if (imported && !take.provenance) return 'Essai venu d’un fichier · auteur inconnu';
  return 'Mon essai de la scène';
}

export function recordedCue(take: Rehearsal): StageBeat | undefined {
  return take.role === 'observe' ? (take.beat === 'before' ? undefined : 'entrance') : take.cue;
}
